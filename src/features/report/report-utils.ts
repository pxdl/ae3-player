import type {
    DiscSupportFamily,
    DiscSupportProgress,
    DiscSupportReport,
    DiscSupportStatus,
} from "../../vendor/extract/index.ts";

export const REPORT_FAMILY_ORDER: readonly DiscSupportFamily[] = [
    "images",
    "effects",
    "fmv",
];

export type ReportOperation = "loading" | "attaching" | "scanning" | null;
export type ReportFailure = "cache" | "attach" | "scan" | null;
export type ReportStatusValue =
    | "not-run"
    | "loading"
    | "checking"
    | "scanning"
    | "complete"
    | "partial"
    | "failed";

export function count(value: number): string {
    return value.toLocaleString("en-US");
}

export function counted(value: number, noun: string): string {
    return `${count(value)} ${noun}${value === 1 ? "" : "s"}`;
}

export function bytes(value: number): string {
    const units = ["B", "KB", "MB", "GB"] as const;
    let amount = value;
    let unit = 0;
    while (amount >= 1024 && unit < units.length - 1) {
        amount /= 1024;
        unit++;
    }
    const digits = unit === 0 || amount >= 100 ? 0 : amount >= 10 ? 1 : 2;
    return `${amount.toFixed(digits)} ${units[unit]}`;
}

export function familyLabel(family: DiscSupportFamily): string {
    switch (family) {
        case "images": return "Images";
        case "effects": return "Sound effects";
        case "fmv": return "Movies";
    }
}

export function statusLabel(status: DiscSupportStatus): string {
    switch (status) {
        case "passed": return "Passed";
        case "partial": return "Partial";
        case "failed": return "Failed";
        case "not-found": return "Not found";
    }
}

export function reportStatus(report: DiscSupportReport | null,
                             operation: ReportOperation,
                             failure: ReportFailure,
                             messageKind: "info" | "warning" | "error" | null): ReportStatusValue {
    if (operation === "loading") return "loading";
    if (operation === "attaching") return "checking";
    if (operation === "scanning") return "scanning";
    if (failure !== null || messageKind === "error") return "failed";
    if (!report) return "not-run";
    const statuses = [report.images.status, report.effects.status, report.fmv.status];
    return statuses.includes("failed")
        ? "failed"
        : statuses.includes("partial") ? "partial" : "complete";
}
export function reportStatusLabel(status: ReportStatusValue): string {
    switch (status) {
        case "loading": return "Loading";
        case "checking": return "Checking";
        case "scanning": return "Scanning";
        case "complete": return "Complete";
        case "partial": return "Partial";
        case "failed": return "Failed";
        case "not-run": return "Not run";
    }
}

export function progressLabel(progress: DiscSupportProgress): string {
    return progress.path === "done"
        ? `${count(progress.total)} checks complete`
        : progress.path;
}

export function progressFamilyState(
    family: DiscSupportFamily,
    progress: DiscSupportProgress | null,
    report: DiscSupportReport | null,
    operation: ReportOperation,
    failure: ReportFailure = null,
): "waiting" | "active" | "done" | DiscSupportStatus {
    if (operation === "scanning" && progress) {
        const familyIndex = REPORT_FAMILY_ORDER.indexOf(progress.family);
        const index = REPORT_FAMILY_ORDER.indexOf(family);
        if (index < familyIndex || (index === familyIndex && progress.path === "done"))
            return "done";
        if (index === familyIndex) return "active";
        return "waiting";
    }
    if (failure === "scan" && progress) {
        const familyIndex = REPORT_FAMILY_ORDER.indexOf(progress.family);
        const index = REPORT_FAMILY_ORDER.indexOf(family);
        if (index < familyIndex) return "done";
        if (index === familyIndex) return "failed";
        return "waiting";
    }
    if (report && operation === null)
        return report[family].status;
    return "waiting";
}

export function progressStepDetail(
    family: DiscSupportFamily,
    progress: DiscSupportProgress | null,
    report: DiscSupportReport | null,
    operation: ReportOperation,
    failure: ReportFailure = null,
): string {
    const state = progressFamilyState(family, progress, report, operation, failure);
    if (state !== "active") return state;
    if (!progress || progress.family !== family) return state;
    return `${Math.min(progress.done, progress.total)}/${progress.total}`;
}
