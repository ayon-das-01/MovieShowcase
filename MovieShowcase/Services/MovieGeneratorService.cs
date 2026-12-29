using System.Text.Json;
using Bogus;
using MovieSpa.Models;

namespace MovieSpa.Services;

public sealed class MovieGeneratorService
{
    private readonly Dictionary<string, LocaleConfig> _locales;
    private readonly TrailerCatalogConfig _trailerCatalog;

    public MovieGeneratorService(IWebHostEnvironment env)
    {
        var localesPath = Path.Combine(env.ContentRootPath, "Data", "locales.json");
        var localesJson = File.ReadAllText(localesPath);

        var loadedLocales = JsonSerializer.Deserialize<Dictionary<string, LocaleConfig>>(
            localesJson,
            new JsonSerializerOptions { PropertyNameCaseInsensitive = true }
        ) ?? new Dictionary<string, LocaleConfig>();

        _locales = new Dictionary<string, LocaleConfig>(loadedLocales, StringComparer.OrdinalIgnoreCase);

        var trailerPath = Path.Combine(env.ContentRootPath, "Data", "trailer-presets.json");
        var trailerJson = File.ReadAllText(trailerPath);

        _trailerCatalog = JsonSerializer.Deserialize<TrailerCatalogConfig>(
            trailerJson,
            new JsonSerializerOptions { PropertyNameCaseInsensitive = true }
        ) ?? new TrailerCatalogConfig([], [], [], [], 6, 10, 3, 4, 1, 6, 1, 4, 0.45, 0.8);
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

            var trailer = BuildTrailerSpec(resolvedKey, seed, globalIndex, title, cast, cfg);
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

    public IReadOnlyList<string> GetTrailerClips(string? locale)
    {
        var (_, cfg) = ResolveLocaleEntry(locale);
        if (cfg.TrailerClips is { Count: > 0 })
        {
            return cfg.TrailerClips;
        }

        return _trailerCatalog.DefaultClips ?? [];
    }

    public IReadOnlyDictionary<string, string> GetUiLabels(string? locale)
    {
        var (_, cfg) = ResolveLocaleEntry(locale);
        return cfg.UiLabels ?? new Dictionary<string, string>();
    }

    private TrailerSpecDto BuildTrailerSpec(
        string resolvedKey,
        ulong seed,
        int globalIndex,
        string title,
        IReadOnlyList<string> cast,
        LocaleConfig cfg)
    {
        var trailerSeed = DeterministicRng.DeriveStreamSeed(seed, resolvedKey, globalIndex, "trailer");
        var rng = DeterministicRng.CreateRandom(trailerSeed);

        var minSec = Math.Max(1, _trailerCatalog.MinDurationSeconds);
        var maxExclusive = Math.Max(minSec + 1, _trailerCatalog.MaxDurationSeconds + 1);
        var durationSeconds = rng.Next(minSec, maxExclusive);

        var minSegs = Math.Max(1, _trailerCatalog.MinSegments);
        var maxSegsExclusive = Math.Max(minSegs + 1, _trailerCatalog.MaxSegments + 1);
        var segmentCount = rng.Next(minSegs, maxSegsExclusive);
        var baseDuration = (double)durationSeconds / segmentCount;

        var clipPool = cfg.TrailerClips is { Count: > 0 }
            ? cfg.TrailerClips
            : _trailerCatalog.DefaultClips ?? [];
        var clipCount = Math.Max(1, clipPool.Count);

        var filterPool = _trailerCatalog.FilterPresets;
        var transitionPool = _trailerCatalog.Transitions;
        var noneTransition = _trailerCatalog.NoneTransition;

        var segments = new List<TrailerSegmentDto>(segmentCount);
        var cursor = 0.0;

        for (var s = 0; s < segmentCount; s++)
        {
            var remaining = Math.Max(0.5, durationSeconds - cursor);
            var segDuration = s == segmentCount - 1
                ? remaining
                : Math.Round(Math.Min(remaining, baseDuration * (0.8 + rng.NextDouble() * 0.4)), 2);

            var zoomStart = Math.Round(1.0 + rng.NextDouble() * 0.15, 2);
            var zoomEnd = Math.Round(zoomStart + (rng.NextDouble() * 0.25 - 0.05), 2);
            var playbackRate = Math.Round(0.85 + rng.NextDouble() * 0.35, 2);
            var filter = filterPool.Count > 0 ? filterPool[rng.Next(filterPool.Count)] : string.Empty;
            var transitionOut = s == segmentCount - 1
                ? noneTransition
                : (transitionPool.Count > 0 ? transitionPool[rng.Next(transitionPool.Count)] : string.Empty);

            segments.Add(new TrailerSegmentDto(
                ClipIndex: rng.Next(0, clipCount),
                StartSec: Math.Round(cursor, 2),
                DurationSec: segDuration,
                ZoomStart: zoomStart,
                ZoomEnd: Math.Max(1.0, zoomEnd),
                PlaybackRate: playbackRate,
                FilterPreset: filter,
                TransitionOut: transitionOut
            ));

            cursor += segDuration;
        }

        var billingPool = cfg.TrailerBillingLines is { Count: > 0 }
            ? cfg.TrailerBillingLines
            : cfg.Taglines;

        var billingLine = billingPool.Count > 0 ? billingPool[rng.Next(billingPool.Count)] : string.Empty;
        var castSeparator = cfg.CastSeparator ?? _trailerCatalog.DefaultCastSeparator;
        var castLine = string.Join(castSeparator, cast.Take(2));

        var presets = _trailerCatalog.TitleAnimationPresets;
        var preset = presets.Count > 0 ? presets[rng.Next(presets.Count)] : string.Empty;

        var titleAnimation = new TrailerTitleAnimDto(
            Preset: preset,
            BillingLine: billingLine,
            CastLine: castLine,
            InSec: 0.3,
            HoldSec: Math.Round(durationSeconds * 0.55, 2)
        );

        var hitCount = rng.Next(2, 5);
        var hits = new List<double>(hitCount);
        for (var h = 0; h < hitCount; h++)
        {
            var t = Math.Round((durationSeconds / (double)(hitCount + 1)) * (h + 1), 2);
            hits.Add(t);
        }

        var minGain = _trailerCatalog.MinGain;
        var maxGain = Math.Max(minGain, _trailerCatalog.MaxGain);

        var audio = new TrailerAudioSpecDto(
            MusicTrackId: rng.Next(_trailerCatalog.MinMusicTrackId, _trailerCatalog.MaxMusicTrackId + 1),
            ImpactCueId: rng.Next(_trailerCatalog.MinImpactCueId, _trailerCatalog.MaxImpactCueId + 1),
            MasterGain: Math.Round(minGain + rng.NextDouble() * (maxGain - minGain), 2),
            HitTimestampsSec: hits
        );

        var styles = _trailerCatalog.FreezeFrameStyles;
        var freezeStyle = styles.Count > 0 ? styles[rng.Next(styles.Count)] : string.Empty;

        return new TrailerSpecDto(
            Seed: trailerSeed.ToString(),
            DurationSeconds: durationSeconds,
            FreezeFrameCaption: title,
            FreezeFrameStyle: freezeStyle,
            TitleAnimation: titleAnimation,
            Segments: segments,
            Audio: audio
        );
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
        List<string> ReviewTemplates,
        List<string>? TrailerBillingLines = null,
        List<string>? TrailerClips = null,
        string? CastSeparator = null,
        Dictionary<string, string>? UiLabels = null
    );

    private sealed record TrailerCatalogConfig(
        List<string> TitleAnimationPresets,
        List<string> FreezeFrameStyles,
        List<string> FilterPresets,
        List<string> Transitions,
        int MinDurationSeconds,
        int MaxDurationSeconds,
        int MinSegments,
        int MaxSegments,
        int MinMusicTrackId,
        int MaxMusicTrackId,
        int MinImpactCueId,
        int MaxImpactCueId,
        double MinGain,
        double MaxGain,
        List<string>? DefaultClips = null,
        string NoneTransition = "",
        string DefaultCastSeparator = " "
    );
}
