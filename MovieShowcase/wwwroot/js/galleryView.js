import { fetchMoviesPage, fetchTrailerClips, fetchUiLabels } from './api.js';
import { state } from './state.js';

const container = document.getElementById('gallery-container');
const sentinel = document.getElementById('gallery-sentinel');
const cardsByIndex = new Map();

let galleryPage = 1;
let loadingMore = false;
let observer = null;
let cachedLocale = '';
let cachedTrailerClips = [];
let cachedUiLabels = {};

async function getLocaleAssets(locale) {
    if (cachedLocale === locale && cachedTrailerClips.length > 0 && Object.keys(cachedUiLabels).length > 0) {
        return { trailerClips: cachedTrailerClips, uiLabels: cachedUiLabels };
    }

    const [clips, labels] = await Promise.all([
        fetchTrailerClips(locale),
        fetchUiLabels(locale)
    ]);

    cachedLocale = locale;
    cachedTrailerClips = Array.isArray(clips) ? clips : [];
    cachedUiLabels = labels && typeof labels === 'object' ? labels : {};

    return { trailerClips: cachedTrailerClips, uiLabels: cachedUiLabels };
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
    toggleBtn.textContent = movie.uiLabels?.detailsAndTrailer ?? '';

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
    detailsEl.innerHTML = `
    <div class="fw-semibold mb-1" data-likes></div>
    <button type="button" class="btn btn-sm btn-dark mb-2" data-play></button>
    <ul class="list-unstyled mb-0" data-reviews></ul>
  `;

    detailsEl.querySelector('[data-likes]').textContent = `${movie.uiLabels?.likes ?? ''}: ${movie.likes ?? 0}`;
    detailsEl.querySelector('[data-play]').textContent = movie.uiLabels?.playTrailer ?? '';

    const ul = detailsEl.querySelector('[data-reviews]');
    for (const rev of reviews) {
        const li = document.createElement('li');
        li.className = 'mb-1';
        li.textContent = typeof rev === 'string' ? rev : `${rev.author}: ${rev.text}`;
        ul.appendChild(li);
    }

    detailsEl.querySelector('[data-play]').addEventListener('click', (e) => {
        e.stopPropagation();
        document.dispatchEvent(new CustomEvent('movie:play-trailer', { detail: movie }));
    });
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
            if (!entries[0]?.isIntersecting || loadingMore || state.viewMode !== 'gallery') return;
            loadingMore = true;
            try {
                galleryPage += 1;
                const [nextMovies, { trailerClips, uiLabels }] = await Promise.all([
                    fetchMoviesPage({ ...state, page: galleryPage }),
                    getLocaleAssets(state.locale)
                ]);
                if (!Array.isArray(nextMovies) || nextMovies.length === 0) return;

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
        container.scrollTop = 0;

        const first = movies[0];
        if (first?.trailerClips) {
            cachedLocale = state.locale;
            cachedTrailerClips = first.trailerClips;
        }
        if (first?.uiLabels) {
            cachedLocale = state.locale;
            cachedUiLabels = first.uiLabels;
        }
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