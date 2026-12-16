using System.Text.Json;
using System.Text.Json.Serialization;

namespace Valtuutus.Visualizer.Core;

// Wire types, mirrored by src/web/src/api/contract.ts. JSON is camelCase.

public sealed record LangError(int Line, int Column, string Message);

public sealed record SchemaRequest(string Schema);

public sealed record SchemaResponse(
    bool Ok,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] SchemaModel? Model = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<LangError>? Errors = null)
{
    public static SchemaResponse Success(SchemaModel model) => new(true, Model: model);
    public static SchemaResponse Failure(IReadOnlyList<LangError> errors) => new(false, Errors: errors);
}

public sealed record SchemaModel(IReadOnlyList<EntityModel> Entities, IReadOnlyList<FunctionModel> Functions);

public sealed record EntityModel(
    string Name,
    int Line,
    IReadOnlyList<RelationModel> Relations,
    IReadOnlyList<AttributeModel> Attributes,
    IReadOnlyList<PermissionModel> Permissions);

public sealed record RelationTarget(string Type, string? Relation);

public sealed record RelationModel(string Name, int Line, IReadOnlyList<RelationTarget> Targets);

public sealed record AttributeModel(string Name, int Line, string Type);

public sealed record PermissionModel(string Name, int Line, string Source, Expr Expr);

public sealed record ParamModel(string Name, string Type);

public sealed record FunctionModel(string Name, int Line, IReadOnlyList<ParamModel> Params, string Body);

[JsonPolymorphic(TypeDiscriminatorPropertyName = "kind")]
[JsonDerivedType(typeof(OrExpr), "or")]
[JsonDerivedType(typeof(AndExpr), "and")]
[JsonDerivedType(typeof(NotExpr), "not")]
[JsonDerivedType(typeof(RefExpr), "ref")]
[JsonDerivedType(typeof(WalkExpr), "walk")]
[JsonDerivedType(typeof(CallExpr), "call")]
public abstract record Expr;

public sealed record OrExpr(IReadOnlyList<Expr> Children) : Expr;
public sealed record AndExpr(IReadOnlyList<Expr> Children) : Expr;
public sealed record NotExpr(Expr Child) : Expr;
public sealed record RefExpr(string Name) : Expr;
public sealed record WalkExpr(string Via, string Target) : Expr;
public sealed record CallExpr(string Fn, IReadOnlyList<Arg> Args) : Expr;

[JsonPolymorphic(TypeDiscriminatorPropertyName = "kind")]
[JsonDerivedType(typeof(AttributeArg), "attribute")]
[JsonDerivedType(typeof(ContextArg), "context")]
[JsonDerivedType(typeof(LiteralArg), "literal")]
public abstract record Arg;

public sealed record AttributeArg(string Name) : Arg;
public sealed record ContextArg(string Name) : Arg;
public sealed record LiteralArg(object Value) : Arg;

public sealed record RelationTupleDto(
    string EntityType, string EntityId, string Relation,
    string SubjectType, string SubjectId, string? SubjectRelation = null);

public sealed record AttributeTupleDto(string EntityType, string EntityId, string Attribute, JsonElement Value);

public sealed record EvaluateRequest(
    string Schema,
    IReadOnlyList<RelationTupleDto>? Relations,
    IReadOnlyList<AttributeTupleDto>? Attributes,
    IReadOnlyList<Query> Queries);

[JsonPolymorphic(TypeDiscriminatorPropertyName = "kind")]
[JsonDerivedType(typeof(CheckQuery), "check")]
[JsonDerivedType(typeof(SubjectPermissionQuery), "subjectPermission")]
[JsonDerivedType(typeof(LookupEntityQuery), "lookupEntity")]
[JsonDerivedType(typeof(LookupSubjectQuery), "lookupSubject")]
public abstract record Query
{
    public Dictionary<string, JsonElement>? Context { get; init; }
}

public sealed record CheckQuery(
    string EntityType, string EntityId, string Permission, string SubjectType, string SubjectId) : Query;

public sealed record SubjectPermissionQuery(
    string EntityType, string EntityId, string SubjectType, string SubjectId) : Query;

public sealed record LookupEntityQuery(
    string EntityType, string Permission, string SubjectType, string SubjectId) : Query;

public sealed record LookupSubjectQuery(
    string EntityType, string EntityId, string Permission, string SubjectType) : Query;

public sealed record EvaluateResponse(
    bool Ok,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<QueryResult>? Results = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<LangError>? Errors = null);

[JsonPolymorphic(TypeDiscriminatorPropertyName = "kind")]
[JsonDerivedType(typeof(CheckAnswer), "check")]
[JsonDerivedType(typeof(SubjectPermissionAnswer), "subjectPermission")]
[JsonDerivedType(typeof(LookupEntityAnswer), "lookupEntity")]
[JsonDerivedType(typeof(LookupSubjectAnswer), "lookupSubject")]
[JsonDerivedType(typeof(ErrorAnswer), "error")]
public abstract record QueryResult;

public sealed record CheckAnswer(bool Allowed, ExplainNode Explain) : QueryResult;
public sealed record SubjectPermissionAnswer(IReadOnlyDictionary<string, bool> Permissions) : QueryResult;
public sealed record LookupEntityAnswer(IReadOnlyList<string> EntityIds) : QueryResult;
public sealed record LookupSubjectAnswer(IReadOnlyList<string> SubjectIds) : QueryResult;
public sealed record ErrorAnswer(string Message) : QueryResult;

public sealed record ExplainNode(
    string Type,
    string Name,
    bool Result,
    string? Detail,
    string? EntityType,
    string? EntityId,
    string? SubjectType,
    string? SubjectId,
    IReadOnlyList<ExplainNode> Children);
