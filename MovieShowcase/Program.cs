using MovieSpa.Services;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddSingleton<MovieGeneratorService>();

var app = builder.Build();

app.UseDefaultFiles();
app.UseStaticFiles();

app.MapGet("/api/movies", (
    string? locale,
    string? seed,
    double likes,
    double reviews,
    int page,
    int pageSize,
    MovieGeneratorService generator) =>
{
    var safeLocale = string.IsNullOrWhiteSpace(locale) ? "en-US" : locale;
    var parsedSeed = ulong.TryParse(seed, out var s) ? s : 281474976710655UL;
    var safePage = Math.Max(1, page == 0 ? 1 : page);
    var safeSize = Math.Clamp(pageSize == 0 ? 20 : pageSize, 1, 100);

    return Results.Ok(generator.GetPage(safeLocale, parsedSeed, likes, reviews, safePage, safeSize));
});

app.MapGet("/api/movies/metrics", (
    string? locale,
    string? seed,
    double likes,
    double reviews,
    int page,
    int pageSize,
    MovieGeneratorService generator) =>
{
    var safeLocale = string.IsNullOrWhiteSpace(locale) ? "en-US" : locale;
    var parsedSeed = ulong.TryParse(seed, out var s) ? s : 281474976710655UL;
    var safePage = Math.Max(1, page == 0 ? 1 : page);
    var safeSize = Math.Clamp(pageSize == 0 ? 20 : pageSize, 1, 100);

    return Results.Ok(generator.GetMetricsPage(safeLocale, parsedSeed, likes, reviews, safePage, safeSize));
});

app.MapGet("/api/movies/trailer-clips", (
    string? locale,
    MovieGeneratorService generator) =>
{
    var safeLocale = string.IsNullOrWhiteSpace(locale) ? "en-US" : locale;
    return Results.Ok(generator.GetTrailerClips(safeLocale));
});

app.MapGet("/api/movies/ui-labels", (
    string? locale,
    MovieGeneratorService generator) =>
{
    var safeLocale = string.IsNullOrWhiteSpace(locale) ? "en-US" : locale;
    return Results.Ok(generator.GetUiLabels(safeLocale));
});

app.Run();
