const FILTER_MAP = {
    'none': 'none',
    'teal-orange': 'contrast(1.18) saturate(1.25) hue-rotate(-8deg)',
    'noir': 'grayscale(1) contrast(1.45) brightness(0.9)',
    'bleach-bypass': 'contrast(1.35) saturate(0.55) brightness(1.05)',
    'warm-grade': 'sepia(0.28) contrast(1.12) saturate(1.2)',
    'cool-grade': 'hue-rotate(15deg) saturate(1.15) contrast(1.1)'
};

const PALETTE_MAP = {
    'poster-noir': ['#0b0d12', '#262b38', '#f5c518'],
    'widescreen-ember': ['#180907', '#7a1c12', '#ffb347'],
    'cinema-steel': ['#09131c', '#1e3a52', '#9bd0ff'],
    'amber-vignette': ['#191106', '#5c3a10', '#ffd27d']
};

let modalInstance = null;
let animFrameId = null;
let audioCtx = null;
let firedHits = new Set();
let clipVideos = [];
let clipUrlsLoaded = '';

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
            <h5 class="modal-title" data-trailer-title></h5>
            <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
          </div>
          <div class="modal-body p-0 position-relative">
            <canvas id="trailer-canvas" width="800" height="450" class="w-100 d-block"></canvas>
          </div>
          <div class="modal-footer border-secondary d-flex justify-content-between">
            <button type="button" class="btn btn-sm btn-outline-light" data-trailer-toggle></button>
            <span class="small text-secondary" data-trailer-time></span>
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

function stopAudio() {
    if (audioCtx) {
        audioCtx.close().catch(() => { });
        audioCtx = null;
    }
    firedHits.clear();
}

function stopTrailer() {
    if (animFrameId !== null) {
        cancelAnimationFrame(animFrameId);
        animFrameId = null;
    }
    for (const v of clipVideos) {
        if (v) v.pause();
    }
    stopAudio();
}

function ensureClipVideos(urls) {
    const list = Array.isArray(urls) ? urls : [];
    const key = list.join('|');
    if (key === clipUrlsLoaded) return;
    clipUrlsLoaded = key;
    clipVideos = list.map((url) => {
        const video = document.createElement('video');
        video.src = url;
        video.muted = true;
        video.playsInline = true;
        video.preload = 'auto';
        return video;
    });
}

function startAudio(audioSpec) {
    stopAudio();
    if (!audioSpec) return;
    const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextCtor) return;

    audioCtx = new AudioContextCtor();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = (audioSpec.musicTrackId ?? 1) % 2 === 0 ? 'triangle' : 'sine';
    osc.frequency.value = 55 + (audioSpec.musicTrackId ?? 1) * 11;
    gain.gain.value = (audioSpec.masterGain ?? 0.5) * 0.1;
    osc.connect(gain).connect(audioCtx.destination);
    osc.start();
}

function triggerAudioHits(elapsedSec, audioSpec) {
    if (!audioCtx || !Array.isArray(audioSpec?.hitTimestampsSec)) return;
    audioSpec.hitTimestampsSec.forEach((ts, idx) => {
        if (elapsedSec >= ts && !firedHits.has(idx)) {
            firedHits.add(idx);
            const osc = audioCtx.createOscillator();
            const gain = audioCtx.createGain();
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(110 + (audioSpec.impactCueId ?? 1) * 20, audioCtx.currentTime);
            osc.frequency.exponentialRampToValueAtTime(32, audioCtx.currentTime + 0.25);
            gain.gain.setValueAtTime((audioSpec.masterGain ?? 0.5) * 0.22, audioCtx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.28);
            osc.connect(gain).connect(audioCtx.destination);
            osc.start();
            osc.stop(audioCtx.currentTime + 0.3);
        }
    });
}

function drawFreezeFrame(ctx, canvas, movie, spec) {
    const { width, height } = canvas;
    const palette = PALETTE_MAP[spec.freezeFrameStyle] || PALETTE_MAP['poster-noir'];
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, palette[0]);
    grad.addColorStop(1, palette[1]);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = palette[2];
    ctx.font = `800 ${Math.round(height * 0.11)}px system-ui, sans-serif`;
    ctx.fillText(spec.freezeFrameCaption || movie.title || '', width / 2, height * 0.45);

    const billing = spec.titleAnimation?.billingLine || '';
    if (billing) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.font = `600 ${Math.round(height * 0.042)}px system-ui, sans-serif`;
        ctx.fillText(billing, width / 2, height * 0.65);
    }
}

function drawScene(ctx, canvas, movie, elapsedSec, spec) {
    const { width, height } = canvas;
    const segments = Array.isArray(spec.segments) ? spec.segments : [];
    const seg = segments.find((s) => elapsedSec >= s.startSec && elapsedSec < s.startSec + s.durationSec)
        || segments[segments.length - 1];

    const segProgress = seg
        ? Math.min(1, Math.max(0, (elapsedSec - seg.startSec) / Math.max(0.01, seg.durationSec)))
        : 0;

    const zoom = seg
        ? (seg.zoomStart ?? 1) + ((seg.zoomEnd ?? 1) - (seg.zoomStart ?? 1)) * segProgress
        : 1 + Math.sin((elapsedSec / Math.max(1, spec.durationSeconds)) * Math.PI) * 0.08;

    const rng = makeRng(spec.baseSeed);
    const palette = PALETTE_MAP[spec.freezeFrameStyle] || PALETTE_MAP['poster-noir'];

    ctx.save();
    ctx.filter = FILTER_MAP[seg?.filterPreset] || 'none';

    const video = seg && clipVideos.length
        ? clipVideos[Math.abs(seg.clipIndex ?? 0) % clipVideos.length]
        : null;

    if (video && video.readyState >= 2) {
        if (video.paused) {
            video.playbackRate = seg.playbackRate || 1;
            video.play().catch(() => { });
        }
        const drawW = width * zoom;
        const drawH = height * zoom;
        ctx.drawImage(video, (width - drawW) / 2, (height - drawH) / 2, drawW, drawH);
    } else {
        const grad = ctx.createLinearGradient(0, 0, width, height);
        grad.addColorStop(0, palette[0]);
        grad.addColorStop(1, palette[1]);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);

        for (let i = 0; i < 18; i++) {
            const bx = rng() * width;
            const by = rng() * height;
            const radius = 24 + rng() * 90;
            const driftX = Math.sin(elapsedSec * 1.4 + i) * 28;
            const driftY = Math.cos(elapsedSec * 1.1 + i * 0.7) * 18;
            ctx.fillStyle = palette[2] + '22';
            ctx.beginPath();
            ctx.arc(bx + driftX, by + driftY, radius, 0, Math.PI * 2);
            ctx.fill();
        }
    }
    ctx.restore();

    const anim = spec.titleAnimation;
    const inSec = anim?.inSec ?? 0.3;
    const holdSec = anim?.holdSec ?? spec.durationSeconds * 0.55;

    if (anim && elapsedSec >= inSec && elapsedSec <= inSec + holdSec) {
        const t = Math.min(1, (elapsedSec - inSec) / 0.45);
        const offsetY = anim.preset === 'slam' ? (1 - t) * -60 : (1 - t) * 24;

        ctx.save();
        ctx.globalAlpha = t;
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffffff';
        ctx.font = `800 ${Math.round(height * 0.1)}px system-ui, sans-serif`;
        ctx.fillText(spec.freezeFrameCaption || movie.title || '', width / 2, height * 0.44 + offsetY);

        if (anim.billingLine) {
            ctx.font = `600 ${Math.round(height * 0.042)}px system-ui, sans-serif`;
            ctx.fillText(anim.billingLine, width / 2, height * 0.63);
        }

        if (anim.castLine) {
            ctx.font = `400 ${Math.round(height * 0.032)}px system-ui, sans-serif`;
            ctx.fillText(anim.castLine, width / 2, height * 0.74);
        }
        ctx.restore();
    }

    if (seg?.transitionOut === 'flash-white' && segProgress > 0.85) {
        ctx.fillStyle = `rgba(255, 255, 255, ${(segProgress - 0.85) * 4})`;
        ctx.fillRect(0, 0, width, height);
    }

    const overallProgress = Math.min(1, elapsedSec / Math.max(0.1, spec.durationSeconds));
    const barW = Math.min(520, width * 0.65);
    const barX = (width - barW) / 2;
    const barY = height - 28;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.fillRect(barX, barY, barW, 5);
    ctx.fillStyle = palette[2];
    ctx.fillRect(barX, barY, barW * overallProgress, 5);
}

function playTrailer(movie) {
    const modalEl = ensureModal();
    const titleEl = modalEl.querySelector('[data-trailer-title]');
    const toggleBtn = modalEl.querySelector('[data-trailer-toggle]');
    const timeEl = modalEl.querySelector('[data-trailer-time]');
    const canvas = modalEl.querySelector('#trailer-canvas');
    const ctx = canvas.getContext('2d');

    if (titleEl) titleEl.textContent = `${movie.title ?? ''} (${movie.year ?? ''})`;

    const spec = movie.trailer ?? {};
    const baseSeed = hashSeed(spec.seed ?? `${movie.index ?? 0}:${movie.title ?? ''}`);
    const durationSeconds = spec.durationSeconds ?? 7;
    const resolvedSpec = {
        ...spec,
        baseSeed,
        durationSeconds
    };

    ensureClipVideos(movie.trailerClips);
    stopTrailer();
    drawFreezeFrame(ctx, canvas, movie, resolvedSpec);

    const durationMs = durationSeconds * 1000;
    let startTime = performance.now();
    let pausedAt = null;
    let isPlaying = true;

    const updateTimeLabel = (elapsedMs) => {
        if (!timeEl) return;
        const cur = Math.min(durationSeconds, elapsedMs / 1000).toFixed(1);
        timeEl.textContent = `${cur}s / ${durationSeconds.toFixed(1)}s`;
    };

    const tick = (now) => {
        if (!isPlaying) return;
        const elapsedMs = now - startTime;
        const elapsedSec = Math.min(durationSeconds, elapsedMs / 1000);
        triggerAudioHits(elapsedSec, resolvedSpec.audio);
        drawScene(ctx, canvas, movie, elapsedSec, resolvedSpec);
        updateTimeLabel(elapsedMs);

        if (elapsedMs < durationMs) {
            animFrameId = requestAnimationFrame(tick);
        } else {
            animFrameId = null;
            isPlaying = false;
            stopAudio();
            drawFreezeFrame(ctx, canvas, movie, resolvedSpec);
        }
    };

    if (toggleBtn) {
        toggleBtn.onclick = () => {
            if (isPlaying) {
                isPlaying = false;
                pausedAt = performance.now() - startTime;
                if (animFrameId !== null) {
                    cancelAnimationFrame(animFrameId);
                    animFrameId = null;
                }
                for (const v of clipVideos) {
                    if (v) v.pause();
                }
                stopAudio();
            } else {
                isPlaying = true;
                const offset = pausedAt !== null && pausedAt < durationMs ? pausedAt : 0;
                startTime = performance.now() - offset;
                startAudio(resolvedSpec.audio);
                animFrameId = requestAnimationFrame(tick);
            }
        };
    }

    startAudio(resolvedSpec.audio);
    updateTimeLabel(0);
    animFrameId = requestAnimationFrame(tick);
    modalInstance?.show();
}

document.addEventListener('movie:play-trailer', (e) => {
    if (e.detail) playTrailer(e.detail);
});