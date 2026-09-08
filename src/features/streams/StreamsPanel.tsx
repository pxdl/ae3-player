import type { ReactElement } from "react";
import { SourceSetup } from "../../shared/ui/SourceSetup.tsx";
import { useStore } from "../../shared/hooks/use-store.ts";
import { StreamControls } from "./StreamControls.tsx";
import { StreamExports } from "./StreamExports.tsx";
import { StreamVisualizers } from "./StreamVisualizers.tsx";
import { useStreams } from "./use-streams.ts";
import styles from "./StreamsPanel.module.css";

export function StreamsPanel(): ReactElement {
    const streams = useStreams();
    const operation = useStore(streams.operation);
    if (!streams.catalog) {
        const retryable = streams.hasIso
            && (operation.failedOperation === "catalog"
                || operation.failedOperation === "extract");
        return (
            <section className={styles.panel} aria-label="Streams">
                <SourceSetup
                    title="Stream sources"
                    text={streams.hasIso
                        ? "This disc is ready to scan for streamed audio sources."
                        : "Reconnect the same ISO to load streamed audio sources. The ISO file will not be changed."}
                    needsSource={!streams.hasIso}
                    busy={operation.extracting || operation.loading}
                    onFile={streams.attachIso}
                    action={retryable
                        ? { label: "Retry", onClick: streams.retryExtraction }
                        : undefined}
                />
            </section>
        );
    }
    return (
        <section className={styles.panel} aria-label="Streams">
            <StreamControls />
            <StreamVisualizers />
            <StreamExports />
        </section>
    );
}
