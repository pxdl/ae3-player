import type { ReactElement } from "react";
import { Button } from "../../shared/ui/Button.tsx";
import { SourceSetup } from "../../shared/ui/SourceSetup.tsx";
import { useReport } from "./use-report.ts";
import { MovieMetadataTable } from "./MovieMetadataTable.tsx";
import { ReportIssues } from "./ReportIssues.tsx";
import { ReportProgress } from "./ReportProgress.tsx";
import { ReportSummary } from "./ReportSummary.tsx";
import { reportStatusLabel } from "./report-utils.ts";
import styles from "./ReportPanel.module.css";

export function ReportPanel(): ReactElement {
    const {
        report,
        state,
        sourceRequired,
        busy,
        runReport,
        attachIso,
        copyReport,
    } = useReport();
    const setupText = sourceRequired
        ? report
            ? "Reconnect the same ISO to run this scan again. The cached report remains available while the source is detached."
            : "Choose the same ISO to run the compatibility scan."
        : "The scan reads image containers, sound-effect banks, and movie headers entirely in your browser.";

    return (
        <section className={styles.panel} aria-labelledby="report-title" aria-busy={busy || undefined}>
            <header className={styles.header}>
                <div className={styles.heading}>
                    <h2 id="report-title">Compatibility report</h2>
                    <p>Scan images, sound effects, and movie headers for read errors.</p>
                </div>
                <div className={styles.actions}>
                    <output className={styles.state} aria-live="off" data-status={state.status}>
                        {reportStatusLabel(state.status)}
                    </output>
                    <Button variant="primary" onClick={runReport} disabled={busy || sourceRequired}>
                        {report ? "Run again" : "Run report"}
                    </Button>
                    <Button
                        onClick={() => { void copyReport("markdown"); }}
                        disabled={busy || !report}
                        title="Copy a Markdown summary table"
                    >
                        Copy table
                    </Button>
                    <Button
                        onClick={() => { void copyReport("json"); }}
                        disabled={busy || !report}
                        title="Copy the full report as JSON"
                    >
                        Copy JSON
                    </Button>
                </div>
            </header>

            <div className={styles.content}>
                <section className={styles.intro} aria-labelledby="report-intro-title">
                    <h2 id="report-intro-title">What the scan checks</h2>
                    <p>{setupText}</p>
                    <p className={styles.scopeNote}>
                        This checks file structure, not playback. It does not play movies or render sound effects.
                    </p>
                </section>
                {sourceRequired && (
                    <div className={styles.sourceSetup}>
                        <SourceSetup
                            title="Report source"
                            text={report
                                ? "The cached report can be viewed without the ISO; reconnect it for a new scan."
                                : "Attach the same ISO to run the compatibility scan."}
                            needsSource
                            busy={busy}
                            onFile={attachIso}
                        />
                    </div>
                )}
                <ReportProgress />

                {report ? (
                    <div className={styles.results}>
                        <ReportSummary report={report} />
                        <ReportIssues report={report} />
                        <MovieMetadataTable report={report} />
                        <details className={styles.machine}>
                            <summary>Complete JSON report</summary>
                            <pre>{`${JSON.stringify(report, null, 2)}\n`}</pre>
                        </details>
                    </div>
                ) : !busy ? (
                    <p className={styles.waiting}>Run the report to inspect this disc’s compatibility details.</p>
                ) : null}

            </div>
        </section>
    );
}
