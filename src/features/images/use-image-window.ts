import { useCallback, useLayoutEffect, useMemo, useState } from "react";
import type { RefObject } from "react";
import {
    calculateImageWindow,
    imageWindowPosition,
    type ImageViewMode,
    type ImageWindowMeasurement,
    type ImageWindowResult,
} from "./image-window.ts";

export interface UseImageWindowOptions {
    readonly active: boolean;
    readonly itemCount: number;
    readonly mode: ImageViewMode;
    readonly listRef: RefObject<HTMLUListElement | null>;
}

export interface UseImageWindowResult {
    readonly window: ImageWindowResult;
    readonly measurement: ImageWindowMeasurement;
    readonly onScroll: () => void;
    readonly measure: () => void;
    readonly reveal: (index: number) => void;
}

const DEFAULT_GRID_COLUMNS = 3;
const DEFAULT_GRID_STRIDE = 152;
const DEFAULT_LIST_STRIDE = 44;
const DEFAULT_GAP = 8;

function countGridColumns(list: HTMLElement, fallback: number): number {
    const style = getComputedStyle(list);
    const columns = style.gridTemplateColumns.trim();
    if (columns && !columns.startsWith("repeat(")) {
        const count = columns.split(/\s+/u).filter(Boolean).length;
        if (count > 0) return count;
    }
    const width = list.clientWidth;
    return width > 0 ? Math.max(1, Math.floor(width / 150)) : fallback;
}

function measureList(list: HTMLUListElement, mode: ImageViewMode,
                    previous: ImageWindowMeasurement): ImageWindowMeasurement {
    const row = list.querySelector<HTMLElement>("[data-image-row]");
    const rect = row?.getBoundingClientRect();
    const rowHeight = rect && rect.height > 0
        ? rect.height
        : mode === "grid" ? DEFAULT_GRID_STRIDE : DEFAULT_LIST_STRIDE;
    const style = getComputedStyle(list);
    const rowGap = mode === "grid"
        ? Number.parseFloat(style.rowGap || style.gap || "") || DEFAULT_GAP
        : Number.parseFloat(style.rowGap || "") || 0;
    const columns = mode === "grid"
        ? countGridColumns(list, previous.columns || DEFAULT_GRID_COLUMNS)
        : 1;
    return { columns, stride: rowHeight + rowGap, gap: rowGap };
}

export function useImageWindow({
    active,
    itemCount,
    mode,
    listRef,
}: UseImageWindowOptions): UseImageWindowResult {
    const [scrollTop, setScrollTop] = useState(0);
    const [measurement, setMeasurement] = useState<ImageWindowMeasurement>(() => ({
        columns: mode === "grid" ? DEFAULT_GRID_COLUMNS : 1,
        stride: mode === "grid" ? DEFAULT_GRID_STRIDE : DEFAULT_LIST_STRIDE,
        gap: mode === "grid" ? DEFAULT_GAP : 0,
    }));
    const [viewportHeight, setViewportHeight] = useState(420);

    const measure = useCallback((): void => {
        const list = listRef.current;
        if (!list || mode === "tree") return;
        setMeasurement(previous => {
            const next = measureList(list, mode, previous);
            return previous.columns === next.columns
                && previous.stride === next.stride && previous.gap === next.gap
                ? previous : next;
        });
        const nextViewportHeight = list.clientHeight || 420;
        setViewportHeight(previous => previous === nextViewportHeight
            ? previous : nextViewportHeight);
    }, [listRef, mode]);

    useLayoutEffect(() => {
        if (!active || mode === "tree") return;
        measure();
        const list = listRef.current;
        if (!list) return;
        if (typeof ResizeObserver !== "undefined") {
            const observer = new ResizeObserver(measure);
            observer.observe(list);
            return () => observer.disconnect();
        }
        window.addEventListener("resize", measure);
        return () => window.removeEventListener("resize", measure);
    }, [active, listRef, measure, mode, itemCount]);

    const onScroll = useCallback((): void => {
        const next = listRef.current?.scrollTop ?? 0;
        setScrollTop(previous => previous === next ? previous : next);
    }, [listRef]);

    const imageWindow = useMemo(() => calculateImageWindow({
        ...measurement,
        itemCount,
        scrollTop,
        viewportHeight,
    }), [itemCount, measurement, scrollTop, viewportHeight]);

    const reveal = useCallback((index: number): void => {
        const list = listRef.current;
        if (!list || mode === "tree") return;
        const target = imageWindowPosition(index, imageWindow);
        const viewport = list.clientHeight || 420;
        let nextScroll = list.scrollTop;
        if (target.top < nextScroll) nextScroll = target.top;
        else if (target.bottom > nextScroll + viewport)
            nextScroll = target.bottom - viewport;
        if (nextScroll !== list.scrollTop) list.scrollTop = Math.max(0, nextScroll);
        setScrollTop(Math.max(0, nextScroll));
    }, [imageWindow, listRef, mode]);

    return { window: imageWindow, measurement, onScroll, measure, reveal };
}
