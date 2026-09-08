import type { ReactElement } from "react";
import { useImages } from "./use-images.ts";
import styles from "./SkippedImageMembers.module.css";

const SKIPPED_DISPLAY_LIMIT = 500;

export function SkippedImageMembers(): ReactElement | null {
    const { catalog } = useImages();
    if (!catalog || (catalog.skipped.length === 0 && catalog.issues.length === 0)) return null;
    const skipped = catalog.skipped.slice(0, SKIPPED_DISPLAY_LIMIT);
    const remaining = catalog.skipped.length - skipped.length;
    return (
        <div className={styles.disclosures}>
            {catalog.skipped.length > 0 && (
                <details className={styles.details}>
                    <summary>
                        {catalog.skipped.length.toLocaleString()} declared image {catalog.skipped.length === 1 ? "entry" : "entries"} skipped
                    </summary>
                    <ol className={styles.list}>
                        {skipped.map(entry => (
                            <li key={`${entry.entryOffset}:${entry.memberIndex}`}>
                                <code>{entry.fileName}</code>
                                <span>{entry.sourcePath} · member #{entry.memberIndex} · {entry.byteLength.toLocaleString()} bytes</span>
                            </li>
                        ))}
                        {remaining > 0 && (
                            <li className={styles.remainder}>
                                {remaining.toLocaleString()} more entries not shown here; the catalog retains the complete diagnostic list.
                            </li>
                        )}
                    </ol>
                </details>
            )}
            {catalog.issues.length > 0 && (
                <details className={styles.details}>
                    <summary>{catalog.issues.length.toLocaleString()} malformed image containers</summary>
                    <ul className={styles.list}>
                        {catalog.issues.map((issue, index) => (
                            <li key={`${issue.format}:${index}`}>
                                <code>{issue.format}</code>
                                <span>{issue.reason}</span>
                            </li>
                        ))}
                    </ul>
                </details>
            )}
        </div>
    );
}
