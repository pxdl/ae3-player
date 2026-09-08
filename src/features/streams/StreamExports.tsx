import type { ReactElement } from "react";
import { Button } from "../../shared/ui/Button.tsx";
import { Icon } from "../../shared/ui/Icons.tsx";
import { useStore } from "../../shared/hooks/use-store.ts";
import { useStreams } from "./use-streams.ts";
import styles from "./StreamExports.module.css";

export function StreamExports(): ReactElement {
    const streams = useStreams();
    const operation = useStore(streams.operation);
    const decoded = streams.getDecoded();
    const disabled = !decoded || operation.loading || operation.extracting || operation.busy;
    return (
        <section className={styles.exports} aria-labelledby="streams-export-heading">
            <div className={styles.heading}>
                <h2 id="streams-export-heading">Exports</h2>
                <span className={styles.status} aria-live="polite">
                    {operation.busy ? "Exporting…" : ""}
                </span>
            </div>
            <div className={styles.actions}>
                <Button onClick={streams.exportWav} disabled={disabled}>
                    <Icon name="download" size={15} /> Export WAV
                </Button>
                <Button onClick={streams.exportRaw} disabled={disabled}>
                    <Icon name="download" size={15} /> Export raw .X
                </Button>
            </div>
            <p className={styles.note}>
                WAV follows the Trim pad setting. Raw .X exports the original source bytes exactly.
            </p>
        </section>
    );
}
