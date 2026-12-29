import { fetchMoviesPage, fetchMovieMetrics, fetchTrailerClips, fetchUiLabels } from './api.js';
import { state, clampStep, diffParams } from './state.js';
import { renderMoviesTable, updateTableMetrics } from './tableView.js';

const els = {
    lang: document.getElementById('lang-select'),
    seed: document.getElementById('seed-input'),
    randomSeed: document.getElementById('random-seed-btn'),
    likesRange: document.getElementById('likes-range'),
    likesValue: document.getElementById('likes-value'),
    reviewsInput: document.getElementById('reviews-range'),
    viewRadios: document.querySelectorAll('input[name="view-mode"]'),
    tableWrap: document.getElementById('movies-table')?.closest('.table-responsive'),
    galleryWrap: document.getElementById('gallery-container'),
    paginationBar: document.getElementById('prev-page-btn')?.closest('.pagination, .d-flex, nav') ?? null,
    prevPage: document.getElementById('prev-page-btn'),
    nextPage: document.getElementById('next-page-btn'),
    pageLabel: document.getElementById('page-indicator')
};

let debounceTimer = null;
let activeRequestId = 0;
let cachedLocale = '';
let cachedTrailerClips = [];
let cachedUiLabels = {};

function generateRandomSeed48Plus() {
    const bytes = new Uint8Array(7);
    crypto.getRandomValues(bytes);
    bytes[0] |= 0x80;
    let value = 0n;
    for (const b of bytes) value = (value << 8n) | BigInt(b);
    return value.toString();
}

function readControlsIntoNextState() {
    const likes = clampStep(els.likesRange?.value ?? state.likes);
    const reviews = clampStep(els.reviewsInput?.value ?? state.reviews);
    const checkedView = [...(els.viewRadios ?? [])].find((r) => r.checked)?.value ?? state.viewMode;
    const rawSeed = (els.seed?.value ?? '').trim();

    return {
        ...state,
        locale: els.lang?.value || state.locale,
        seed: rawSeed || state.seed,
        likes,
        reviews,
        viewMode: checkedView
    };
}

function syncControlLabels() {
    if (els.lang && els.lang.value !== state.locale) els.lang.value = state.locale;
    if (els.seed && els.seed.value !== state.seed) els.seed.value = state.seed;
    if (els.likesValue) els.likesValue.textContent = state.likes.toFixed(1);
    if (els.likesRange) els.likesRange.value = String(state.likes);
    if (els.reviewsInput) els.reviewsInput.value = state.reviews.toFixed(1);
    if (els.pageLabel) els.pageLabel.textContent = `Page ${state.page}`;
    if (els.prevPage) els.prevPage.disabled = state.page <= 1;
}

function syncViewVisibility() {
    const isGallery = state.viewMode === 'gallery';
    els.tableWrap?.classList.toggle('d-none', isGallery);
    els.galleryWrap?.classList.toggle('d-none', !isGallery);
    els.paginationBar?.classList.toggle('d-none', isGallery);
}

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

function enrichMovies(movies, trailerClips, uiLabels) {
    return (Array.isArray(movies) ? movies : []).map((m) => ({
        ...m,
        trailerClips,
        uiLabels: m.uiLabels ?? uiLabels
    }));
}

async function applyStateChange(prev, { forceFull = false, keepPage = false } = {}) {
    const { structureChanged, metricsChanged, viewChanged } = diffParams(prev, state);
    const requestId = ++activeRequestId;

    syncControlLabels();
    syncViewVisibility();

    if (viewChanged && state.viewMode === 'gallery' && els.galleryWrap) {
        els.galleryWrap.scrollTop = 0;
    }

    try {
        if (forceFull || structureChanged || viewChanged) {
            const [rawMovies, { trailerClips, uiLabels }] = await Promise.all([
                fetchMoviesPage(state),
                getLocaleAssets(state.locale)
            ]);
            if (requestId !== activeRequestId) return;

            const movies = enrichMovies(rawMovies, trailerClips, uiLabels);
            const startIndex = (state.page - 1) * state.pageSize;
            if (els.nextPage) els.nextPage.disabled = movies.length < state.pageSize;

            if (state.viewMode === 'table') {
                renderMoviesTable(movies, startIndex, true);
            } else {
                document.dispatchEvent(
                    new CustomEvent('gallery:render', { detail: { movies, reset: true, page: state.page } })
                );
            }
            return;
        }

        if (metricsChanged) {
            const metrics = await fetchMovieMetrics(state);
            if (requestId !== activeRequestId) return;

            if (state.viewMode === 'table') {
                updateTableMetrics(metrics);
            } else {
                document.dispatchEvent(new CustomEvent('gallery:metrics', { detail: { metrics } }));
            }
            return;
        }

        if (keepPage && state.viewMode === 'table') {
            const [rawMovies, { trailerClips, uiLabels }] = await Promise.all([
                fetchMoviesPage(state),
                getLocaleAssets(state.locale)
            ]);
            if (requestId !== activeRequestId) return;

            const movies = enrichMovies(rawMovies, trailerClips, uiLabels);
            if (movies.length === 0 && state.page > 1) {
                state.page = prev.page;
                syncControlLabels();
                if (els.nextPage) els.nextPage.disabled = true;
                return;
            }

            if (els.nextPage) els.nextPage.disabled = movies.length < state.pageSize;
            renderMoviesTable(movies, (state.page - 1) * state.pageSize, true);
        }
    } catch (err) {
        console.error(err);
    }
}

function scheduleParamSync(delayMs = 120) {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
        const prev = { ...state };
        const next = readControlsIntoNextState();
        const { structureChanged, metricsChanged } = diffParams(prev, next);

        Object.assign(state, next);
        if (structureChanged || metricsChanged) {
            state.page = 1;
        }
        applyStateChange(prev);
    }, delayMs);
}

function bindEvents() {
    els.lang?.addEventListener('change', () => scheduleParamSync(0));
    els.seed?.addEventListener('input', () => scheduleParamSync(250));

    els.randomSeed?.addEventListener('click', () => {
        if (!els.seed) return;
        els.seed.value = generateRandomSeed48Plus();
        scheduleParamSync(0);
    });

    els.likesRange?.addEventListener('input', () => {
        if (els.likesValue) {
            els.likesValue.textContent = clampStep(els.likesRange.value).toFixed(1);
        }
        scheduleParamSync(120);
    });

    els.reviewsInput?.addEventListener('input', () => scheduleParamSync(180));
    els.reviewsInput?.addEventListener('change', () => scheduleParamSync(0));

    for (const radio of els.viewRadios ?? []) {
        radio.addEventListener('change', () => scheduleParamSync(0));
    }

    els.prevPage?.addEventListener('click', () => {
        if (state.page <= 1) return;
        const prev = { ...state };
        state.page -= 1;
        applyStateChange(prev, { keepPage: true });
    });

    els.nextPage?.addEventListener('click', () => {
        const prev = { ...state };
        state.page += 1;
        applyStateChange(prev, { keepPage: true });
    });
}

bindEvents();
applyStateChange({ ...state }, { forceFull: true });