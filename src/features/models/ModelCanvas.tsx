import { useEffect, useRef, useState, type ReactElement } from "react";
import type { ModelViewport } from "../../core/models/model-viewport.ts";
import { useModels } from "./use-models.ts";
import styles from "./Models.module.css";

export function ModelCanvas(): ReactElement {
    const { registerViewport, viewportChanged } = useModels();
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const viewportRef = useRef<HTMLDivElement | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        const canvas = canvasRef.current;
        const container = viewportRef.current;
        if (!canvas || !container) return;
        let cancelled = false;
        let unregister: (() => void) | null = null;
        let instance: ModelViewport | null = null;
        // Keep Three.js and its controls in the first-activation canvas chunk.
        void import("../../core/models/model-viewport.ts").then(({ ModelViewport }) => {
            if (cancelled) return;
            instance = new ModelViewport(canvas, container, viewportChanged);
            unregister = registerViewport(instance);
        }).catch(reason => {
            if (!cancelled) setError(reason instanceof Error ? reason.message : String(reason));
        });
        return () => {
            cancelled = true;
            unregister?.();
            unregister = null;
            instance = null;
        };
    }, [registerViewport, viewportChanged]);

    return (
        <div className={styles.viewport} ref={viewportRef} aria-label="3D model preview">
            <canvas
                ref={canvasRef}
                className={styles.canvas}
                aria-label="3D model canvas"
            />
            {error && <p className={styles.empty} role="alert">Unable to start the 3D preview: {error}</p>}
        </div>
    );
}
