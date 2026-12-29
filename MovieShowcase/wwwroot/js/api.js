function buildQuery({ locale, seed, likes, reviews, page, pageSize }) {
    return new URLSearchParams({
        locale,
        seed: String(seed),
        likes: String(likes),
        reviews: String(reviews),
        page: String(page),
        pageSize: String(pageSize)
    });
}

export async function fetchMoviesPage(state) {
    const res = await fetch(`/api/movies?${buildQuery(state)}`);
    if (!res.ok) throw new Error(`Movies request failed (${res.status})`);
    return res.json();
}

export async function fetchMovieMetrics(state) {
    const res = await fetch(`/api/movies/metrics?${buildQuery(state)}`);
    if (!res.ok) throw new Error(`Metrics request failed (${res.status})`);
    return res.json();
}

export async function fetchTrailerClips(locale) {
    const params = new URLSearchParams({ locale: String(locale || 'en-US') });
    const res = await fetch(`/api/movies/trailer-clips?${params}`);
    if (!res.ok) throw new Error(`Trailer clips request failed (${res.status})`);
    return res.json();
}

export async function fetchUiLabels(locale) {
    const params = new URLSearchParams({ locale: String(locale || 'en-US') });
    const res = await fetch(`/api/movies/ui-labels?${params}`);
    if (!res.ok) throw new Error(`UI labels request failed (${res.status})`);
    return res.json();
}