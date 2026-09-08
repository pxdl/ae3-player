import type { ReactElement } from "react";
import type { DiscSupportFamily, DiscSupportReport } from "../../vendor/extract/index.ts";
import {
    bytes,
    familyLabel,
} from "./report-utils.ts";
import styles from "./ReportIssues.module.css";

export interface ReportIssuesProps {
    readonly report: DiscSupportReport;
}

interface ReportIssueRow {
    readonly family: DiscSupportFamily;
    readonly path: string;
    readonly reason: string;
}

function issueRows(report: DiscSupportReport): readonly ReportIssueRow[] {
    return [
        ...report.images.issues.map(issue => ({ family: "images" as const, ...issue })),
        ...report.effects.issues.map(issue => ({ family: "effects" as const, ...issue })),
        ...report.fmv.issues.map(issue => ({ family: "fmv" as const, ...issue })),
    ];
}

export function ReportIssues({ report }: ReportIssuesProps): ReactElement | null {
    const issues = issueRows(report);
    const skipped = report.images.skippedDeclared;
    if (issues.length === 0 && skipped.length === 0) return null;
    return (
        <section className={styles.section} aria-labelledby="report-issues-title">
            <h2 id="report-issues-title">Items needing attention</h2>
            {issues.length > 0 && (
                <ul className={styles.issueList}>
                    {issues.map(issue => (
                        <li className={styles.issue} key={`${issue.family}:${issue.path}:${issue.reason}`}>
                            <span className={styles.family}>{familyLabel(issue.family)}</span>
                            <div>
                                <strong>{issue.path}</strong>
                                <p>{issue.reason}</p>
                            </div>
                        </li>
                    ))}
                </ul>
            )}
            {skipped.length > 0 && (
                <details className={styles.skipped}>
                    <summary>Skipped image entries ({skipped.length.toLocaleString("en-US")})</summary>
                    <div className={styles.tableWrap}>
                        <table>
                            <caption>Declared image entries without TIM2 signatures</caption>
                            <thead>
                                <tr>
                                    <th scope="col">Path</th>
                                    <th scope="col">File</th>
                                    <th scope="col">Member</th>
                                    <th scope="col">Bytes</th>
                                    <th scope="col">Reason</th>
                                </tr>
                            </thead>
                            <tbody>
                                {skipped.map(item => (
                                    <tr key={`${item.path}:${item.memberIndex}:${item.fileName}`}>
                                        <td>{item.path}</td>
                                        <td>{item.fileName}</td>
                                        <td>{item.memberIndex.toLocaleString("en-US")}</td>
                                        <td>{bytes(item.byteLength)}</td>
                                        <td>{item.reason}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </details>
            )}
        </section>
    );
}
