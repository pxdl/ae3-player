export const DEFAULT_SIDE_WIDTH = 252;
export const MIN_SIDE_WIDTH = 220;
export const MAX_SIDE_WIDTH = 720;
export const SIDE_WIDTH_KEY = "ae3.sideWidth";

export function maxWidth(): number {
    return Math.max(MIN_SIDE_WIDTH, Math.min(MAX_SIDE_WIDTH, window.innerWidth - 480));
}

export function readSidebarWidth(): number {
    let saved = Number.NaN;
    try { saved = Number.parseFloat(localStorage.getItem(SIDE_WIDTH_KEY) ?? ""); }
    catch { /* The in-memory width still works without browser storage. */ }
    return Math.round(Math.max(MIN_SIDE_WIDTH,
        Math.min(maxWidth(), Number.isFinite(saved) ? saved : DEFAULT_SIDE_WIDTH)));
}
