export type ImageViewMode = "grid" | "list" | "tree";

export interface ImageWindowMeasurement {
    readonly columns: number;
    readonly stride: number;
    readonly gap: number;
}

export interface ImageWindowInput extends ImageWindowMeasurement {
    readonly itemCount: number;
    readonly scrollTop: number;
    readonly viewportHeight: number;
    readonly overscanRows?: number;
}

export interface ImageWindowResult {
    readonly start: number;
    readonly end: number;
    readonly firstRow: number;
    readonly lastRow: number;
    readonly totalRows: number;
    readonly columns: number;
    readonly stride: number;
    readonly gap: number;
    readonly topSpacer: number;
    readonly bottomSpacer: number;
}

const DEFAULT_OVERSCAN_ROWS = 4;

/**
 * Calculate the bounded list window used by the image browser.
 *
 * The returned indexes are item indexes, while the spacers are row heights.
 * Keeping this calculation independent from the DOM makes keyboard reveal and
 * resize updates use the same boundaries as normal scrolling.
 */
export function calculateImageWindow({
    itemCount,
    scrollTop,
    viewportHeight,
    columns,
    stride,
    gap,
    overscanRows = DEFAULT_OVERSCAN_ROWS,
}: ImageWindowInput): ImageWindowResult {
    const count = Math.max(0, Math.floor(itemCount));
    const safeColumns = Math.max(1, Math.floor(columns) || 1);
    const safeStride = Number.isFinite(stride) && stride > 0 ? stride : 1;
    const safeGap = Number.isFinite(gap) && gap >= 0 ? gap : 0;
    const safeScrollTop = Number.isFinite(scrollTop) ? Math.max(0, scrollTop) : 0;
    const safeViewport = Number.isFinite(viewportHeight)
        ? Math.max(0, viewportHeight)
        : 0;
    const safeOverscan = Math.max(0, Math.floor(overscanRows));
    const totalRows = Math.ceil(count / safeColumns);
    if (totalRows === 0) {
        return {
            start: 0,
            end: 0,
            firstRow: 0,
            lastRow: 0,
            totalRows: 0,
            columns: safeColumns,
            stride: safeStride,
            gap: safeGap,
            topSpacer: 0,
            bottomSpacer: 0,
        };
    }
    const visibleRow = Math.floor(safeScrollTop / safeStride);
    const firstRow = Math.max(0, Math.min(totalRows - 1, visibleRow) - safeOverscan);
    const lastRow = Math.min(
        totalRows,
        Math.max(firstRow + 1, Math.ceil((safeScrollTop + safeViewport) / safeStride)
            + safeOverscan),
    );
    const start = Math.min(count, firstRow * safeColumns);
    const end = Math.min(count, lastRow * safeColumns);

    return {
        start,
        end,
        firstRow,
        lastRow,
        totalRows,
        columns: safeColumns,
        stride: safeStride,
        gap: safeGap,
        topSpacer: firstRow > 0 ? Math.max(0, firstRow * safeStride - safeGap) : 0,
        bottomSpacer: lastRow < totalRows
            ? Math.max(0, (totalRows - lastRow) * safeStride - safeGap)
            : 0,
    };
}

export function imageWindowIndexForId<T extends { readonly id: string }>(
    rows: readonly T[],
    id: string | null,
): number {
    if (id === null) return -1;
    return rows.findIndex(row => row.id === id);
}

export function imageWindowPosition(index: number, window: ImageWindowResult): {
    readonly top: number;
    readonly bottom: number;
} {
    const row = Math.max(0, Math.floor(index / window.columns));
    const top = row * window.stride;
    return { top, bottom: top + Math.max(0, window.stride - window.gap) };
}
