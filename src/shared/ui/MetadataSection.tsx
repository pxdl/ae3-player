import type { ReactElement, ReactNode } from "react";
import styles from "./MetadataSection.module.css";

export interface MetadataSectionProps {
    title: string;
    rows: readonly (readonly [string, ReactNode])[];
    children?: ReactNode;
}

export function MetadataSection({
    title,
    rows,
    children,
}: MetadataSectionProps): ReactElement {
    return (
        <section className={styles.section} aria-labelledby={`metadata-${title.replace(/[^a-z0-9]+/gi, "-")}`}>
            <h2 id={`metadata-${title.replace(/[^a-z0-9]+/gi, "-")}`}>{title}</h2>
            <dl>
                {rows.map(([label, value], index) => (
                    <div className={styles.row} key={`${label}-${index}`}>
                        <dt>{label}</dt>
                        <dd>{value}</dd>
                    </div>
                ))}
            </dl>
            {children}
        </section>
    );
}
