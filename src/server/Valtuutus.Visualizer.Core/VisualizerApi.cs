using System.Text.Json;
using System.Text.Json.Serialization;

namespace Valtuutus.Visualizer.Core;

[JsonSourceGenerationOptions(
    PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase,
    AllowOutOfOrderMetadataProperties = true)] // the web client does not promise to write `kind` first
[JsonSerializable(typeof(SchemaRequest))]
[JsonSerializable(typeof(SchemaResponse))]
[JsonSerializable(typeof(EvaluateRequest))]
[JsonSerializable(typeof(EvaluateResponse))]
[JsonSerializable(typeof(string))]
[JsonSerializable(typeof(long))]
[JsonSerializable(typeof(decimal))]
[JsonSerializable(typeof(bool))]
internal sealed partial class VisualizerJson : JsonSerializerContext;

/// <summary>JSON-in, JSON-out entry points shared by the HTTP host and the browser (WebAssembly) host.</summary>
public static class VisualizerApi
{
    public static string ParseSchema(string requestJson)
    {
        var request = JsonSerializer.Deserialize(requestJson, VisualizerJson.Default.SchemaRequest)
                      ?? throw new JsonException("Request body is empty.");
        return JsonSerializer.Serialize(SchemaModelBuilder.Build(request.Schema), VisualizerJson.Default.SchemaResponse);
    }

    public static async Task<string> Evaluate(string requestJson)
    {
        var request = JsonSerializer.Deserialize(requestJson, VisualizerJson.Default.EvaluateRequest)
                      ?? throw new JsonException("Request body is empty.");
        var response = await Evaluator.Evaluate(request, CancellationToken.None);
        return JsonSerializer.Serialize(response, VisualizerJson.Default.EvaluateResponse);
    }
}
