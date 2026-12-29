export const state = {
    locale: 'en-US',
    seed: '281474976710655',
    likes: 2.3,
    reviews: 2.3,
    viewMode: 'table',
    page: 1,
    pageSize: 20
};

export function clampStep(value, min = 0, max = 10, step = 0.1) {
    const num = Number(value);
    if (!Number.isFinite(num)) return min;
    const safeStep = Number.isFinite(step) && step > 0 ? step : 0.1;
    const clamped = Math.min(max, Math.max(min, num));
    const rounded = Math.round(clamped / safeStep) * safeStep;
    const decimals = (String(safeStep).split('.')[1] || '').length;
    return Number(rounded.toFixed(decimals));
}

export function diffParams(prev, next) {
    const structureChanged = prev.locale !== next.locale || prev.seed !== next.seed;
    const metricsChanged = prev.likes !== next.likes || prev.reviews !== next.reviews;
    const viewChanged = prev.viewMode !== next.viewMode;
    return { structureChanged, metricsChanged, viewChanged };
}