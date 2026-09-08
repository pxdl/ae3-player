import { useCallback, useEffect, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent, ReactElement } from "react";
import styles from "./SidebarResizer.module.css";
import { DEFAULT_SIDE_WIDTH, MIN_SIDE_WIDTH, MAX_SIDE_WIDTH, SIDE_WIDTH_KEY, maxWidth } from "./sidebar-width.ts";


export interface SidebarResizerProps {
    sidebarId: string;
    width: number;
    onWidthChange: (width: number) => void;
}


export function SidebarResizer({ sidebarId, width, onWidthChange }: SidebarResizerProps): ReactElement {
    const [widthLimit, setWidthLimit] = useState(maxWidth);
    const widthRef = useRef(width);
    const onWidthChangeRef = useRef(onWidthChange);
    const pointerIdRef = useRef<number | null>(null);
    const grabOffsetRef = useRef(0);
    const [resizing, setResizing] = useState(false);

    useEffect(() => {
        onWidthChangeRef.current = onWidthChange;
        widthRef.current = width;
    }, [onWidthChange, width]);

    const applyWidth = useCallback((requested: number, persist: boolean): void => {
        const next = Math.round(Math.max(MIN_SIDE_WIDTH, Math.min(maxWidth(), requested)));
        widthRef.current = next;
        onWidthChangeRef.current(next);
        if (persist) {
            try {
                localStorage.setItem(SIDE_WIDTH_KEY, String(next));
            } catch {
                /* Resizing remains usable when storage is unavailable. */
            }
        }
    }, []);

    useEffect(() => {
        const handleResize = (): void => {
            setWidthLimit(maxWidth());
            if (window.innerWidth > 600) applyWidth(widthRef.current, false);
        };
        window.addEventListener("resize", handleResize);
        return () => window.removeEventListener("resize", handleResize);
    }, [applyWidth]);

    const onPointerDown = (event: PointerEvent<HTMLDivElement>): void => {
        if (event.button !== 0) return;
        pointerIdRef.current = event.pointerId;
        grabOffsetRef.current = event.clientX - event.currentTarget.getBoundingClientRect().left;
        event.currentTarget.setPointerCapture(event.pointerId);
        setResizing(true);
        event.preventDefault();
    };

    const onPointerMove = (event: PointerEvent<HTMLDivElement>): void => {
        if (event.pointerId !== pointerIdRef.current) return;
        const sidebar = document.getElementById(sidebarId);
        const appLeft = sidebar?.parentElement?.getBoundingClientRect().left ?? 0;
        applyWidth(event.clientX - appLeft - grabOffsetRef.current, false);
    };

    const finishPointer = (event: PointerEvent<HTMLDivElement>): void => {
        if (event.pointerId !== pointerIdRef.current) return;
        pointerIdRef.current = null;
        setResizing(false);
        applyWidth(widthRef.current, true);
    };

    const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
        if (event.defaultPrevented || event.nativeEvent.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
        let next = widthRef.current;
        if (event.key === "ArrowLeft") next -= event.shiftKey ? 64 : 24;
        else if (event.key === "ArrowRight") next += event.shiftKey ? 64 : 24;
        else if (event.key === "Home") next = MIN_SIDE_WIDTH;
        else if (event.key === "End") next = MAX_SIDE_WIDTH;
        else return;
        event.preventDefault();
        applyWidth(next, true);
    };

    return (
        <div
            className={styles.resizer}
            data-resizing={resizing ? "true" : "false"}
            role="separator"
            aria-label="Resize asset browser"
            aria-orientation="vertical"
            aria-controls={sidebarId}
            aria-valuemin={MIN_SIDE_WIDTH}
            aria-valuemax={widthLimit}
            aria-valuenow={width}
            tabIndex={0}
            title="Drag to resize the asset browser; double-click to reset"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={finishPointer}
            onPointerCancel={finishPointer}
            onDoubleClick={() => applyWidth(DEFAULT_SIDE_WIDTH, true)}
            onKeyDown={onKeyDown}
        />
    );
}
