import type { ReactElement } from "react";
import { useReport } from "./use-report.ts";
import { familyLabel, progressLabel } from "./report-utils.ts";
import styles from "./ReportProgress.module.css";

export function ReportProgress(): ReactElement | null {
    const { progress, operation, busy } = useReport();
    if (!busy) return null;

    const family = operation === "scanning" && progress
        ? familyLabel(progress.family)
        : operation === "attaching" ? "Disc" : "Report";
    const label = operation === "scanning" && progress
        ? progressLabel(progress)
        : operation === "attaching"
            ? "Checking that this is the same disc…"
            : operation === "scanning" ? "Preparing scan…" : "Loading cached report…";
    const value = progress && progress.total > 0
        ? Math.min(progress.done, progress.total)
        : undefined;
    const max = progress && progress.total > 0 ? progress.total : undefined;

    return (
        <section className={styles.panel} aria-label="Report progress">
            <div className={styles.heading}>
                <span className={styles.family}>{family}</span>
                <strong className={styles.label} title={progress?.path}>{label}</strong>
            </div>
            <progress
                className={styles.progress}
                max={max}
                value={value}
                aria-label={`${family} report progress`}
            />
        </section>
    );
}
