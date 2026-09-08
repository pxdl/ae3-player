import type { ReactElement } from "react";
import { useReport } from "./use-report.ts";
import {
    familyLabel,
    progressFamilyState,
    progressStepDetail,
    reportStatusLabel,
    REPORT_FAMILY_ORDER,
} from "./report-utils.ts";
import styles from "./ReportSidebar.module.css";


export function ReportSidebar(): ReactElement {
    const { report, progress, operation, failure, status } = useReport();
    return (
        <aside className={styles.sidebar} aria-label="Compatibility report status">
            <div className={styles.intro}>
                <span>Scan status</span>
                <strong>{reportStatusLabel(status)}</strong>
                <p>Check images, sound effects, and movie metadata.</p>
            </div>
            <ol className={styles.steps} aria-label="Report checks">
                {REPORT_FAMILY_ORDER.map(family => {
                    const stepState = progressFamilyState(family, progress, report, operation, failure);
                    return (
                        <li className={styles.step} data-state={stepState} key={family}>
                            <div>
                                <strong>{familyLabel(family)}</strong>
                                <small>{progressStepDetail(family, progress, report, operation, failure)}</small>
                            </div>
                        </li>
                    );
                })}
            </ol>
        </aside>
    );
}
