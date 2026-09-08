import type { ChangeEvent, ReactElement } from "react";
import type { ProgressState, StatusMessage } from "../lib/snapshot-store.ts";
import { Button } from "./Button.tsx";
import { StatusRegion } from "./StatusRegion.tsx";
import styles from "./SourceSetup.module.css";

export interface SourceSetupProps {
    title: string;
    text: string;
    needsSource: boolean;
    busy?: boolean;
    message?: StatusMessage | null;
    progress?: ProgressState | null;
    onFile: (file: File) => void;
    action?: {
        label: string;
        onClick: () => void;
        disabled?: boolean;
    };
}

export function SourceSetup({
    title,
    text,
    needsSource,
    busy = false,
    message = null,
    progress = null,
    onFile,
    action,
}: SourceSetupProps): ReactElement {
    const titleId = `source-setup-${title.replace(/[^a-z0-9]+/gi, "-")}`;
    const handleFile = (event: ChangeEvent<HTMLInputElement>): void => {
        const file = event.currentTarget.files?.[0];
        if (file) onFile(file);
        event.currentTarget.value = "";
    };
    return (
        <section className={styles.setup} aria-labelledby={titleId} aria-busy={busy || undefined}>
            <h2 id={titleId}>{title}</h2>
            <p>{text}</p>
            <StatusRegion message={message} progress={progress} />
            <div className={styles.actions}>
                {needsSource && (
                    <label className={styles.fileLabel}>
                        <span>Reconnect ISO</span>
                        <input
                            type="file"
                            accept=".iso,application/x-iso9660-image"
                            disabled={busy}
                            onChange={handleFile}
                        />
                    </label>
                )}
                {action && (
                    <Button onClick={action.onClick} disabled={busy || action.disabled}>
                        {action.label}
                    </Button>
                )}
            </div>
        </section>
    );
}
