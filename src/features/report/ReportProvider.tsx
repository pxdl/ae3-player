import {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
} from "react";
import type { ReactNode } from "react";
import {
    formatDiscSupportMarkdown,
    type DiscSupportProgress,
} from "../../vendor/extract/index.ts";
import type { DiscSession } from "../../core/disc/disc.ts";
import { friendlyError } from "../../core/disc/disc.ts";
import type { ResourceLifetime } from "../../shared/lib/resource-lifetime.ts";
import type { StatusMessage } from "../../shared/lib/snapshot-store.ts";
import {
    ReportContext,
    type ReportContextValue,
    type ReportCopyFormat,
    type ReportState,
} from "./report-context.ts";
import type { ReportDiagnostics } from "./report-diagnostics.ts";
import {
    reportStatus,
} from "./report-utils.ts";

export interface ReportProviderProps {
    readonly session: DiscSession;
    readonly active: boolean;
    readonly lifetime: ResourceLifetime;
    readonly children: ReactNode;
    readonly onDiagnostics?: (read: () => ReportDiagnostics) => () => void;
}

interface Job {
    readonly id: number;
    readonly store: DiscSession["report"];
    readonly settled: Promise<void>;
    readonly resolveSettled: () => void;
    unregister: () => void;
}
function initialState(session: DiscSession): ReportState {
    const store = session.report;
    return {
        report: null,
        progress: null,
        operation: null,
        failure: null,
        message: null,
        persistenceWarning: store.persistenceWarning,
        sourceRequired: !store.hasIso(),
        copyFeedback: null,
        status: "not-run",
    };
}

function message(kind: StatusMessage["kind"], text: string): StatusMessage {
    return { kind, text };
}

export function ReportProvider({
    session,
    active,
    lifetime,
    children,
    onDiagnostics,
}: ReportProviderProps) {
    const [state, setState] = useState<ReportState>(() => initialState(session));
    const [cacheChecked, setCacheChecked] = useState(false);
    const activatedSessionRef = useRef<DiscSession | null>(null);
    const stateRef = useRef(state);
    const mountedRef = useRef(true);
    const generationRef = useRef(0);
    const jobIdRef = useRef(0);
    const currentJobRef = useRef<Job | null>(null);
    const sessionRef = useRef(session);
    const copyTimerRef = useRef<number | null>(null);
    const isCurrent = useCallback((job: Job): boolean =>
        mountedRef.current
        && currentJobRef.current === job
        && sessionRef.current === session
        && lifetime.isCurrent(), [lifetime, session]);

    const beginJob = useCallback((store: DiscSession["report"]): Job => {
        let resolveSettled!: () => void;
        const settled = new Promise<void>(resolve => {
            resolveSettled = resolve;
        });
        const job: Job = {
            id: ++jobIdRef.current,
            store,
            settled,
            resolveSettled,
            unregister: () => {},
        };
        currentJobRef.current = job;
        job.unregister = lifetime.register(async () => {
            generationRef.current++;
            if (currentJobRef.current === job) currentJobRef.current = null;
            await job.settled;
        });
        return job;
    }, [lifetime]);

    const publish = useCallback((job: Job, update: (previous: ReportState) => ReportState): void => {
        if (!isCurrent(job)) return;
        setState(previous => update(previous));
    }, [isCurrent]);

    const finish = useCallback((job: Job): void => {
        job.resolveSettled();
        job.unregister();
        if (currentJobRef.current === job) currentJobRef.current = null;
    }, []);

    const loadCached = useCallback(async (job: Job): Promise<void> => {
        if (!lifetime.isCurrent()) {
            finish(job);
            return;
        }
        try {
            const report = await job.store.cached();
            if (!isCurrent(job)) return;
            const warning = job.store.persistenceWarning;
            publish(job, previous => ({
                ...previous,
                report,
                progress: null,
                operation: null,
                failure: null,
                persistenceWarning: warning,
                sourceRequired: !job.store.hasIso(),
                message: warning ? message("warning", warning) : null,
                status: reportStatus(report, null, null, warning ? "warning" : null),
            }));
        } catch (error) {
            if (!isCurrent(job)) return;
            publish(job, previous => ({
                ...previous,
                operation: null,
                progress: null,
                failure: "cache",
                message: message("error", friendlyError(error)),
                status: "failed",
            }));
        } finally {
            if (isCurrent(job)) setCacheChecked(true);
            finish(job);
        }
    }, [finish, isCurrent, lifetime, publish]);

    const runScan = useCallback(async (
        store: DiscSession["report"],
        force: boolean,
    ): Promise<void> => {
        const job = beginJob(store);
        if (!lifetime.isCurrent()) {
            finish(job);
            return;
        }
        publish(job, previous => ({
            ...previous,
            operation: "scanning",
            progress: null,
            failure: null,
            copyFeedback: null,
            sourceRequired: !store.hasIso(),
            message: message("info", "Scanning images, sound effects, and movies…"),
            status: "scanning",
        }));
        try {
            const report = await store.generate((progress: DiscSupportProgress) => {
                publish(job, previous => ({
                    ...previous,
                    progress,
                    operation: "scanning",
                    status: "scanning",
                }));
            }, force);
            if (!isCurrent(job)) return;
            const warning = store.persistenceWarning;
            publish(job, previous => ({
                ...previous,
                report,
                progress: null,
                operation: null,
                failure: null,
                persistenceWarning: warning,
                sourceRequired: !store.hasIso(),
                message: warning
                    ? message("warning", warning)
                    : message("info", "Disc compatibility report complete"),
                status: reportStatus(report, null, null, warning ? "warning" : "info"),
            }));
        } catch (error) {
            if (!isCurrent(job)) return;
            publish(job, previous => ({
                ...previous,
                progress: previous.report ? null : previous.progress,
                operation: null,
                failure: "scan",
                message: message("error", friendlyError(error)),
                status: "failed",
            }));
        } finally {
            finish(job);
        }
    }, [beginJob, finish, isCurrent, lifetime, publish]);

    const attachIso = useCallback((file: File): void => {
        const current = stateRef.current;
        if (current.operation || !lifetime.isCurrent()) return;
        const store = session.report;
        const job = beginJob(store);
        publish(job, previous => ({
            ...previous,
            operation: "attaching",
            progress: null,
            failure: null,
            copyFeedback: null,
            message: message("info", "Checking that this is the same disc…"),
            status: "checking",
        }));
        void (async () => {
            try {
                await store.attachIso(file);
                if (!isCurrent(job)) return;
                finish(job);
                await runScan(store, true);
            } catch (error) {
                if (!isCurrent(job)) return;
                publish(job, previous => ({
                    ...previous,
                    operation: null,
                    progress: null,
                    failure: "attach",
                    sourceRequired: !store.hasIso(),
                    message: message("error", friendlyError(error)),
                    status: "failed",
                }));
            } finally {
                finish(job);
            }
        })();
    }, [beginJob, finish, isCurrent, lifetime, publish, runScan, session.report]);

    const runReport = useCallback((): void => {
        const current = stateRef.current;
        if (current.operation) return;
        const store = session.report;
        if (!store.hasIso()) {
            setState(previous => ({
                ...previous,
                sourceRequired: true,
                message: null,
                failure: null,
                status: reportStatus(previous.report, null, null, null),
            }));
            return;
        }
        void runScan(store, current.report !== null);
    }, [runScan, session.report]);

    const retry = useCallback((): void => {
        const current = stateRef.current;
        if (current.operation) return;
        if (current.failure === "cache") {
            const job = beginJob(session.report);
            publish(job, previous => ({
                ...previous,
                operation: "loading",
                failure: null,
                message: message("info", "Loading cached report…"),
            }));
            void loadCached(job);
        } else if (current.failure === "scan") {
            void runScan(session.report, current.report !== null);
        }
    }, [beginJob, loadCached, publish, runScan, session.report]);

    const copyReport = useCallback(async (format: ReportCopyFormat): Promise<void> => {
        const current = stateRef.current;
        if (!current.report || current.operation) return;
        const report = current.report;
        const text = format === "json"
            ? `${JSON.stringify(report, null, 2)}\n`
            : formatDiscSupportMarkdown(report);
        const generation = generationRef.current;
        try {
            if (!navigator.clipboard?.writeText)
                throw new Error("clipboard access is unavailable");
            await navigator.clipboard.writeText(text);
            if (!lifetime.isCurrent() || generation !== generationRef.current) return;
            if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
            setState(previous => ({
                ...previous,
                copyFeedback: {
                    kind: "info",
                    text: format === "json" ? "JSON copied" : "Markdown table copied",
                },
            }));
            copyTimerRef.current = window.setTimeout(() => {
                copyTimerRef.current = null;
                setState(previous => ({ ...previous, copyFeedback: null }));
            }, 1200);
        } catch (error) {
            if (!lifetime.isCurrent() || generation !== generationRef.current) return;
            setState(previous => ({
                ...previous,
                copyFeedback: { kind: "error", text: friendlyError(error) },
            }));
        }
    }, [lifetime]);

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
        };
    }, []);
    useEffect(() => {
        stateRef.current = state;
    }, [state]);
    useEffect(() => {
        sessionRef.current = session;
    }, [session]);

    useEffect(() => {
        const unregister = lifetime.register(() => {
            generationRef.current++;
            currentJobRef.current = null;
            if (copyTimerRef.current !== null) {
                window.clearTimeout(copyTimerRef.current);
                copyTimerRef.current = null;
            }
        });
        return unregister;
    }, [lifetime]);
    useEffect(() => () => {
        if (copyTimerRef.current !== null) {
            window.clearTimeout(copyTimerRef.current);
            copyTimerRef.current = null;
        }
    }, []);

    const displayed = useMemo<ReportState>(() => active && !cacheChecked
        ? { ...state, operation: "loading", message: message("info", "Loading cached report…") }
        : state, [active, cacheChecked, state]);
    const busy = displayed.operation !== null;

    useEffect(() => {
        if (!active || activatedSessionRef.current === session || !lifetime.isCurrent()) return;
        activatedSessionRef.current = session;
        const job = beginJob(session.report);
        void loadCached(job);
    }, [active, beginJob, lifetime, loadCached, session]);

    useEffect(() => {
        if (!onDiagnostics) return;
        return onDiagnostics(() => {
            const current = stateRef.current;
            return {
                report: current.report,
                progress: current.progress,
                status: current.status,
            };
        });
    }, [onDiagnostics]);

    const context = useMemo<ReportContextValue>(() => ({
        state: displayed,
        report: displayed.report,
        progress: displayed.progress,
        operation: displayed.operation,
        failure: displayed.failure,
        message: displayed.message,
        persistenceWarning: displayed.persistenceWarning,
        sourceRequired: displayed.sourceRequired,
        busy,
        status: displayed.status,
        runReport,
        attachIso,
        copyReport,
        retry,
    }), [attachIso, busy, copyReport, displayed, retry, runReport]);

    return <ReportContext value={context}>{children}</ReportContext>;
}
