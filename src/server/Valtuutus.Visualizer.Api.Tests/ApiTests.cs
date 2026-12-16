using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Mvc.Testing;
using Valtuutus.Visualizer.Core;

namespace Valtuutus.Visualizer.Api.Tests;

public class ApiTests(WebApplicationFactory<Program> factory) : IClassFixture<WebApplicationFactory<Program>>
{
    private static readonly string ExampleSchema = File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "example.vtt"));

    private static object[] ExampleRelations =>
    [
        Tuple("organisation", "acme", "user_manager", "user", "tod"),
        Tuple("organisation", "dept", "parent", "organisation", "acme"),
        Tuple("organisation", "dept", "member", "user", "steve"),
    ];

    private static object Tuple(string type, string id, string relation, string subjectType, string subjectId) =>
        new { entityType = type, entityId = id, relation, subjectType, subjectId };

    private async Task<JsonNode> Post(string url, object body)
    {
        var response = await factory.CreateClient().PostAsJsonAsync(url, body);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<JsonNode>())!;
    }

    private Task<JsonNode> Evaluate(params object[] queries) =>
        Post("/api/evaluate", new { schema = ExampleSchema, relations = ExampleRelations, attributes = Array.Empty<object>(), queries });

    private static object Check(string permission, string subjectId, string entityId = "dept") =>
        new { kind = "check", entityType = "organisation", entityId, permission, subjectType = "user", subjectId };

    private static IEnumerable<JsonNode> Descendants(JsonNode node)
    {
        yield return node;
        foreach (var child in node["children"]!.AsArray())
            foreach (var d in Descendants(child!))
                yield return d;
    }

    [Fact]
    public async Task Schema_describes_entities_relations_and_permissions()
    {
        var json = await Post("/api/schema", new { schema = ExampleSchema });

        Assert.True(json["ok"]!.GetValue<bool>());
        var org = json["model"]!["entities"]!.AsArray().Single(e => e!["name"]!.GetValue<string>() == "organisation")!;
        Assert.Equal(4, org["relations"]!.AsArray().Count);
        Assert.Equal(6, org["permissions"]!.AsArray().Count);

        var manageUsers = org["permissions"]!.AsArray().Single(p => p!["name"]!.GetValue<string>() == "manage_users")!;
        Assert.Equal("user_manager    or parent.manage_users", manageUsers["source"]!.GetValue<string>());
        var expr = manageUsers["expr"]!;
        Assert.Equal("or", expr["kind"]!.GetValue<string>());
        var children = expr["children"]!.AsArray();
        Assert.Equal(2, children.Count);
        Assert.Equal("ref", children[0]!["kind"]!.GetValue<string>());
        Assert.Equal("user_manager", children[0]!["name"]!.GetValue<string>());
        Assert.Equal("walk", children[1]!["kind"]!.GetValue<string>());
        Assert.Equal("parent", children[1]!["via"]!.GetValue<string>());
        Assert.Equal("manage_users", children[1]!["target"]!.GetValue<string>());
    }

    [Fact]
    public async Task Schema_flattens_chains_and_drops_parentheses()
    {
        var json = await Post("/api/schema", new
        {
            schema = "entity user {}\nentity doc {\n relation a @user;\n relation b @user;\n relation c @user;\n" +
                     " permission p := a or (b or c) or not(a) and b;\n}",
        });

        var expr = json["model"]!["entities"]![1]!["permissions"]![0]!["expr"]!;
        Assert.Equal("or", expr["kind"]!.GetValue<string>());
        var kinds = expr["children"]!.AsArray().Select(c => c!["kind"]!.GetValue<string>()).ToArray();
        Assert.Equal(["ref", "ref", "ref", "and"], kinds);
    }

    [Fact]
    public async Task Schema_syntax_error_reports_line_number()
    {
        var json = await Post("/api/schema", new { schema = "entity user {}\nentity org {\n  relatoin member @user;\n}" });

        Assert.False(json["ok"]!.GetValue<bool>());
        Assert.Equal(3, json["errors"]![0]!["line"]!.GetValue<int>());
    }

    [Fact]
    public async Task Schema_semantic_error_is_reported_as_error()
    {
        var json = await Post("/api/schema", new
        {
            schema = "entity user {}\nentity org {\n  relation member @user;\n  permission view := memeber;\n}",
        });

        Assert.False(json["ok"]!.GetValue<bool>());
        Assert.NotEmpty(json["errors"]!.AsArray());
    }

    [Fact]
    public async Task Check_allows_inherited_manager_and_explains_the_direct_tuple()
    {
        var json = await Evaluate(Check("manage_users", "tod"));

        var result = json["results"]![0]!;
        Assert.Equal("check", result["kind"]!.GetValue<string>());
        Assert.True(result["allowed"]!.GetValue<bool>());
        var tree = Descendants(result["explain"]!).ToList();
        Assert.Contains(tree, n => n["type"]!.GetValue<string>() == "Relation"
                                   && n["detail"]?.GetValue<string>() == "direct tuple");
        Assert.Contains(tree, n => n["type"]!.GetValue<string>() == "TupleToUserSet");
    }

    [Fact]
    public async Task Check_denies_a_member_without_the_manager_relation()
    {
        var json = await Evaluate(Check("manage_users", "steve"));

        Assert.False(json["results"]![0]!["allowed"]!.GetValue<bool>());
    }

    [Fact]
    public async Task LookupEntity_finds_the_organisation_and_its_descendant()
    {
        var json = await Evaluate(new
        {
            kind = "lookupEntity", entityType = "organisation", permission = "manage_users",
            subjectType = "user", subjectId = "tod",
        });

        var ids = json["results"]![0]!["entityIds"]!.AsArray().Select(i => i!.GetValue<string>()).ToArray();
        Assert.Equal(["acme", "dept"], ids);
    }

    [Fact]
    public async Task LookupSubject_and_SubjectPermission_answer_from_the_same_tuples()
    {
        var json = await Evaluate(
            new { kind = "lookupSubject", entityType = "organisation", entityId = "dept", permission = "manage_users", subjectType = "user" },
            new { kind = "subjectPermission", entityType = "organisation", entityId = "dept", subjectType = "user", subjectId = "steve" });

        Assert.Equal(["tod"], json["results"]![0]!["subjectIds"]!.AsArray().Select(i => i!.GetValue<string>()).ToArray());
        var permissions = json["results"]![1]!["permissions"]!;
        Assert.True(permissions["direct_member"]!.GetValue<bool>());
        Assert.False(permissions["manage_users"]!.GetValue<bool>());
    }

    [Fact]
    public async Task Unknown_permission_fails_only_its_own_query()
    {
        var json = await Evaluate(Check("no_such_permission", "tod"), Check("manage_users", "tod"));

        var results = json["results"]!.AsArray();
        Assert.Equal("error", results[0]!["kind"]!.GetValue<string>());
        Assert.False(string.IsNullOrWhiteSpace(results[0]!["message"]!.GetValue<string>()));
        Assert.Equal("check", results[1]!["kind"]!.GetValue<string>());
        Assert.True(results[1]!["allowed"]!.GetValue<bool>());
    }

    [Fact]
    public async Task Tuple_the_schema_rejects_fails_every_query()
    {
        var json = await Post("/api/evaluate", new
        {
            schema = ExampleSchema,
            relations = new[] { Tuple("organisation", "acme", "no_such_relation", "user", "tod") },
            attributes = Array.Empty<object>(),
            queries = new[] { Check("manage_users", "tod") },
        });

        Assert.True(json["ok"]!.GetValue<bool>());
        Assert.Equal("error", json["results"]![0]!["kind"]!.GetValue<string>());
    }

    [Fact]
    public async Task Evaluate_with_an_invalid_schema_returns_errors_and_runs_nothing()
    {
        var json = await Post("/api/evaluate", new
        {
            schema = "entity user {", relations = Array.Empty<object>(), attributes = Array.Empty<object>(),
            queries = new[] { Check("manage_users", "tod") },
        });

        Assert.False(json["ok"]!.GetValue<bool>());
        Assert.NotEmpty(json["errors"]!.AsArray());
    }

    [Fact]
    public async Task VisualizerApi_serves_json_without_a_web_host()
    {
        var schemaJson = JsonNode.Parse(VisualizerApi.ParseSchema(new JsonObject { ["schema"] = ExampleSchema }.ToJsonString()))!;
        Assert.True(schemaJson["ok"]!.GetValue<bool>());

        // `kind` deliberately not first, and a literal argument, to exercise the source-generated serializer.
        var request = """
            {"schema":"entity user {}\nentity doc { relation owner @user; attribute n int; permission p := owner; }",
             "relations":[{"entityType":"doc","entityId":"1","relation":"owner","subjectType":"user","subjectId":"a"}],
             "queries":[{"entityId":"1","entityType":"doc","permission":"p","subjectType":"user","subjectId":"a","kind":"check"}]}
            """;
        var result = JsonNode.Parse(await VisualizerApi.Evaluate(request))!;
        Assert.True(result["results"]![0]!["allowed"]!.GetValue<bool>());
    }

    [Fact]
    public void Schema_literal_arguments_serialize_with_their_types()
    {
        var json = JsonNode.Parse(VisualizerApi.ParseSchema(new JsonObject
        {
            ["schema"] = "entity user {}\nentity doc {\n relation o @user;\n attribute n int;\n permission p := o and f(n, 3, \"x\", 1.5, context.c);\n}\nfn f(a int, b int, c string, e decimal, g int) => a > b;",
        }.ToJsonString()))!;

        Assert.True(json["ok"]!.GetValue<bool>(), json.ToJsonString());
        var args = json["model"]!["entities"]![1]!["permissions"]![0]!["expr"]!["children"]![1]!["args"]!.AsArray();
        Assert.Equal(["attribute", "literal", "literal", "literal", "context"],
            args.Select(a => a!["kind"]!.GetValue<string>()).ToArray());
        Assert.Equal(3, args[1]!["value"]!.GetValue<long>());
        Assert.Equal("x", args[2]!["value"]!.GetValue<string>());
        Assert.Equal(1.5m, args[3]!["value"]!.GetValue<decimal>());
    }

    private static readonly string ProjectsSchema = File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "projects.vtt"));

    [Fact]
    public async Task Projects_schema_is_accepted_and_a_team_userset_grants_project_access()
    {
        var parsed = await Post("/api/schema", new { schema = ProjectsSchema });
        Assert.True(parsed["ok"]!.GetValue<bool>(), parsed.ToJsonString());

        var json = await Post("/api/evaluate", new
        {
            schema = ProjectsSchema,
            relations = new object[]
            {
                new { entityType = "project", entityId = "apollo", relation = "member", subjectType = "team", subjectId = "north", subjectRelation = "member" },
                new { entityType = "team", entityId = "north", relation = "member", subjectType = "user", subjectId = "luke" },
            },
            attributes = Array.Empty<object>(),
            queries = new object[]
            {
                new { kind = "check", entityType = "project", entityId = "apollo", permission = "view", subjectType = "user", subjectId = "luke" },
                new { kind = "check", entityType = "project", entityId = "apollo", permission = "view", subjectType = "user", subjectId = "dana" },
            },
        });

        Assert.True(json["results"]![0]!["allowed"]!.GetValue<bool>(), json.ToJsonString());
        Assert.False(json["results"]![1]!["allowed"]!.GetValue<bool>());
    }
}
