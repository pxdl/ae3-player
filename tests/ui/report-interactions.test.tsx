import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DiscSession } from "../../src/core/disc/disc.ts";
import type { ResourceLifetime } from "../../src/shared/lib/resource-lifetime.ts";
import type { DiscSupportReport } from "../../src/vendor/extract/index.ts";
import { ReportPanel } from "../../src/features/report/ReportPanel.tsx";
import { ReportProvider } from "../../src/features/report/ReportProvider.tsx";
import { ReportSidebar } from "../../src/features/report/ReportSidebar.tsx";
import { ReportStatus } from "../../src/features/report/ReportStatus.tsx";

function reportFixture(): DiscSupportReport {
    return {
        schemaVersion: 2,
        tool: "@ae3/extract/ae3-report",
        disc: {
            serial: "SCUS_975.01",
            volumeId: "APE3",
            dataBinBytes: 1024,
            vfiEntries: 3,
            tableSha256: "a".repeat(64),
        },
        images: {
            status: "passed",
            checks: ["PCK/SZ parsing", "TIM2 inspection"],
            containers: 1,
            textures: 2,
            pictures: 1,
            skippedDeclared: [],
            issues: [],
        },
        effects: {
            status: "passed",
            checks: ["HD/BD pairing", "complete file reads", "SShd header"],
            directories: ["sound/se"],
            pairedBanks: 1,
            inspectedBanks: 1,
            bytesRead: 2048,
            issues: [],
        },
        fmv: {
            status: "passed",
            checks: ["movie discovery", "subtitle sidecar pairing", "bounded STR/MPEG inspection"],
            discovered: 1,
            inspected: 1,
            movies: [{
                name: "intro",
                width: 640,
                height: 480,
                frameRate: 29.97,
                fieldOrder: "progressive",
            }],
            issues: [],
        },
    };
}

interface Deferred<T> {
    promise: Promise<T>;
    resolve(value: T): void;
    reject(error: unknown): void;
}

function deferred<T>(): Deferred<T> {
    let resolve!: (value: T) => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<T>((resolvePromise, rejectPromise) => {
        resolve = resolvePromise;
        reject = rejectPromise;
    });
    return { promise, resolve, reject };
}

function testLifetime(): ResourceLifetime {
    const lifetime: ResourceLifetime = {
        isCurrent: () => true,
        register: () => () => {},
    };
    return lifetime;
}

function testSession(store: unknown): DiscSession {
    const session = { report: store } as unknown as DiscSession;
    return session;
}

function renderReportSurface(store: unknown): void {
    render(
        <ReportProvider session={testSession(store)} active lifetime={testLifetime()}>
            <ReportSidebar />
            <ReportStatus />
            <ReportPanel />
        </ReportProvider>,
    );
}

describe("report interactions", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("keeps the previous report visible when a later scan fails", async () => {
        const report = reportFixture();
        const scan = deferred<DiscSupportReport>();
        const store = {
            hasIso: vi.fn(() => true),
            cached: vi.fn(async () => report),
            generate: vi.fn(async () => scan.promise),
            attachIso: vi.fn(async () => {}),
            persistenceWarning: null,
        };
        const user = userEvent.setup();
        renderReportSurface(store);

        await vi.waitFor(() => expect(screen.getByText(report.disc.tableSha256)).toBeInTheDocument());
        await user.click(screen.getByRole("button", { name: "Run again" }));
        scan.reject(new Error("scan failed"));

        await vi.waitFor(() => {
            expect(screen.getByText(report.disc.tableSha256)).toBeInTheDocument();
            expect(screen.getByText("intro")).toBeInTheDocument();
            expect(screen.getByRole("alert")).toBeInTheDocument();
        });
        expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
    });

    it("keeps the JSON report selectable when clipboard access is denied", async () => {
        const report = reportFixture();
        const user = userEvent.setup();
        const writeText = vi.fn(async () => {
            throw new Error("clipboard denied");
        });
        Object.defineProperty(navigator, "clipboard", {
            configurable: true,
            value: { writeText },
        });
        const store = {
            hasIso: vi.fn(() => true),
            cached: vi.fn(async () => report),
            generate: vi.fn(async () => report),
            attachIso: vi.fn(async () => {}),
            persistenceWarning: null,
        };
        renderReportSurface(store);
        await vi.waitFor(() => expect(screen.getByText(report.disc.tableSha256)).toBeInTheDocument());
        await user.click(screen.getByRole("button", { name: "Copy JSON" }));
        await vi.waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
        expect(writeText).toHaveBeenCalledTimes(1);
        expect(screen.getByText((content, element) =>
            element?.tagName === "PRE" && content.includes(report.disc.tableSha256),
        )).toBeInTheDocument();
    });
});
