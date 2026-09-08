import { discSupportWarning, friendlyError, openIso, resumeSession } from "./disc.ts";
import type { DiscSession } from "./disc.ts";
import { DiscOpenCoordinator, SerializedDiscCleanup } from "./disc-open.ts";
import type { DiscOpenTicket } from "./disc-open.ts";
import { createSnapshotStore } from "../../shared/lib/snapshot-store.ts";
import type { ProgressState, StatusMessage } from "../../shared/lib/snapshot-store.ts";

interface SessionStatus {
    readonly epoch: number;
    readonly message: StatusMessage | null;
    readonly progress: ProgressState | null;
    readonly failedOperation: "restore" | "open" | "clear" | null;
}

export type DiscSessionSnapshot = SessionStatus & (
    | { readonly phase: "restoring" | "opening" | "empty" | "error"; readonly session: null }
    | { readonly phase: "ready"; readonly session: DiscSession }
);

export interface DiscSessionHooks {
    resetResources(): Promise<void>;
    connectSession(session: DiscSession, isCurrent: () => boolean): Promise<void>;
}

interface DiscSessionOperations {
    restore: typeof resumeSession;
    open: typeof openIso;
    reload(): void;
}

export class DiscSessionController {
    private readonly hooks: DiscSessionHooks;
    private readonly operations: DiscSessionOperations;
    private readonly coordinator = new DiscOpenCoordinator();
    private readonly cleanup = new SerializedDiscCleanup();
    private readonly state = createSnapshotStore<DiscSessionSnapshot>({
        epoch: 0, phase: "restoring", session: null,
        message: null, progress: null, failedOperation: null,
    });
    private startup: Promise<void> | null = null;
    private explicitOpen = false;
    private clearTarget: DiscSession | null = null;
    private disposal: Promise<void> | null = null;
    private disposed = false;

    readonly getSnapshot = this.state.getSnapshot;
    readonly subscribe = this.state.subscribe;

    constructor(hooks: DiscSessionHooks, operations: Partial<DiscSessionOperations> = {}) {
        this.hooks = hooks;
        this.operations = {
            restore: resumeSession, open: openIso,
            reload: () => location.reload(), ...operations,
        };
    }

    start(): Promise<void> {
        if (this.disposed || this.explicitOpen) return Promise.resolve();
        if (this.startup) return this.startup;
        const ticket = this.coordinator.begin();
        this.pending(ticket, "restoring", "Restoring cached disc…");
        const run = this.restore(ticket);
        this.startup = run;
        void run.then(() => {
            if (this.getSnapshot().failedOperation === "restore") this.startup = null;
        });
        return run;
    }

    private async restore(ticket: DiscOpenTicket): Promise<void> {
        try {
            await this.cleanup.run(() => this.hooks.resetResources());
            if (!this.current(ticket)) return;
            const session = await this.operations.restore();
            if (!this.current(ticket)) return;
            if (session) await this.connect(session, ticket);
            else this.state.publish({
                epoch: ticket.generation, phase: "empty", session: null,
                message: null, progress: null, failedOperation: null,
            });
        } catch (error) {
            this.fail(ticket, "restore", error);
        } finally {
            this.coordinator.complete(ticket);
        }
    }

    async open(file: File): Promise<void> {
        if (this.disposed) return;
        this.explicitOpen = true;
        this.clearTarget = null;
        const ticket = this.coordinator.begin();
        this.pending(ticket, "opening", "Reading disc…");
        try {
            await this.cleanup.run(() => this.hooks.resetResources());
            if (!this.current(ticket)) return;
            const session = await this.operations.open(file, (done, total, label) => {
                if (!this.current(ticket)) return;
                this.state.publish({
                    ...this.getSnapshot(), progress: { done, total, label },
                });
            }, ticket.signal);
            if (!this.current(ticket)) return;
            await this.connect(session, ticket);
        } catch (error) {
            this.fail(ticket, "open", error);
        } finally {
            this.coordinator.complete(ticket);
        }
    }

    async clear(): Promise<void> {
        if (this.disposed) return;
        const target = this.getSnapshot().session ?? this.clearTarget;
        if (!target) return;
        this.clearTarget = target;
        const ticket = this.coordinator.begin();
        this.pending(ticket, "opening", "Clearing local data…");
        try {
            await this.cleanup.run(async () => {
                await this.hooks.resetResources();
                await target.forget();
            });
            if (!this.current(ticket)) return;
            this.clearTarget = null;
            this.state.publish({
                epoch: ticket.generation, phase: "empty", session: null,
                message: null, progress: null, failedOperation: null,
            });
            this.operations.reload();
        } catch (error) {
            this.fail(ticket, "clear", error);
        } finally {
            this.coordinator.complete(ticket);
        }
    }

    dispose(): Promise<void> {
        if (this.disposal) return this.disposal;
        this.disposed = true;
        this.clearTarget = null;
        const ticket = this.coordinator.begin();
        this.coordinator.complete(ticket);
        this.disposal = this.cleanup.run(() => this.hooks.resetResources());
        return this.disposal;
    }

    private current(ticket: DiscOpenTicket): boolean {
        return !this.disposed && this.coordinator.isCurrent(ticket);
    }

    private async connect(session: DiscSession, ticket: DiscOpenTicket): Promise<void> {
        const isCurrent = () => this.current(ticket);
        if (!isCurrent()) return;
        await this.hooks.connectSession(session, isCurrent);
        if (!isCurrent()) return;
        const warning = [session.persistenceWarning, discSupportWarning(session.serial).replace(/^ - /, "")]
            .filter(Boolean).join(" · ");
        this.state.publish({
            epoch: ticket.generation, phase: "ready", session,
            message: warning ? { kind: "warning", text: warning } : null,
            progress: null, failedOperation: null,
        });
    }

    private pending(ticket: DiscOpenTicket, phase: "restoring" | "opening", text: string): void {
        this.state.publish({
            epoch: ticket.generation, phase, session: null,
            message: { kind: "info", text }, progress: null, failedOperation: null,
        });
    }

    private fail(ticket: DiscOpenTicket, operation: "restore" | "open" | "clear", error: unknown): void {
        if (!this.current(ticket)) return;
        console.error(`disc ${operation} failed`, error);
        this.state.publish({
            epoch: ticket.generation, phase: "error", session: null,
            message: { kind: "error", text: friendlyError(error) },
            progress: null, failedOperation: operation,
        });
    }
}
