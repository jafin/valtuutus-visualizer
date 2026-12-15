using System.Text.Json;
using Valtuutus.Visualizer.Core;

var builder = WebApplication.CreateBuilder(args);

builder.WebHost.UseUrls("http://localhost:5180");
builder.Services.AddCors(o => o.AddDefaultPolicy(p =>
    p.WithOrigins("http://localhost:5173").AllowAnyHeader().AllowAnyMethod()));

var app = builder.Build();
app.UseCors();

app.MapPost("/api/schema", (HttpRequest request) =>
    Respond(request, body => Task.FromResult(VisualizerApi.ParseSchema(body))));
app.MapPost("/api/evaluate", (HttpRequest request) =>
    Respond(request, VisualizerApi.Evaluate));

app.Run();

static async Task<IResult> Respond(HttpRequest request, Func<string, Task<string>> handler)
{
    using var reader = new StreamReader(request.Body);
    try
    {
        return Results.Content(await handler(await reader.ReadToEndAsync()), "application/json");
    }
    catch (JsonException ex)
    {
        return Results.BadRequest(new { error = ex.Message });
    }
}

public partial class Program;
