using System.Text.Json;
using Bogus;
using MovieSpa.Models;

namespace MovieSpa.Services;

public sealed class MovieGeneratorService
{
    private readonly Dictionary<string, LocaleConfig> _locales;

    public MovieGeneratorService(IWebHostEnvironment env)
    {
        var path = Path.Combine(env.ContentRootPath, "Data", "locales.json");
        var json = File.ReadAllText(path);

        var loaded = JsonSerializer.Deserialize<Dictionary<string, LocaleConfig>>(
            json,
            new JsonSerializerOptions { PropertyNameCaseInsensitive = true }
        ) ?? new Dictionary<string, LocaleConfig>();

        _locales = new Dictionary<string, LocaleConfig>(loaded, StringComparer.OrdinalIgnoreCase);
    }

    public IReadOnlyList<MovieDto> GetPage(
        string locale,
        ulong seed,
        double likesAvg,
        double reviewsAvg,
        int page,
        int pageSize)
    {
        var (resolvedKey, cfg) = ResolveLocaleEntry(locale);
        var start = (page - 1) * pageSize;
        var list = new List<MovieDto>(pageSize);

        for (var i = 0; i < pageSize; i++)
        {
            var globalIndex = start + i;
            var metaRng = DeterministicRng.CreateRandom(
                DeterministicRng.DeriveStreamSeed(seed, resolvedKey, globalIndex, "meta"));

            var faker = CreateFaker(cfg, metaRng);
            var genre = cfg.Genres[metaRng.Next(cfg.Genres.Count)];
            var adj = cfg.TitleAdjectives[metaRng.Next(cfg.TitleAdjectives.Count)];
            var noun = cfg.TitleNouns[metaRng.Next(cfg.TitleNouns.Count)];
            var title = $"{adj} {noun}";
            var year = metaRng.Next(1975, 2027);

            var castCount = metaRng.Next(2, 5);
            var cast = Enumerable.Range(0, castCount)
                .Select(_ => NextPersonName(cfg, metaRng, faker))
                .ToArray();

            var trailerSeed = DeterministicRng.DeriveStreamSeed(seed, resolvedKey, globalIndex, "trailer");
            var trailerRng = DeterministicRng.CreateRandom(trailerSeed);
            var trailer = new TrailerSpecDto(
                Seed: trailerSeed.ToString(),
                HueA: trailerRng.Next(0, 360),
                HueB: trailerRng.Next(0, 360),
                Tagline: cfg.Taglines[trailerRng.Next(cfg.Taglines.Count)],
                DurationSeconds: trailerRng.Next(5, 11)
            );

            var metrics = BuildMetrics(resolvedKey, seed, globalIndex, likesAvg, reviewsAvg, cfg);

            list.Add(new MovieDto(
                Index: globalIndex + 1,
                Title: title,
                Genre: genre,
                Cast: cast,
                Year: year,
                Likes: metrics.Likes,
                Reviews: metrics.Reviews,
                Trailer: trailer
            ));
        }

        return list;
    }

    public IReadOnlyList<MovieMetricsDto> GetMetricsPage(
        string locale,
        ulong seed,
        double likesAvg,
        double reviewsAvg,
        int page,
        int pageSize)
    {
        var (resolvedKey, cfg) = ResolveLocaleEntry(locale);
        var start = (page - 1) * pageSize;
        var list = new List<MovieMetricsDto>(pageSize);

        for (var i = 0; i < pageSize; i++)
        {
            var globalIndex = start + i;
            list.Add(BuildMetrics(resolvedKey, seed, globalIndex, likesAvg, reviewsAvg, cfg));
        }

        return list;
    }

    private MovieMetricsDto BuildMetrics(
        string resolvedKey,
        ulong seed,
        int globalIndex,
        double likesAvg,
        double reviewsAvg,
        LocaleConfig cfg)
    {
        var likesRng = DeterministicRng.CreateRandom(
            DeterministicRng.DeriveStreamSeed(seed, resolvedKey, globalIndex, "likes"));
        var likes = DeterministicRng.SampleProbabilisticCount(likesAvg, likesRng);

        var reviewsCountRng = DeterministicRng.CreateRandom(
            DeterministicRng.DeriveStreamSeed(seed, resolvedKey, globalIndex, "reviews-count"));
        var reviewCount = DeterministicRng.SampleProbabilisticCount(reviewsAvg, reviewsCountRng);

        var reviews = new List<ReviewDto>(reviewCount);
        for (var r = 0; r < reviewCount; r++)
        {
            var revRng = DeterministicRng.CreateRandom(
                DeterministicRng.DeriveStreamSeed(seed, resolvedKey, globalIndex, $"review:{r}"));
            var faker = CreateFaker(cfg, revRng);
            var author = NextPersonName(cfg, revRng, faker);
            var text = cfg.ReviewTemplates[revRng.Next(cfg.ReviewTemplates.Count)];
            reviews.Add(new ReviewDto(author, text));
        }

        return new MovieMetricsDto(globalIndex, likes, reviews);
    }

    private (string Key, LocaleConfig Config) ResolveLocaleEntry(string? locale)
    {
        var normalized = string.IsNullOrWhiteSpace(locale) ? "en-US" : locale.Trim();

        if (_locales.TryGetValue(normalized, out var exact))
        {
            return (normalized, exact);
        }

        var langPrefix = normalized.Split('-', '_')[0];
        var prefixMatch = _locales.FirstOrDefault(kvp =>
            kvp.Key.Split('-', '_')[0].Equals(langPrefix, StringComparison.OrdinalIgnoreCase));

        if (!string.IsNullOrEmpty(prefixMatch.Key))
        {
            return (prefixMatch.Key, prefixMatch.Value);
        }

        var fallback = _locales.First();
        return (fallback.Key, fallback.Value);
    }

    private static Faker? CreateFaker(LocaleConfig cfg, System.Random rng)
    {
        if (string.IsNullOrWhiteSpace(cfg.BogusLocale))
        {
            return null;
        }

        return new Faker(cfg.BogusLocale)
        {
            Random = new Randomizer(rng.Next())
        };
    }

    private static string NextPersonName(LocaleConfig cfg, System.Random rng, Faker? faker)
    {
        if (faker is not null)
        {
            return faker.Name.FullName();
        }

        if (cfg.PersonNames is { Count: > 0 })
        {
            return cfg.PersonNames[rng.Next(cfg.PersonNames.Count)];
        }

        return new Faker("en") { Random = new Randomizer(rng.Next()) }.Name.FullName();
    }

    private sealed record LocaleConfig(
        string? BogusLocale,
        List<string>? PersonNames,
        List<string> Genres,
        List<string> TitleAdjectives,
        List<string> TitleNouns,
        List<string> Taglines,
        List<string> ReviewTemplates
    );
}
