import type { ReactElement } from "react";
import { useStore } from "../../shared/hooks/use-store.ts";
import { StatusRegion } from "../../shared/ui/StatusRegion.tsx";
import { useStreams } from "./use-streams.ts";
import styles from "./StreamsStatus.module.css";

export function StreamsStatus(): ReactElement {
    const streams = useStreams();
    const operation = useStore(streams.operation);
    const failed = operation.failedOperation;
    const retryable = failed === "load"
        || failed === "wav"
        || failed === "raw"
        || ((failed === "catalog" || failed === "extract") && streams.hasIso);
    return (
        <div className={styles.status}>
            <StatusRegion
                message={operation.status}
                progress={operation.progress}
                action={retryable
                    ? { label: "Retry", onClick: streams.retryFailed, disabled: operation.busy }
                    : undefined}
            />
        </div>
    );
}
