using System.Runtime.InteropServices.JavaScript;
using System.Runtime.Versioning;
using Valtuutus.Visualizer.Core;

// The browser loads the runtime and calls VisualizerExports from JavaScript. Startup only needs to finish.
Console.WriteLine("Valtuutus engine loaded");

[SupportedOSPlatform("browser")]
public static partial class VisualizerExports
{
    [JSExport]
    public static string ParseSchema(string requestJson) => VisualizerApi.ParseSchema(requestJson);

    [JSExport]
    public static Task<string> Evaluate(string requestJson) => VisualizerApi.Evaluate(requestJson);
}
