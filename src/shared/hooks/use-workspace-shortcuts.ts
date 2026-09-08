import { useEffect, useEffectEvent } from "react";

/** Native controls and open overlays own their keys before workspace actions. */
export function useWorkspaceShortcuts(active: boolean, handler: (event: KeyboardEvent) => void): void {
    const handle = useEffectEvent(handler);
    useEffect(() => {
        if (!active) return;
        const keydown = (event: KeyboardEvent): void => {
            if (event.defaultPrevented || event.isComposing || event.metaKey || event.ctrlKey || event.altKey) return;
            if (document.querySelector("dialog[open]")) return;
            if (typeof CSS !== "undefined" && CSS.supports("selector(:popover-open)")
                    && document.querySelector(":popover-open")) return;
            const target = event.target;
            if (target instanceof Element) {
                if (target.closest("input, textarea, select, [contenteditable]:not([contenteditable=false])")) return;
                if ((event.key === "Enter" || event.key === " ")
                        && target.closest("button, summary, a[href]")) return;
            }
            handle(event);
        };
        window.addEventListener("keydown", keydown);
        return () => window.removeEventListener("keydown", keydown);
    }, [active]);
}
