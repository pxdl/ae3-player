import type { ReactElement } from "react";
import { StatusRegion } from "../../shared/ui/StatusRegion.tsx";
import styles from "./ReportStatus.module.css";
import { useReport } from "./use-report.ts";

export function ReportStatus(): ReactElement {
    const { state, message, failure, retry } = useReport();
    const { copyFeedback } = state;
    const action = failure === "cache" || failure === "scan"
        ? { label: "Retry", onClick: retry }
        : undefined;
    const statusMessage = copyFeedback?.kind === "info"
        ? { kind: "info" as const, text: copyFeedback.text }
        : copyFeedback?.kind === "error" ? null : message;
    return (
        <div className={styles.status}>
            <StatusRegion message={statusMessage} action={action} />
            {copyFeedback?.kind === "error" && (
                <div className={styles.alert} role="alert">{copyFeedback.text}</div>
            )}
        </div>
    );
}
