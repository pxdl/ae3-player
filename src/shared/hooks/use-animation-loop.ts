import { useEffect, useRef } from "react";

export function useAnimationLoop(active: boolean, draw: (now: number) => void): void {
    const drawRef = useRef(draw);
    const activeRef = useRef(active);
    const frameRef = useRef<number | null>(null);
    const pageHiddenRef = useRef(false);
    const scheduleRef = useRef<(() => void) | null>(null);

    useEffect(() => {
        drawRef.current = draw;
    }, [draw]);

    useEffect(() => {
        const cancel = (): void => {
            if (frameRef.current !== null) {
                cancelAnimationFrame(frameRef.current);
                frameRef.current = null;
            }
        };
        const schedule = (): void => {
            if (!activeRef.current || pageHiddenRef.current || document.visibilityState === "hidden") return;
            if (frameRef.current !== null) return;
            frameRef.current = requestAnimationFrame(now => {
                frameRef.current = null;
                if (!activeRef.current || pageHiddenRef.current || document.visibilityState === "hidden") return;
                try {
                    drawRef.current(now);
                } finally {
                    schedule();
                }
            });
        };
        scheduleRef.current = schedule;
        const onVisibilityChange = (): void => {
            if (document.visibilityState === "hidden") cancel();
            else schedule();
        };
        const onPageHide = (): void => {
            pageHiddenRef.current = true;
            cancel();
        };
        const onPageShow = (): void => {
            pageHiddenRef.current = false;
            schedule();
        };

        document.addEventListener("visibilitychange", onVisibilityChange);
        window.addEventListener("pagehide", onPageHide);
        window.addEventListener("pageshow", onPageShow);
        schedule();

        return () => {
            cancel();
            scheduleRef.current = null;
            document.removeEventListener("visibilitychange", onVisibilityChange);
            window.removeEventListener("pagehide", onPageHide);
            window.removeEventListener("pageshow", onPageShow);
        };
    }, []);

    useEffect(() => {
        activeRef.current = active;
        if (!active) {
            if (frameRef.current !== null) {
                cancelAnimationFrame(frameRef.current);
                frameRef.current = null;
            }
            return;
        }
        scheduleRef.current?.();
    }, [active]);
}
