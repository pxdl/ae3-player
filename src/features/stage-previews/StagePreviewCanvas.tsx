import { useEffect, useId, useRef } from "react";
import type { ReactElement } from "react";
import { Button } from "../../shared/ui/Button.tsx";
import { useStagePreviews } from "./use-stage-previews.ts";
import styles from "./StagePreviewCanvas.module.css";

export function StagePreviewCanvas(): ReactElement {
    const titleLayerId = `stage-preview-title-${useId().replace(/:/g, "")}`;
    const {
        active,
        selected,
        frame,
        titleVisible,
        titleAvailable,
        frameAvailable,
        imageRevision,
        exporting,
        resources,
        toggleTitle,
    } = useStagePreviews();
    const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const titleCanvasRef = useRef<HTMLCanvasElement | null>(null);

    useEffect(() => {
        const canvas = previewCanvasRef.current;
        if (!canvas) return;
        return resources.registerCanvas("preview", canvas);
    }, [resources]);

    useEffect(() => {
        const canvas = titleCanvasRef.current;
        if (!canvas) return;
        return resources.registerCanvas("title", canvas);
    }, [resources]);

    useEffect(() => {
        resources.draw();
    }, [imageRevision, resources]);

    return (
        <div className={styles.display} aria-busy={Boolean(active && selected && !frameAvailable)}>
            <div className={styles.picture} aria-label="Stage preview image">
                <div className={styles.composite} hidden={!frameAvailable && !titleAvailable}>
                    <canvas
                        ref={previewCanvasRef}
                        className={styles.preview}
                        hidden={!frameAvailable}
                        aria-label={selected ? `${selected.key} frame ${frame}` : "Stage preview"}
                    />
                    <div
                        id={titleLayerId}
                        className={`${styles.titleLayer} ${titleVisible ? "" : styles.titleHidden}`}
                        hidden={!titleAvailable}
                        aria-hidden={!titleAvailable || !titleVisible}
                    >
                        <canvas
                            ref={titleCanvasRef}
                            className={styles.title}
                            aria-label="Stage title art"
                        />
                    </div>
                </div>
                <Button
                    className={styles.titleToggle}
                    aria-controls={titleLayerId}
                    aria-pressed={titleVisible}
                    aria-label={titleVisible ? "Hide title art" : "Show title art"}
                    disabled={!titleAvailable || exporting}
                    onClick={toggleTitle}
                >
                    {titleVisible ? "Hide title art" : "Show title art"}
                </Button>
            </div>
        </div>
    );
}
