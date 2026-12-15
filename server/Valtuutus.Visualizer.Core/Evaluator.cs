using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using Valtuutus.Core;
using Valtuutus.Core.Configuration;
using Valtuutus.Core.Data;
using Valtuutus.Core.Engines.Check;
using Valtuutus.Core.Engines.LookupEntity;
using Valtuutus.Core.Engines.LookupSubject;
using Valtuutus.Core.Schemas;
using Valtuutus.Data.InMemory;

namespace Valtuutus.Visualizer.Core;

/// <summary>One evaluation per request: a fresh in-memory store, the tuples written once, every query run against the real engines.</summary>
public static class Evaluator
{
    public static async Task<EvaluateResponse> Evaluate(EvaluateRequest request, CancellationToken ct)
    {
        var errors = SchemaModelBuilder.SemanticErrors(request.Schema);
        if (errors.Count > 0)
            return new EvaluateResponse(false, Errors: errors);

        var services = new ServiceCollection();
        services.AddValtuutusCore(request.Schema);
        services.AddInMemory();
        await using var provider = services.BuildServiceProvider();
        await using var scope = provider.CreateAsyncScope();

        var schema = scope.ServiceProvider.GetRequiredService<Schema>();
        SnapToken token;
        try
        {
            var relations = ToRelations(request);
            var attributes = ToAttributes(request);
            SchemaChecks.ValidateTuples(schema, relations, attributes);
            token = await scope.ServiceProvider.GetRequiredService<IDataWriterProvider>()
                .Write(relations, attributes, ct);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            var failure = new ErrorAnswer(ex.Message);
            return new EvaluateResponse(true, Results: request.Queries.Select(_ => (QueryResult)failure).ToList());
        }

        var results = new List<QueryResult>(request.Queries.Count);
        foreach (var query in request.Queries)
        {
            try
            {
                SchemaChecks.ValidateQuery(schema, query);
                results.Add(await Run(scope.ServiceProvider, query, token, ct));
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                results.Add(new ErrorAnswer(ex.Message));
            }
        }
        return new EvaluateResponse(true, Results: results);
    }

    private static async Task<QueryResult> Run(IServiceProvider sp, Query query, SnapToken token, CancellationToken ct)
    {
        var context = ToContext(query.Context);
        switch (query)
        {
            case CheckQuery q:
                var explain = await sp.GetRequiredService<ICheckEngine>().Explain(
                    new CheckRequest(q.EntityType, q.EntityId, q.Permission, q.SubjectType, q.SubjectId,
                        snapToken: token, context: context), ct);
                return new CheckAnswer(explain.Result, ToNode(explain.Root));

            case SubjectPermissionQuery q:
                var perms = await sp.GetRequiredService<ICheckEngine>().SubjectPermission(
                    new SubjectPermissionRequest
                    {
                        EntityType = q.EntityType, EntityId = q.EntityId,
                        SubjectType = q.SubjectType, SubjectId = q.SubjectId,
                        SnapToken = token, Context = context,
                    }, ct);
                return new SubjectPermissionAnswer(perms.Permissions);

            case LookupEntityQuery q:
                var ids = new List<string>();
                string? continuation = null;
                do
                {
                    var page = await sp.GetRequiredService<ILookupEntityEngine>().LookupEntity(
                        new LookupEntityRequest(q.EntityType, q.Permission, q.SubjectType, q.SubjectId, context: context)
                        { SnapToken = token, ContinuationToken = continuation }, ct);
                    ids.AddRange(page.EntityIds);
                    continuation = page.ContinuationToken;
                } while (continuation is not null);
                ids.Sort(StringComparer.Ordinal);
                return new LookupEntityAnswer(ids);

            case LookupSubjectQuery q:
                var subjects = await sp.GetRequiredService<ILookupSubjectEngine>().Lookup(
                    new LookupSubjectRequest(q.EntityType, q.Permission, q.SubjectType, q.EntityId, context: context)
                    { SnapToken = token }, ct);
                return new LookupSubjectAnswer(subjects.SubjectIds.Order(StringComparer.Ordinal).ToList());

            default:
                throw new NotSupportedException($"Unknown query {query.GetType().Name}");
        }
    }

    private static ExplainNode ToNode(CheckNode node) => new(
        node.Type.ToString(), node.Name, node.Result, node.Detail,
        node.EntityType, node.EntityId, node.SubjectType, node.SubjectId,
        node.Children.Select(ToNode).ToList());

    private static List<RelationTuple> ToRelations(EvaluateRequest r) =>
        (r.Relations ?? []).Select(t => new RelationTuple(
            t.EntityType, t.EntityId, t.Relation, t.SubjectType, t.SubjectId,
            string.IsNullOrEmpty(t.SubjectRelation) ? null : t.SubjectRelation)).ToList();

    private static List<AttributeTuple> ToAttributes(EvaluateRequest r) =>
        (r.Attributes ?? []).Select(t => new AttributeTuple(
            t.EntityType, t.EntityId, t.Attribute,
            JsonValue.Create(t.Value) ?? throw new ArgumentException($"Attribute {t.Attribute} needs a string, number or boolean value"))).ToList();

    // The engine wants CLR types (bool, int, decimal, string). Whole numbers go to int, others to decimal.
    private static Dictionary<string, object> ToContext(Dictionary<string, JsonElement>? raw)
    {
        var context = new Dictionary<string, object>();
        foreach (var (key, value) in raw ?? [])
        {
            context[key] = value.ValueKind switch
            {
                JsonValueKind.True => true,
                JsonValueKind.False => false,
                JsonValueKind.String => value.GetString()!,
                JsonValueKind.Number when value.TryGetInt32(out var i) => i,
                JsonValueKind.Number => value.GetDecimal(),
                _ => throw new ArgumentException($"Context value {key} must be a string, number or boolean"),
            };
        }
        return context;
    }
}

// The in-memory store accepts any tuple and the engines answer "denied" for names the schema lacks.
// A visualizer should say so instead, so unknown names are rejected here.
internal static class SchemaChecks
{
    public static void ValidateTuples(Schema schema, IEnumerable<RelationTuple> relations, IEnumerable<AttributeTuple> attributes)
    {
        foreach (var t in relations)
        {
            var entity = Entity(schema, t.EntityType);
            if (!entity.Relations.ContainsKey(t.Relation))
                throw new ArgumentException($"Entity '{t.EntityType}' has no relation '{t.Relation}' (tuple {t.EntityType}:{t.EntityId}#{t.Relation}).");
            Entity(schema, t.SubjectType);
        }
        foreach (var t in attributes)
        {
            if (!Entity(schema, t.EntityType).Attributes.ContainsKey(t.Attribute))
                throw new ArgumentException($"Entity '{t.EntityType}' has no attribute '{t.Attribute}'.");
        }
    }

    public static void ValidateQuery(Schema schema, Query query)
    {
        switch (query)
        {
            case CheckQuery q: Permission(schema, q.EntityType, q.Permission); break;
            case LookupEntityQuery q: Permission(schema, q.EntityType, q.Permission); break;
            case LookupSubjectQuery q: Permission(schema, q.EntityType, q.Permission); break;
            case SubjectPermissionQuery q: Entity(schema, q.EntityType); break;
        }
    }

    private static Entity Entity(Schema schema, string type) =>
        schema.Entities.TryGetValue(type, out var entity) ? entity : throw new ArgumentException($"Unknown entity type '{type}'.");

    private static void Permission(Schema schema, string entityType, string permission)
    {
        var entity = Entity(schema, entityType);
        if (!entity.Permissions.ContainsKey(permission) && !entity.Relations.ContainsKey(permission))
            throw new ArgumentException($"Entity '{entityType}' has no permission '{permission}'.");
    }
}
