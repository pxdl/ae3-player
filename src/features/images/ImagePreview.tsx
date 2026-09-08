import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, ReactElement } from "react";
import { friendlyError } from "../../core/disc/disc.ts";
import type { DiscSession } from "../../core/disc/disc.ts";
import type { ImageEntry } from "../../core/images/images.ts";
import { EmptyState } from "../../shared/ui/EmptyState.tsx";
import type { ImageResourceManager } from "./image-resources.ts";
import { useImages } from "./use-images.ts";
import styles from "./ImagePreview.module.css";

interface PreviewState {
    readonly ready: boolean;
    readonly error: string | null;
}

interface SelectedImagePreviewProps {
    readonly active: boolean;
    readonly attachIso: (file: File) => Promise<void>;
    readonly hasIso: boolean;
    readonly resources: ImageResourceManager;
    readonly selected: ImageEntry;
    readonly session: DiscSession;
}

function SelectedImagePreview({
    active,
    attachIso,
    hasIso,
    resources,
    selected,
    session,
}: SelectedImagePreviewProps): ReactElement {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const generationRef = useRef(0);
    const [preview, setPreview] = useState<PreviewState | null>(null);

    useEffect(() => {
        const canvas = canvasRef.current;
        const generation = generationRef.current + 1;
        generationRef.current = generation;
        if (!canvas) return;
        canvas.width = 1;
        canvas.height = 1;
        if (!active) {
            resources.invalidatePreview();
            return;
        }
        const cancel = resources.requestPreview(
            canvas,
            selected,
            session,
            () => active,
            () => {
                if (generationRef.current !== generation) return;
                setPreview({ ready: true, error: null });
            },
            reason => {
                if (generationRef.current !== generation) return;
                setPreview({ ready: false, error: friendlyError(reason) });
            },
        );
        return () => {
            cancel();
            generationRef.current++;
        };
    }, [active, resources, selected, session]);

    const handleReconnect = (event: ChangeEvent<HTMLInputElement>): void => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = "";
        if (file) void attachIso(file);
    };

    return (
        <figure className={styles.preview} aria-labelledby="image-preview-title">
            <figcaption id="image-preview-title">
                <strong>{selected.texture.fileName}</strong>
                <span>{selected.texture.sourcePath}</span>
            </figcaption>
            <div className={styles.canvasFrame} aria-label="Image preview">
                <canvas
                    ref={canvasRef}
                    className={styles.canvas}
                    aria-label={`Preview of ${selected.texture.fileName}`}
                />
            </div>
            {preview?.ready && (
                <p className={styles.readout}>
                    {selected.width}×{selected.height} · picture {selected.pictureIndex + 1}
                </p>
            )}
            {preview?.error && (
                <div className={styles.errorBox}>
                    <p className={styles.error} role="alert">{preview.error}</p>
                    {!hasIso && (
                        <label className={styles.reconnect}>
                            <span>Reconnect ISO</span>
                            <input
                                type="file"
                                accept=".iso,application/x-iso9660-image"
                                onChange={handleReconnect}
                            />
                        </label>
                    )}
                </div>
            )}
        </figure>
    );
}

export function ImagePreview(): ReactElement {
    const { active, attachIso, hasIso, resources, selected, session } = useImages();
    if (!selected) {
        return <EmptyState title="Select an image" text="Choose a TIM2 texture or sprite sheet to preview it." />;
    }
    return (
        <SelectedImagePreview
            key={`${active ? "active" : "inactive"}:${selected.id}`}
            active={active}
            attachIso={attachIso}
            hasIso={hasIso}
            resources={resources}
            selected={selected}
            session={session}
        />
    );
}
