import { useContext } from "react";
import { ReportContext } from "./report-context.ts";

export function useReport() {
    const report = useContext(ReportContext);
    if (!report) throw new Error("ReportProvider is required");
    return report;
}
