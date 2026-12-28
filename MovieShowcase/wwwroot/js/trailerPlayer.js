let modalInstance = null;
let animFrameId = null;

function ensureModal() {
    let modalEl = document.getElementById('trailer-modal');
    if (!modalEl) {
        modalEl = document.createElement('div');
        modalEl.id = 'trailer-modal';
        modalEl.className = 'modal fade';
        modalEl.tabIndex = -1;
        modalEl.innerHTML = `
      <div class="modal-dialog modal-lg modal-dialog-centered">
        <div class="modal-content bg-dark text-white">
          <div class="modal-header border-secondary">
            <h5 class="modal-title" data-trailer-title>Trailer</h5>
            <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal" aria-label="Close"></button>
          </div>
          <div class="modal-body p-0">
            <canvas id="trailer-canvas" width="800" height="450" class="w-100 d-block"></canvas>
          </div>
        </div>
      </div>
    `;
        document.body.appendChild(modalEl);
        modalEl.addEventListener('hidden.bs.modal', stopTrailer);
    }

    if (!modalInstance && window.bootstrap?.Modal) {
        modalInstance = new window.bootstrap.Modal(modalEl);
    }

    return modalEl;
}

function hashSeed(input) {
    let h = 2166136261 >>> 0;
    const str = String(input ?? '');
    for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return h >>> 0;
}

function makeRng(seedNum) {
    let s = seedNum >>> 0;
    return () => {
        s = (s + 0x6d2b79f5) >>> 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function stopTrailer() {
    if (animFrameId !== null) {
        cancelAnimationFrame(animFrameId);
        animFrameId = null;
    }
}

function drawScene(ctx, canvas, movie, progress, spec) {
    const { width, height } = canvas;
    const rng = makeRng(spec.baseSeed);

    const hueA = spec.hueA;
    const hueB = spec.hueB;
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, `hsl(${hueA}, 65%, 14%)`);
    grad.addColorStop(1, `hsl(${hueB}, 70%, 8%)`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    for (let i = 0; i < 18; i++) {
        const bx = rng() * width;
        const by = rng() * height;
        const radius = 24 + rng() * 90;
        const driftX = Math.sin(progress * Math.PI * 2 + i) * 28;
        const driftY = Math.cos(progress * Math.PI * 2 + i * 0.7) * 18;
        ctx.fillStyle = `hsla(${(hueA + i * 19) % 360}, 75%, 55%, 0.12)`;
        ctx.beginPath();
        ctx.arc(bx + driftX, by + driftY, radius, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.restore();

    const phase = Math.floor(progress * 4);
    const cues = [
        spec.tagline || 'COMING SOON',
        (movie.genre || 'FEATURE').toUpperCase(),
        Array.isArray(movie.cast) && movie.cast.length ? movie.cast.slice(0, 2).join(' & ') : 'STARRING CAST',
        String(movie.year || '')
    ];

    const zoom = 1 + Math.sin(progress * Math.PI) * 0.08;
    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.scale(zoom, zoom);

    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.font = '600 22px system-ui, sans-serif';
    ctx.fillText(cues[phase % cues.length], 0, -68);

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 52px system-ui, sans-serif';
    ctx.fillText(movie.title || 'Untitled', 0, 8);

    const barW = Math.min(520, width * 0.65);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.fillRect(-barW / 2, 56, barW, 6);
    ctx.fillStyle = `hsl(${hueA}, 90%, 60%)`;
    ctx.fillRect(-barW / 2, 56, barW * Math.min(1, progress), 6);

    ctx.restore();
}

function playTrailer(movie) {
    const modalEl = ensureModal();
    const titleEl = modalEl.querySelector('[data-trailer-title]');
    const canvas = modalEl.querySelector('#trailer-canvas');
    const ctx = canvas.getContext('2d');

    if (titleEl) titleEl.textContent = `${movie.title ?? 'Trailer'} (${movie.year ?? ''})`;

    const spec = movie.trailer ?? {};
    const baseSeed = hashSeed(spec.seed ?? `${movie.index ?? 0}:${movie.title ?? ''}`);
    const rng = makeRng(baseSeed);
    const resolvedSpec = {
        baseSeed,
        hueA: spec.hueA ?? Math.floor(rng() * 360),
        hueB: spec.hueB ?? Math.floor(rng() * 360),
        tagline: spec.tagline ?? 'THIS SEASON',
        durationMs: (spec.durationSeconds ?? 7) * 1000
    };

    stopTrailer();
    drawScene(ctx, canvas, movie, 0, resolvedSpec);

    const startTime = performance.now();
    function tick(now) {
        const elapsed = now - startTime;
        const progress = Math.min(1, elapsed / resolvedSpec.durationMs);
        drawScene(ctx, canvas, movie, progress, resolvedSpec);

        if (progress < 1) {
            animFrameId = requestAnimationFrame(tick);
        } else {
            animFrameId = null;
        }
    }

    animFrameId = requestAnimationFrame(tick);
    modalInstance?.show();
}

document.addEventListener('movie:play-trailer', (e) => {
    if (e.detail) playTrailer(e.detail);
});