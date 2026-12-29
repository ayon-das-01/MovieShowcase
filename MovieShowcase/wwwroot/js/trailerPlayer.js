const FILTER_MAP = {
    'none': 'none',
    'teal-orange': 'contrast(1.22) saturate(1.3) hue-rotate(-10deg)',
    'noir': 'grayscale(1) contrast(1.5) brightness(0.88)',
    'bleach-bypass': 'contrast(1.38) saturate(0.5) brightness(1.06)',
    'warm-grade': 'sepia(0.32) contrast(1.15) saturate(1.25)',
    'cool-grade': 'hue-rotate(18deg) saturate(1.2) contrast(1.12)'
};

const PALETTE_MAP = {
    'poster-noir': ['#0b0d12', '#262b38', '#f5c518'],
    'widescreen-ember': ['#180907', '#7a1c12', '#ffb347'],
    'cinema-steel': ['#09131c', '#1e3a52', '#9bd0ff'],
    'amber-vignette': ['#191106', '#5c3a10', '#ffd27d']
};

const LAYOUTS = ['full', 'split-v', 'split-h', 'pip-corner', 'triptych'];
const TITLE_MODES = ['center-slam', 'lower-third', 'top-left-slate', 'split-wipe'];
const SCALES = {
    minor: [0, 2, 3, 5, 7, 8, 10],
    dorian: [0, 2, 3, 5, 7, 9, 10],
    phrygian: [0, 1, 3, 5, 7, 8, 10],
    lydian: [0, 2, 4, 6, 7, 9, 11]
};

let modalInstance = null;
let animFrameId = null;
let audioCtx = null;
let scoreTimerId = null;
let firedHits = new Set();
let clipVideos = [];
let clipUrlsLoaded = '';
let activeSegmentKey = '';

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

        modalEl.addEventListener('hide.bs.modal', () => {
            const active = document.activeElement;
            if (active && modalEl.contains(active)) active.blur();
        });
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

function pauseAllClips() {
    for (const v of clipVideos) {
        if (v && !v.paused) v.pause();
    }
}

function ensureClipVideos(urls) {
    const list = Array.isArray(urls) ? urls.filter(Boolean) : [];
    const key = list.join('|');
    if (key === clipUrlsLoaded) return;

    pauseAllClips();
    clipUrlsLoaded = key;
    activeSegmentKey = '';

    clipVideos = list.map((url) => {
        const video = document.createElement('video');
        video.src = url;
        video.muted = true;
        video.playsInline = true;
        video.preload = 'auto';
        video.loop = true;
        return video;
    });
}

function buildEditorialPlan(movie, spec, baseSeed, durationSeconds) {
    const rng = makeRng(hashSeed(`${baseSeed}:plan`));
    const rawSegments = Array.isArray(spec.segments) && spec.segments.length > 0
        ? spec.segments
        : null;

    const segCount = rawSegments ? rawSegments.length : (4 + Math.floor(rng() * 4));
    const weights = Array.from({ length: segCount }, () => 0.65 + rng() * 1.15);
    const weightSum = weights.reduce((a, b) => a + b, 0);

    let cursor = 0;
    const segments = weights.map((w, i) => {
        const base = rawSegments?.[i % rawSegments.length] ?? {};
        const durationSec = i === segCount - 1
            ? Math.max(0.6, durationSeconds - cursor)
            : Math.max(0.65, (w / weightSum) * durationSeconds);
        const startSec = cursor;
        cursor += durationSec;

        const clipCount = Math.max(1, clipVideos.length || 1);
        const primaryClip = typeof base.clipIndex === 'number'
            ? (base.clipIndex + Math.floor(rng() * clipCount)) % clipCount
            : Math.floor(rng() * clipCount);
        const secondaryClip = (primaryClip + 1 + Math.floor(rng() * Math.max(1, clipCount - 1))) % clipCount;

        const zoomA = 1.0 + rng() * 0.14;
        const zoomB = zoomA + (rng() - 0.42) * 0.28;

        return {
            startSec,
            durationSec,
            clipIndex: primaryClip,
            secondaryClip,
            layout: LAYOUTS[Math.floor(rng() * LAYOUTS.length)],
            panStartX: 0.25 + rng() * 0.5,
            panStartY: 0.25 + rng() * 0.5,
            panEndX: 0.25 + rng() * 0.5,
            panEndY: 0.25 + rng() * 0.5,
            zoomStart: base.zoomStart ?? zoomA,
            zoomEnd: base.zoomEnd ?? Math.max(1.0, zoomB),
            playbackRate: base.playbackRate ?? (0.85 + rng() * 0.45),
            filterPreset: base.filterPreset ?? Object.keys(FILTER_MAP)[Math.floor(rng() * 6)],
            transitionOut: base.transitionOut ?? (rng() > 0.55 ? 'flash-white' : 'dip-black'),
            clipOffsetSec: base.clipOffsetSec,
            isActSlate: i > 0 && i < segCount - 1 && rng() < 0.22
        };
    });

    const scaleKeys = Object.keys(SCALES);
    const scaleName = scaleKeys[Math.floor(rng() * scaleKeys.length)];
    const rootMidi = 43 + Math.floor(rng() * 12); // G2..F#3
    const bpm = 96 + Math.floor(rng() * 44);

    return {
        segments,
        titleMode: TITLE_MODES[Math.floor(rng() * TITLE_MODES.length)],
        actLine: [
            movie.genre,
            movie.year ? `${movie.year}` : '',
            spec.titleAnimation?.billingLine || ''
        ].filter(Boolean).join(' · '),
        score: {
            scale: SCALES[scaleName],
            rootMidi,
            bpm,
            pattern: Array.from({ length: 8 }, () => Math.floor(rng() * 7))
        }
    };
}

function seekVideoForSegment(video, baseSeed, segIndex, seg, slot) {
    if (!video || video.readyState < 1) return;
    const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
    const segDur = Math.max(0.5, seg.durationSec);
    let target = 0;

    if (slot === 0 && typeof seg.clipOffsetSec === 'number' && Number.isFinite(seg.clipOffsetSec)) {
        target = Math.max(0, seg.clipOffsetSec);
    } else if (dur > segDur + 0.3) {
        const rng = makeRng(hashSeed(`${baseSeed}:seek:${segIndex}:${slot}:${seg.clipIndex}`));
        target = rng() * (dur - segDur);
    }

    try {
        video.currentTime = target;
    } catch {
        // Ignore before seekable
    }
}

function syncVideosForSegment(seg, segIndex, baseSeed, shouldPlay) {
    if (!clipVideos.length || !seg) return { primary: null, secondary: null };

    const primaryIdx = seg.clipIndex % clipVideos.length;
    const secondaryIdx = seg.secondaryClip % clipVideos.length;
    const needed = new Set([primaryIdx]);
    if (seg.layout !== 'full') needed.add(secondaryIdx);

    for (let i = 0; i < clipVideos.length; i++) {
        const v = clipVideos[i];
        if (!needed.has(i) && v && !v.paused) v.pause();
    }

    const segKey = `${baseSeed}:${segIndex}:${primaryIdx}:${secondaryIdx}:${seg.startSec.toFixed(2)}`;
    const primary = clipVideos[primaryIdx];
    const secondary = clipVideos[secondaryIdx];

    if (segKey !== activeSegmentKey) {
        activeSegmentKey = segKey;
        seekVideoForSegment(primary, baseSeed, segIndex, seg, 0);
        if (needed.has(secondaryIdx) && secondary !== primary) {
            seekVideoForSegment(secondary, baseSeed, segIndex, seg, 1);
        }
    }

    if (primary) {
        const rate = Number(seg.playbackRate) || 1;
        if (primary.playbackRate !== rate) primary.playbackRate = rate;
        if (shouldPlay && primary.readyState >= 2 && primary.paused) primary.play().catch(() => { });
    }

    if (needed.has(secondaryIdx) && secondary) {
        const rate2 = Math.max(0.75, Math.min(1.5, (Number(seg.playbackRate) || 1) * 1.1));
        if (secondary.playbackRate !== rate2) secondary.playbackRate = rate2;
        if (shouldPlay && secondary.readyState >= 2 && secondary.paused) secondary.play().catch(() => { });
    }

    return { primary, secondary };
}

function drawCroppedVideo(ctx, video, x, y, w, h, zoom, panX, panY, filterStr) {
    if (!video || video.readyState < 2) return false;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.filter = filterStr;

    const vw = video.videoWidth || w;
    const vh = video.videoHeight || h;
    const scale = Math.max(w / vw, h / vh) * zoom;
    const dw = vw * scale;
    const dh = vh * scale;
    const dx = x + (w - dw) * panX;
    const dy = y + (h - dh) * panY;

    ctx.drawImage(video, dx, dy, dw, dh);
    ctx.restore();
    return true;
}

function stopAudio() {
    if (scoreTimerId !== null) {
        clearInterval(scoreTimerId);
        scoreTimerId = null;
    }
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
    pauseAllClips();
    activeSegmentKey = '';
    stopAudio();
}

function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
}

function triggerRiserWhoosh(gainLevel) {
    if (!audioCtx) return;
    const bufferSize = Math.floor(audioCtx.sampleRate * 0.45);
    const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = (Math.random() * 2 - 1) * (i / bufferSize);

    const src = audioCtx.createBufferSource();
    src.buffer = buffer;

    const filter = audioCtx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(220, audioCtx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(2400, audioCtx.currentTime + 0.42);
    filter.Q.value = 2.2;

    const gain = audioCtx.createGain();
    gain.gain.setValueAtTime(0.001, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.002, gainLevel * 0.14), audioCtx.currentTime + 0.35);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.45);

    src.connect(filter).connect(gain).connect(audioCtx.destination);
    src.start();
}

function startAudio(audioSpec, score) {
    stopAudio();
    if (!audioSpec) return;
    const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextCtor) return;

    audioCtx = new AudioContextCtor();
    const master = audioSpec.masterGain ?? 0.5;

    // Pad chord
    const padGain = audioCtx.createGain();
    padGain.gain.value = master * 0.05;
    padGain.connect(audioCtx.destination);
    for (const semi of [0, 3, 7]) {
        const osc = audioCtx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.value = midiToFreq((score?.rootMidi ?? 48) + semi);
        osc.connect(padGain);
        osc.start();
    }

    // Seeded arpeggio pulse
    const stepMs = Math.max(120, Math.round((60 / (score?.bpm ?? 116)) * 500));
    let step = 0;
    scoreTimerId = setInterval(() => {
        if (!audioCtx || audioCtx.state !== 'running' || !score) return;
        const deg = score.scale[score.pattern[step % score.pattern.length] % score.scale.length];
        const octave = (step % 4 === 0) ? 12 : 0;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = step % 2 === 0 ? 'sawtooth' : 'sine';
        osc.frequency.value = midiToFreq(score.rootMidi + deg + octave);

        const filter = audioCtx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(1400, audioCtx.currentTime);
        filter.frequency.exponentialRampToValueAtTime(260, audioCtx.currentTime + stepMs / 1000);

        gain.gain.setValueAtTime(master * 0.07, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + (stepMs / 1000) * 0.9);

        osc.connect(filter).connect(gain).connect(audioCtx.destination);
        osc.start();
        osc.stop(audioCtx.currentTime + stepMs / 1000);
        step += 1;
    }, stepMs);
}

function triggerAudioHits(elapsedSec, audioSpec, plan) {
    if (!audioCtx || !Array.isArray(audioSpec?.hitTimestampsSec)) return;
    audioSpec.hitTimestampsSec.forEach((ts, idx) => {
        if (elapsedSec >= ts - 0.42 && !firedHits.has(` riser-${idx}`)) {
            firedHits.add(` riser-${idx}`);
            triggerRiserWhoosh(audioSpec.masterGain ?? 0.5);
        }
        if (elapsedSec >= ts && !firedHits.has(`hit-${idx}`)) {
            firedHits.add(`hit-${idx}`);
            const osc = audioCtx.createOscillator();
            const gain = audioCtx.createGain();
            osc.type = 'sawtooth';
            const baseFreq = 95 + ((audioSpec.impactCueId ?? 1) + (plan?.score?.pattern[idx % 8] ?? 0)) * 18;
            osc.frequency.setValueAtTime(baseFreq, audioCtx.currentTime);
            osc.frequency.exponentialRampToValueAtTime(30, audioCtx.currentTime + 0.26);
            gain.gain.setValueAtTime((audioSpec.masterGain ?? 0.5) * 0.22, audioCtx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.3);
            osc.connect(gain).connect(audioCtx.destination);
            osc.start();
            osc.stop(audioCtx.currentTime + 0.32);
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

function drawScene(ctx, canvas, movie, elapsedSec, spec, plan, isPlaying) {
    const { width, height } = canvas;
    const segments = plan.segments;
    let segIndex = segments.findIndex(
        (s) => elapsedSec >= s.startSec && elapsedSec < s.startSec + s.durationSec
    );
    if (segIndex === -1) segIndex = segments.length - 1;
    const seg = segments[segIndex];

    const segProgress = Math.min(1, Math.max(0, (elapsedSec - seg.startSec) / Math.max(0.01, seg.durationSec)));
    const zoom = seg.zoomStart + (seg.zoomEnd - seg.zoomStart) * segProgress;
    const panX = seg.panStartX + (seg.panEndX - seg.panStartX) * segProgress;
    const panY = seg.panStartY + (seg.panEndY - seg.panStartY) * segProgress;
    const filterStr = FILTER_MAP[seg.filterPreset] || 'none';
    const palette = PALETTE_MAP[spec.freezeFrameStyle] || PALETTE_MAP['poster-noir'];

    const { primary, secondary } = syncVideosForSegment(seg, segIndex, spec.baseSeed, isPlaying);

    ctx.fillStyle = palette[0];
    ctx.fillRect(0, 0, width, height);

    let drewVideo = false;
    if (seg.layout === 'split-v') {
        const half = width / 2;
        drewVideo =
            drawCroppedVideo(ctx, primary, 0, 0, half, height, zoom, panX, panY, filterStr) ||
            drawCroppedVideo(ctx, secondary, half, 0, half, height, zoom * 1.08, 1 - panX, panY, filterStr);
        drawCroppedVideo(ctx, secondary || primary, half, 0, half, height, zoom * 1.08, 1 - panX, panY, filterStr);
    } else if (seg.layout === 'split-h') {
        const half = height / 2;
        drewVideo = drawCroppedVideo(ctx, primary, 0, 0, width, half, zoom, panX, panY, filterStr);
        drawCroppedVideo(ctx, secondary || primary, 0, half, width, half, zoom * 1.08, panX, 1 - panY, filterStr);
    } else if (seg.layout === 'triptych') {
        const colW = width / 3;
        drewVideo = drawCroppedVideo(ctx, primary, 0, 0, colW, height, zoom, panX, panY, filterStr);
        drawCroppedVideo(ctx, secondary || primary, colW, 0, colW, height, zoom * 1.12, 0.5, panY, filterStr);
        drawCroppedVideo(ctx, primary, colW * 2, 0, colW, height, zoom * 1.06, 1 - panX, panY, filterStr);
    } else if (seg.layout === 'pip-corner') {
        drewVideo = drawCroppedVideo(ctx, primary, 0, 0, width, height, zoom, panX, panY, 'blur(4px) brightness(0.65)');
        const pw = width * 0.36;
        const ph = height * 0.36;
        drawCroppedVideo(ctx, secondary || primary, width - pw - 28, height - ph - 52, pw, ph, 1.08, panX, panY, filterStr);
    } else {
        drewVideo = drawCroppedVideo(ctx, primary, 0, 0, width, height, zoom, panX, panY, filterStr);
    }

    if (!drewVideo) {
        drawFreezeFrame(ctx, canvas, movie, spec);
    }

    // Act slate interstitial for variety
    if (seg.isActSlate && segProgress < 0.55) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.84)';
        ctx.fillRect(0, 0, width, height);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = palette[2];
        ctx.font = `700 ${Math.round(height * 0.055)}px system-ui, sans-serif`;
        ctx.fillText(plan.actLine || movie.genre || '', width / 2, height * 0.5);
    }

    const barH = Math.round(height * 0.07);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
    ctx.fillRect(0, 0, width, barH);
    ctx.fillRect(0, height - barH, width, barH);

    // Varied title choreography
    const anim = spec.titleAnimation;
    const inSec = anim?.inSec ?? 0.3;
    const holdSec = anim?.holdSec ?? spec.durationSeconds * 0.55;
    const titleText = spec.freezeFrameCaption || movie.title || '';

    if (elapsedSec >= inSec && elapsedSec <= inSec + holdSec) {
        const t = Math.min(1, (elapsedSec - inSec) / 0.4);
        ctx.save();
        ctx.globalAlpha = t;
        ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
        ctx.shadowBlur = 12;
        ctx.fillStyle = '#ffffff';

        if (plan.titleMode === 'lower-third') {
            ctx.textAlign = 'left';
            ctx.font = `800 ${Math.round(height * 0.065)}px system-ui, sans-serif`;
            ctx.fillText(titleText, 36, height - barH - 42);
            if (anim?.billingLine) {
                ctx.fillStyle = palette[2];
                ctx.font = `600 ${Math.round(height * 0.032)}px system-ui, sans-serif`;
                ctx.fillText(anim.billingLine, 36, height - barH - 14);
            }
        } else if (plan.titleMode === 'top-left-slate') {
            ctx.textAlign = 'left';
            ctx.fillStyle = palette[2];
            ctx.font = `700 ${Math.round(height * 0.034)}px system-ui, sans-serif`;
            ctx.fillText(anim?.billingLine || movie.genre || '', 36, barH + 34);
            ctx.fillStyle = '#ffffff';
            ctx.font = `800 ${Math.round(height * 0.07)}px system-ui, sans-serif`;
            ctx.fillText(titleText, 36, barH + 76);
        } else if (plan.titleMode === 'split-wipe') {
            const slide = (1 - t) * 140;
            ctx.textAlign = 'center';
            ctx.font = `800 ${Math.round(height * 0.095)}px system-ui, sans-serif`;
            ctx.fillText(titleText, width / 2 - slide, height * 0.45);
            if (anim?.castLine) {
                ctx.font = `500 ${Math.round(height * 0.032)}px system-ui, sans-serif`;
                ctx.fillText(anim.castLine, width / 2 + slide, height * 0.66);
            }
        } else {
            const offsetY = (1 - t) * -55;
            ctx.textAlign = 'center';
            ctx.font = `800 ${Math.round(height * 0.1)}px system-ui, sans-serif`;
            ctx.fillText(titleText, width / 2, height * 0.44 + offsetY);
            if (anim?.billingLine) {
                ctx.font = `600 ${Math.round(height * 0.04)}px system-ui, sans-serif`;
                ctx.fillText(anim.billingLine, width / 2, height * 0.64);
            }
        }
        ctx.restore();
    }

    if (segProgress > 0.85) {
        const alpha = (segProgress - 0.85) * 4;
        ctx.fillStyle = seg.transitionOut === 'flash-white'
            ? `rgba(255, 255, 255, ${alpha})`
            : `rgba(0, 0, 0, ${alpha * 0.85})`;
        ctx.fillRect(0, 0, width, height);
    }

    const overallProgress = Math.min(1, elapsedSec / Math.max(0.1, spec.durationSeconds));
    const barW = Math.min(520, width * 0.65);
    const barX = (width - barW) / 2;
    const barY = height - 22;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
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
    const resolvedSpec = { ...spec, baseSeed, durationSeconds };
    const plan = buildEditorialPlan(movie, resolvedSpec, baseSeed, durationSeconds);

    const setToggleLabel = (label) => {
        if (toggleBtn) toggleBtn.textContent = label;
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
        triggerAudioHits(elapsedSec, resolvedSpec.audio, plan);
        drawScene(ctx, canvas, movie, elapsedSec, resolvedSpec, plan, isPlaying);
        updateTimeLabel(elapsedMs);

        if (elapsedMs < durationMs) {
            animFrameId = requestAnimationFrame(tick);
        } else {
            animFrameId = null;
            isPlaying = false;
            pausedAt = null;
            pauseAllClips();
            stopAudio();
            setToggleLabel('Replay');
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
                pauseAllClips();
                stopAudio();
                setToggleLabel('Resume');
            } else {
                isPlaying = true;
                const offset = pausedAt !== null && pausedAt < durationMs ? pausedAt : 0;
                startTime = performance.now() - offset;
                if (offset === 0) {
                    activeSegmentKey = '';
                    firedHits.clear();
                }
                startAudio(resolvedSpec.audio, plan.score);
                setToggleLabel('Pause');
                animFrameId = requestAnimationFrame(tick);
            }
        };
    }

    setToggleLabel('Pause');
    startAudio(resolvedSpec.audio, plan.score);
    updateTimeLabel(0);
    animFrameId = requestAnimationFrame(tick);
    modalInstance?.show();
}

document.addEventListener('movie:play-trailer', (e) => {
    if (e.detail) playTrailer(e.detail);
});