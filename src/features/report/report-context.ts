import { createContext } from "react";
import type { DiscSupportProgress, DiscSupportReport } from "../../vendor/extract/index.ts";
import type {
    ReportFailure,
    ReportOperation,
    ReportStatusValue,
} from "./report-utils.ts";

export interface ReportState {
    readonly report: DiscSupportReport | null;
    readonly progress: DiscSupportProgress | null;
    readonly operation: ReportOperation;
    readonly failure: ReportFailure;
    readonly message: {
        readonly kind: "info" | "warning" | "error";
        readonly text: string;
    } | null;
    readonly persistenceWarning: string | null;
    readonly sourceRequired: boolean;
    readonly copyFeedback: {
        readonly kind: "info" | "error";
        readonly text: string;
    } | null;
    readonly status: ReportStatusValue;
}

export type ReportCopyFormat = "json" | "markdown";

export interface ReportContextValue {
    readonly state: ReportState;
    readonly report: DiscSupportReport | null;
    readonly progress: DiscSupportProgress | null;
    readonly operation: ReportOperation;
    readonly failure: ReportFailure;
    readonly message: ReportState["message"];
    readonly persistenceWarning: string | null;
    readonly sourceRequired: boolean;
    readonly busy: boolean;
    readonly status: ReportStatusValue;
    readonly runReport: () => void;
    readonly attachIso: (file: File) => void;
    readonly copyReport: (format: ReportCopyFormat) => Promise<void>;
    readonly retry: () => void;
}

export const ReportContext = createContext<ReportContextValue | null>(null);
