import { fetchMoviesPage, fetchTrailerClips, fetchUiLabels } from './api.js';
import { state } from './state.js';

const container = document.getElementById('gallery-container');
const sentinel = document.getElementById('gallery-sentinel');
const cardsByIndex = new Map();

let galleryPage = 1;
let loadingMore = false;
let hasMore = true;
let observer = null;
let cachedLocale = '';
let cachedTrailerClips = [];
let cachedUiLabels = {};

const FREEZE_PALETTE = {
    'poster-noir': ['#0b0d12', '#262b38', '#f5c518'],
    'widescreen-ember': ['#180907', '#7a1c12', '#ffb347'],
    'cinema-steel': ['#09131c', '#1e3a52', '#9bd0ff'],
    'amber-vignette': ['#191106', '#5c3a10', '#ffd27d']
};

async function getLocaleAssets(locale) {
    if (
        cachedLocale === locale &&
        cachedTrailerClips.length > 0 &&
        Object.keys(cachedUiLabels).length > 0
    ) {
        return { trailerClips: cachedTrailerClips, uiLabels: cachedUiLabels };
    }

    const [clips, labels] = await Promise.all([
        fetchTrailerClips(locale),
        fetchUiLabels(locale)
    ]);

    const resolvedClips = Array.isArray(clips) ? clips : [];
    const resolvedLabels = labels && typeof labels === 'object' ? labels : {};

    if (resolvedClips.length > 0 && Object.keys(resolvedLabels).length > 0) {
        cachedLocale = locale;
        cachedTrailerClips = resolvedClips;
        cachedUiLabels = resolvedLabels;
    }

    return { trailerClips: resolvedClips, uiLabels: resolvedLabels };
}

function createFreezeFramePreview(movie) {
    const spec = movie.trailer ?? {};
    const palette = FREEZE_PALETTE[spec.freezeFrameStyle] || FREEZE_PALETTE['poster-noir'];

    const frame = document.createElement('div');
    frame.className = 'rounded mb-2 p-3 text-center d-flex flex-column justify-content-center';
    frame.style.background = `linear-gradient(135deg, ${palette[0]}, ${palette[1]})`;
    frame.style.minHeight = '92px';

    const title = document.createElement('div');
    title.className = 'fw-bold text-uppercase';
    title.style.color = palette[2];
    title.style.fontSize = '0.9rem';
    title.textContent = spec.freezeFrameCaption || movie.title || '';
    frame.appendChild(title);

    const billing = spec.titleAnimation?.billingLine || '';
    if (billing) {
        const sub = document.createElement('div');
        sub.className = 'small mt-1';
        sub.style.color = 'rgba(255, 255, 255, 0.85)';
        sub.style.fontSize = '0.72rem';
        sub.textContent = billing;
        frame.appendChild(sub);
    }

    return frame;
}

function createCard(movie, globalIndex) {
    const col = document.createElement('div');
    col.className = 'col-12 col-sm-6 col-md-4 col-lg-3';

    const card = document.createElement('div');
    card.className = 'card h-100 shadow-sm';
    card.dataset.index = String(globalIndex);

    const body = document.createElement('div');
    body.className = 'card-body d-flex flex-column';

    const seq = document.createElement('div');
    seq.className = 'small text-muted font-monospace';
    seq.textContent = `#${movie.index ?? globalIndex + 1} · ${movie.year ?? ''}`;

    const title = document.createElement('h6');
    title.className = 'card-title mt-1 mb-1';
    title.textContent = movie.title ?? '';

    const genre = document.createElement('div');
    genre.className = 'badge bg-secondary align-self-start mb-2';
    genre.textContent = movie.genre ?? '';

    const cast = document.createElement('p');
    cast.className = 'card-text small text-muted mb-3';
    cast.textContent = Array.isArray(movie.cast) ? movie.cast.join(', ') : (movie.cast ?? '');

    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'btn btn-sm btn-outline-primary mt-auto';
    toggleBtn.textContent = movie.uiLabels?.detailsAndTrailer ?? 'Details & Trailer';

    const details = document.createElement('div');
    details.className = 'mt-2 pt-2 border-top small d-none';

    toggleBtn.addEventListener('click', () => {
        const opening = details.classList.contains('d-none');
        if (opening) {
            renderDetails(details, movie);
            details.classList.remove('d-none');
        } else {
            details.classList.add('d-none');
        }
    });

    body.append(seq, title, genre, cast, toggleBtn, details);
    card.appendChild(body);
    col.appendChild(card);

    cardsByIndex.set(globalIndex, { movie, details });
    return col;
}

function renderDetails(detailsEl, movie) {
    const reviews = Array.isArray(movie.reviews) ? movie.reviews : [];
    detailsEl.innerHTML = '';

    const preview = createFreezeFramePreview(movie);

    const likesEl = document.createElement('div');
    likesEl.className = 'fw-semibold mb-1';
    likesEl.dataset.likes = '';
    likesEl.textContent = `${movie.uiLabels?.likes ?? 'Likes'}: ${movie.likes ?? 0}`;

    const playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.className = 'btn btn-sm btn-dark mb-2';
    playBtn.dataset.play = '';
    playBtn.textContent = movie.uiLabels?.playTrailer ?? 'Play Trailer';
    playBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        document.dispatchEvent(new CustomEvent('movie:play-trailer', { detail: movie }));
    });

    const ul = document.createElement('ul');
    ul.className = 'list-unstyled mb-0';
    ul.dataset.reviews = '';
    for (const rev of reviews) {
        const li = document.createElement('li');
        li.className = 'mb-1';
        li.textContent = typeof rev === 'string' ? rev : `${rev.author}: ${rev.text}`;
        ul.appendChild(li);
    }

    detailsEl.append(preview, likesEl, playBtn, ul);
}

function appendMovies(movies, startIndex) {
    if (!container) return;
    const frag = document.createDocumentFragment();
    movies.forEach((movie, i) => {
        const globalIndex = startIndex + i;
        frag.appendChild(createCard(movie, globalIndex));
    });
    container.appendChild(frag);
}

function setupObserver() {
    if (observer || !sentinel) return;
    observer = new IntersectionObserver(
        async (entries) => {
            if (!entries[0]?.isIntersecting || loadingMore || !hasMore || state.viewMode !== 'gallery') {
                return;
            }
            loadingMore = true;
            const requestedLocale = state.locale;
            const requestedSeed = state.seed;
            const nextPage = galleryPage + 1;

            try {
                const [nextMovies, { trailerClips, uiLabels }] = await Promise.all([
                    fetchMoviesPage({ ...state, page: nextPage }),
                    getLocaleAssets(requestedLocale)
                ]);

                // Ignore stale responses if parameters changed mid-flight
                if (state.locale !== requestedLocale || state.seed !== requestedSeed || state.viewMode !== 'gallery') {
                    return;
                }

                if (!Array.isArray(nextMovies) || nextMovies.length === 0) {
                    hasMore = false;
                    return;
                }

                galleryPage = nextPage;
                if (nextMovies.length < state.pageSize) {
                    hasMore = false;
                }

                const enriched = nextMovies.map((m) => ({
                    ...m,
                    trailerClips,
                    uiLabels: m.uiLabels ?? uiLabels
                }));
                appendMovies(enriched, (galleryPage - 1) * state.pageSize);
            } catch (err) {
                console.error(err);
            } finally {
                loadingMore = false;
            }
        },
        { rootMargin: '200px' }
    );
    observer.observe(sentinel);
}

document.addEventListener('gallery:render', (e) => {
    if (!container) return;
    const { movies = [], reset = false, page = 1 } = e.detail ?? {};
    if (reset) {
        container.innerHTML = '';
        cardsByIndex.clear();
        galleryPage = page;
        hasMore = true;
        container.scrollTop = 0;

        const first = movies[0];
        if (first?.trailerClips?.length && first?.uiLabels && Object.keys(first.uiLabels).length > 0) {
            cachedLocale = state.locale;
            cachedTrailerClips = first.trailerClips;
            cachedUiLabels = first.uiLabels;
        }
    }
    if (movies.length < state.pageSize && page >= 1) {
        hasMore = false;
    }
    appendMovies(movies, (page - 1) * state.pageSize);
    setupObserver();
});

document.addEventListener('gallery:metrics', (e) => {
    const { metrics = [] } = e.detail ?? {};
    for (const m of metrics) {
        const entry = cardsByIndex.get(m.index);
        if (!entry) continue;
        entry.movie.likes = m.likes;
        entry.movie.reviews = m.reviews;
        if (!entry.details.classList.contains('d-none')) {
            renderDetails(entry.details, entry.movie);
        }
    }
});