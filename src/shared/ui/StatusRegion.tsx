import { useId } from "react";
import type { ReactElement } from "react";
import type { ProgressState, StatusMessage } from "../lib/snapshot-store.ts";
import { Button } from "./Button.tsx";
import styles from "./StatusRegion.module.css";

export interface StatusRegionProps {
    message: StatusMessage | null;
    progress?: ProgressState | null;
    action?: {
        label: string;
        onClick: () => void;
        disabled?: boolean;
    };
}

export function StatusRegion({
    message,
    progress = null,
    action,
}: StatusRegionProps): ReactElement {
    const progressLabelId = `status-progress-${useId().replace(/:/g, "")}`;
    const actionableError = message?.kind === "error" && action
        ? { message, action }
        : null;
    return (
        <section className={styles.region} aria-label="Status">
            <div
                className={styles.polite}
                role="status"
                aria-live="polite"
                aria-atomic="true"
                data-kind={message?.kind ?? ""}
            >
                {actionableError ? "" : message?.text ?? ""}
            </div>
            {progress && (
                <div className={styles.progressGroup}>
                    <div className={styles.progressLabel} id={progressLabelId}>
                        {progress.label}
                    </div>
                    <progress
                        className={styles.progress}
                        max={progress.total > 0 ? progress.total : undefined}
                        value={progress.total > 0 ? Math.min(progress.done, progress.total) : undefined}
                        aria-labelledby={progressLabelId}
                    />
                </div>
            )}
            {actionableError ? (
                <div className={styles.alert} role="alert">
                    <span>{actionableError.message.text}</span>
                    <Button
                        variant="danger"
                        onClick={actionableError.action.onClick}
                        disabled={actionableError.action.disabled}
                    >
                        {actionableError.action.label}
                    </Button>
                </div>
            ) : action ? (
                <div className={styles.action}>
                    <Button onClick={action.onClick} disabled={action.disabled}>
                        {action.label}
                    </Button>
                </div>
            ) : null}
        </section>
    );
}
