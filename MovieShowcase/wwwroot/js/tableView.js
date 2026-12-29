const moviesTbody = document.getElementById('movies-tbody');
const moviesByIndex = new Map();
let openIndex = null;

const FREEZE_PALETTE = {
    'poster-noir': ['#0b0d12', '#262b38', '#f5c518'],
    'widescreen-ember': ['#180907', '#7a1c12', '#ffb347'],
    'cinema-steel': ['#09131c', '#1e3a52', '#9bd0ff'],
    'amber-vignette': ['#191106', '#5c3a10', '#ffd27d']
};

export function renderMoviesTable(movies, startIndex = 0, clear = true) {
    if (!moviesTbody) return;
    if (clear || startIndex === 0) {
        moviesByIndex.clear();
    }
    openIndex = null;

    const fragment = document.createDocumentFragment();

    movies.forEach((movie, idx) => {
        const key = startIndex + idx;
        moviesByIndex.set(key, movie);

        const tr = document.createElement('tr');
        tr.dataset.key = String(key);
        tr.style.cursor = 'pointer';
        tr.innerHTML = '<td></td><td></td><td></td><td></td><td></td>';

        const [indexTd, genreTd, titleTd, castTd, yearTd] = tr.children;
        indexTd.textContent = String(movie.index ?? key + 1);
        genreTd.textContent = movie.genre ?? '';
        titleTd.textContent = movie.title ?? '';
        castTd.textContent = Array.isArray(movie.cast) ? movie.cast.join(', ') : (movie.cast ?? '');
        yearTd.textContent = String(movie.year ?? '');

        const detailTr = document.createElement('tr');
        detailTr.className = 'd-none bg-light';
        detailTr.dataset.detailFor = String(key);
        detailTr.innerHTML = '<td colspan="5"></td>';

        tr.addEventListener('click', () => toggleRow(key, detailTr));
        fragment.append(tr, detailTr);
    });

    moviesTbody.replaceChildren(fragment);
}

export function updateTableMetrics(metricsList) {
    if (!moviesTbody || !Array.isArray(metricsList)) return;

    for (const m of metricsList) {
        const movie = moviesByIndex.get(m.index);
        if (!movie) continue;

        movie.likes = m.likes;
        movie.reviews = m.reviews;

        if (openIndex === m.index) {
            const detailTr = moviesTbody.querySelector(`tr[data-detail-for="${m.index}"]`);
            if (detailTr && !detailTr.classList.contains('d-none')) {
                fillDetail(detailTr.firstElementChild, movie);
            }
        }
    }
}

function toggleRow(key, detailTr) {
    const willOpen = detailTr.classList.contains('d-none');

    if (openIndex !== null) {
        moviesTbody.querySelector(`tr[data-detail-for="${openIndex}"]`)?.classList.add('d-none');
    }

    if (!willOpen) {
        openIndex = null;
        return;
    }

    const movie = moviesByIndex.get(key);
    if (!movie) return;

    fillDetail(detailTr.firstElementChild, movie);
    detailTr.classList.remove('d-none');
    openIndex = key;
}

function fillDetail(td, movie) {
    const reviews = Array.isArray(movie.reviews) ? movie.reviews : [];
    const spec = movie.trailer ?? {};
    const palette = FREEZE_PALETTE[spec.freezeFrameStyle] || FREEZE_PALETTE['poster-noir'];
    const billing = spec.titleAnimation?.billingLine || '';

    td.innerHTML = `
        <div class="p-3 d-flex flex-column flex-md-row gap-3 align-items-start">
            <div class="border rounded p-3 text-center d-flex flex-column justify-content-between" data-freeze style="min-width: 260px; min-height: 132px;">
                <div>
                    <div class="fw-bold text-uppercase" data-title></div>
                    <div class="small mt-1 text-white-50" data-billing></div>
                </div>
                <button type="button" class="btn btn-sm btn-primary mt-3" data-play></button>
            </div>
            <div class="flex-grow-1 small">
                <div class="fw-semibold mb-1" data-likes></div>
                <ul class="list-group list-group-flush" data-reviews></ul>
            </div>
        </div>`;

    const freezeEl = td.querySelector('[data-freeze]');
    freezeEl.style.background = `linear-gradient(135deg, ${palette[0]}, ${palette[1]})`;

    const titleEl = td.querySelector('[data-title]');
    titleEl.style.color = palette[2];
    titleEl.textContent = spec.freezeFrameCaption || movie.title || '';

    const billingEl = td.querySelector('[data-billing]');
    billingEl.textContent = billing;
    billingEl.classList.toggle('d-none', !billing);

    const playBtn = td.querySelector('[data-play]');
    playBtn.textContent = movie.uiLabels?.playTrailer || 'Play Trailer';
    playBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        document.dispatchEvent(new CustomEvent('movie:play-trailer', { detail: movie }));
    });

    td.querySelector('[data-likes]').textContent = `${movie.uiLabels?.likes || 'Likes'}: ${movie.likes ?? 0}`;

    const ul = td.querySelector('[data-reviews]');
    for (const r of reviews) {
        const li = document.createElement('li');
        li.className = 'list-group-item bg-transparent px-0 py-1';
        li.textContent = typeof r === 'string' ? r : `${r.author}: ${r.text}`;
        ul.appendChild(li);
    }
}