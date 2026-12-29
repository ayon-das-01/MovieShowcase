namespace MovieSpa.Models;

public sealed record ReviewDto(string Author, string Text);

public sealed record TrailerSegmentDto(
    int ClipIndex,
    double StartSec,
    double DurationSec,
    double ZoomStart,
    double ZoomEnd,
    double PlaybackRate,
    string FilterPreset,
    string TransitionOut
);

public sealed record TrailerTitleAnimDto(
    string Preset,
    string BillingLine,
    string CastLine,
    double InSec,
    double HoldSec
);

public sealed record TrailerAudioSpecDto(
    int MusicTrackId,
    int ImpactCueId,
    double MasterGain,
    IReadOnlyList<double> HitTimestampsSec
);

public sealed record TrailerSpecDto(
    string Seed,
    int DurationSeconds,
    string FreezeFrameCaption,
    string FreezeFrameStyle,
    TrailerTitleAnimDto TitleAnimation,
    IReadOnlyList<TrailerSegmentDto> Segments,
    TrailerAudioSpecDto Audio
);

public sealed record MovieDto(
    int Index,
    string Title,
    string Genre,
    IReadOnlyList<string> Cast,
    int Year,
    int Likes,
    IReadOnlyList<ReviewDto> Reviews,
    TrailerSpecDto Trailer
);

public sealed record MovieMetricsDto(
    int Index,
    int Likes,
    IReadOnlyList<ReviewDto> Reviews
);
