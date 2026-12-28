namespace MovieSpa.Models;

public sealed record ReviewDto(string Author, string Text);

public sealed record TrailerSpecDto(
    string Seed,
    int HueA,
    int HueB,
    string Tagline,
    int DurationSeconds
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