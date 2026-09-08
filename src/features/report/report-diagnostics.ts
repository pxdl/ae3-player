import type { DiscSupportProgress, DiscSupportReport } from "../../vendor/extract/index.ts";
import type { ReportStatusValue } from "./report-utils.ts";

export interface ReportDiagnostics {
    readonly report: DiscSupportReport | null;
    readonly progress: DiscSupportProgress | null;
    readonly status: ReportStatusValue;
}
