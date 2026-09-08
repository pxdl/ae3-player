import type { ReactElement } from "react";
import type { DiscSupportFamily, DiscSupportReport } from "../../vendor/extract/index.ts";
import { MetadataSection } from "../../shared/ui/MetadataSection.tsx";
import {
    bytes,
    counted,
    count,
    familyLabel,
    statusLabel,
} from "./report-utils.ts";
import styles from "./ReportSummary.module.css";

export interface ReportSummaryProps {
    readonly report: DiscSupportReport;
}

function familyValue(report: DiscSupportReport, family: DiscSupportFamily): string {
    switch (family) {
        case "images":
            return counted(report.images.pictures, "picture");
        case "effects":
            return `${count(report.effects.inspectedBanks)} / ${count(report.effects.pairedBanks)} `
                + `${report.effects.pairedBanks === 1 ? "bank" : "banks"} checked`;
        case "fmv":
            return `${count(report.fmv.inspected)} / ${count(report.fmv.discovered)} `
                + `${report.fmv.discovered === 1 ? "movie" : "movies"} checked`;
    }
}

function familyDetail(report: DiscSupportReport, family: DiscSupportFamily): string {
    switch (family) {
        case "images":
            return `${counted(report.images.textures, "texture")} across `
                + counted(report.images.containers, "container");
        case "effects":
            return `${bytes(report.effects.bytesRead)} read from `
                + (report.effects.directories.join(", ") || "no sound-effect directories");
        case "fmv":
            return "STR/MPEG headers and subtitle file pairs";
    }
}

export function ReportSummary({ report }: ReportSummaryProps): ReactElement {
    const identityRows = [
        ["Serial", report.disc.serial ?? "Unknown"],
        ["Volume", report.disc.volumeId || "Not set"],
        ["DATA.BIN", bytes(report.disc.dataBinBytes)],
        ["VFI entries", count(report.disc.vfiEntries)],
        ["Table SHA-256", report.disc.tableSha256],
        ["Schema", String(report.schemaVersion)],
        ["Tool", report.tool],
    ] as const;
    return (
        <div className={styles.results}>
            <MetadataSection title="Disc details" rows={identityRows} />
            <section className={styles.familySection} aria-labelledby="report-family-title">
                <h2 id="report-family-title">Compatibility checks</h2>
                <div className={styles.familyGrid}>
                    {(["images", "effects", "fmv"] as const).map(family => (
                        <article className={styles.familyCard} data-status={report[family].status} key={family}>
                            <header className={styles.familyHeader}>
                                <span>{familyLabel(family)}</span>
                                <strong>{statusLabel(report[family].status)}</strong>
                            </header>
                            <p className={styles.familyValue}>{familyValue(report, family)}</p>
                            <p className={styles.familyDetail}>{familyDetail(report, family)}</p>
                            <details className={styles.checks}>
                                <summary>Checks</summary>
                                <ul>
                                    {report[family].checks.map(check => <li key={check}>{check}</li>)}
                                </ul>
                            </details>
                        </article>
                    ))}
                </div>
            </section>
        </div>
    );
}
