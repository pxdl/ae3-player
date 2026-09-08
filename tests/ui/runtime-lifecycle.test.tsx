import { afterEach, expect, test, vi } from "vitest";
import type { DiscSession } from "../../src/core/disc/disc.ts";
import type * as DiscModule from "../../src/core/disc/disc.ts";
import { MovieController } from "../../src/core/movies/movie-controller.ts";
import { AppRuntime } from "../../src/app/app-runtime.ts";

const operations = vi.hoisted(() => ({ open: vi.fn(), restore: vi.fn() }));
vi.mock("../../src/core/disc/disc.ts", async importOriginal => ({
    ...await importOriginal<typeof DiscModule>(),
    openIso: operations.open,
    resumeSession: operations.restore,
}));

afterEach(() => {
    vi.restoreAllMocks();
    operations.open.mockReset();
    operations.restore.mockReset();
});

function sourceSession(): DiscSession {
    return {
        serial: "SCUS_975.01", persistenceWarning: null,
        movies: { hasIso() { return true; }, async catalog() { return { v: 1, entries: [], issues: [] }; } },
        models: { clearMemoryCache() {} },
    } as unknown as DiscSession;
}

test("back-forward cache keeps the session and releases registered resources only on real teardown", async () => {
    const source = sourceSession();
    operations.restore.mockResolvedValue(source);
    const runtime = new AppRuntime();
    await runtime.start();
    const resources = runtime.resources!;
    let liveResource = true;
    resources.lifetime.register(() => { liveResource = false; });
    window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
    expect(runtime.visibility.getSnapshot()).toBe(false);
    expect(runtime.session.getSnapshot().session).toBe(source);
    expect(resources.lifetime.isCurrent()).toBe(true);
    expect(liveResource).toBe(true);
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    expect(runtime.visibility.getSnapshot()).toBe(true);
    expect(resources.movies.controller.snapshot().playing).toBe(false);
    const first = runtime.dispose();
    expect(runtime.dispose()).toBe(first);
    await first;
    expect(resources.lifetime.isCurrent()).toBe(false);
    expect(liveResource).toBe(false);
    expect(runtime.resources).toBeNull();
});

test("a late connection cannot clear or replace the current resource bundle", async () => {
    const first = sourceSession();
    const second = sourceSession();
    operations.open.mockResolvedValueOnce(first).mockResolvedValueOnce(second);
    const pending = Promise.withResolvers<void>();
    vi.spyOn(MovieController.prototype, "connect").mockImplementationOnce(() => pending.promise);
    const runtime = new AppRuntime();
    const opening = runtime.session.open(new File([], "first.iso"));
    await vi.waitFor(() => expect(runtime.resources?.session).toBe(first));
    const old = runtime.resources!;
    let liveOldResource = true;
    old.lifetime.register(() => { liveOldResource = false; });
    await runtime.session.open(new File([], "second.iso"));
    const current = runtime.resources!;
    expect(liveOldResource).toBe(false);
    expect(current.session).toBe(second);
    pending.resolve();
    await opening;
    expect(runtime.resources).toBe(current);
    expect(runtime.session.getSnapshot().session).toBe(second);
    expect(current.lifetime.isCurrent()).toBe(true);
    await runtime.dispose();
});

test("React cleanup cannot unregister pending teardown after session invalidation", async () => {
    const first = sourceSession();
    const second = sourceSession();
    operations.restore.mockResolvedValue(first);
    operations.open.mockResolvedValue(second);
    const runtime = new AppRuntime();
    await runtime.start();
    const closing = Promise.withResolvers<void>();
    const unregister = runtime.resources!.lifetime.register(() => closing.promise);
    const unsubscribe = runtime.session.subscribe(() => {
        if (runtime.session.getSnapshot().phase === "opening") unregister();
    });
    const opening = runtime.session.open(new File([], "replacement.iso"));
    try {
        await new Promise<void>(resolve => window.setTimeout(resolve, 0));
        expect(runtime.session.getSnapshot().phase).toBe("opening");
        closing.resolve();
        await opening;
        expect(runtime.session.getSnapshot().session).toBe(second);
    } finally {
        closing.resolve();
        await opening;
        unsubscribe();
        await runtime.dispose();
    }
});
