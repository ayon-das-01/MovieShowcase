const moviesTbody = document.getElementById('movies-tbody');
const moviesByIndex = new Map();
let openIndex = null;

export function renderMoviesTable(movies, startIndex = 0, clear = false) {
    if (!moviesTbody) return;
    if (clear) moviesByIndex.clear();
    openIndex = null;

    const fragment = document.createDocumentFragment();

    movies.forEach((movie, idx) => {
        const key = startIndex + idx;
        moviesByIndex.set(key, movie);

        const tr = document.createElement('tr');
        tr.dataset.key = key;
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
        detailTr.dataset.detailFor = key;
        detailTr.innerHTML = '<td colspan="5"></td>';

        tr.addEventListener('click', () => toggleRow(key, detailTr));
        fragment.append(tr, detailTr);
    });

    moviesTbody.replaceChildren(fragment);
}

export function updateTableMetrics(metricsList) {
    if (!moviesTbody) return;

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
    const reviews = movie.reviews ?? [];
    td.innerHTML = `
        <div class="p-3 d-flex flex-column flex-md-row gap-3">
            <div class="border rounded p-3 bg-dark text-white" style="min-width: 240px;">
                <div class="fw-semibold my-2" data-title></div>
                <button type="button" class="btn btn-sm btn-primary" data-play></button>
            </div>
            <div class="flex-grow-1 small">
                <div class="fw-semibold mb-1" data-likes></div>
                <ul class="list-group list-group-flush" data-reviews></ul>
            </div>
        </div>`;

    td.querySelector('[data-title]').textContent = movie.title ?? '';
    td.querySelector('[data-play]').textContent = movie.uiLabels?.playTrailer ?? '';
    td.querySelector('[data-likes]').textContent = `${movie.uiLabels?.likes ?? ''}: ${movie.likes ?? 0}`;

    const ul = td.querySelector('[data-reviews]');
    for (const r of reviews) {
        const li = document.createElement('li');
        li.className = 'list-group-item bg-transparent px-0 py-1';
        li.textContent = typeof r === 'string' ? r : `${r.author}: ${r.text}`;
        ul.appendChild(li);
    }

    td.querySelector('[data-play]').addEventListener('click', (e) => {
        e.stopPropagation();
        document.dispatchEvent(new CustomEvent('movie:play-trailer', { detail: movie }));
    });
}