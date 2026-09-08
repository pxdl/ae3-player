import { AudioSession } from "../core/audio/audio-session.ts";
import { DiscSessionController } from "../core/disc/disc-session-controller.ts";
import type { DiscSession } from "../core/disc/disc.ts";
import { download } from "../core/export/export.ts";
import { createMovieViewStore } from "../features/movies/movie-view-store.ts";
import type { MovieViewStore } from "../features/movies/movie-view-store.ts";
import { createSnapshotStore } from "../shared/lib/snapshot-store.ts";
import type { ResourceLifetime } from "../shared/lib/resource-lifetime.ts";

export interface AppResources {
    readonly session: DiscSession;
    readonly audio: AudioSession;
    readonly movies: MovieViewStore;
    readonly lifetime: ResourceLifetime;
}

interface ResourceBundle extends AppResources {
    dispose(): Promise<void>;
}

export class AppRuntime {
    readonly session: DiscSessionController;
    readonly visibility = createSnapshotStore(true);
    readonly selfTestAudio: AudioSession | null;
    private bundle: ResourceBundle | null = null;
    private started = false;
    private disposed = false;
    private disposal: Promise<void> | null = null;

    constructor(selfTest = false) {
        this.selfTestAudio = selfTest ? new AudioSession(() => {}) : null;
        this.session = new DiscSessionController({
            resetResources: () => this.resetResources(),
            connectSession: (session, isCurrent) => this.connectSession(session, isCurrent),
        });
    }

    get resources(): AppResources | null { return this.bundle; }

    start(): Promise<void> {
        if (this.disposed || this.started) return Promise.resolve();
        this.started = true;
        this.visibility.publish(document.visibilityState !== "hidden");
        window.addEventListener("pagehide", this.pagehide);
        window.addEventListener("pageshow", this.pageshow);
        document.addEventListener("visibilitychange", this.visibilitychange);
        return this.selfTestAudio ? Promise.resolve() : this.session.start();
    }

    pauseMedia(): void {
        this.bundle?.audio.pauseAll();
        this.selfTestAudio?.pauseAll();
        this.bundle?.movies.setClockActive(false);
        this.bundle?.movies.controller.setActive(false);
    }

    private readonly pagehide = (event: PageTransitionEvent): void => {
        this.visibility.publish(false);
        this.pauseMedia();
        if (!event.persisted) void this.dispose().catch(error => console.error("app disposal failed", error));
    };

    private readonly pageshow = (): void => {
        if (!this.disposed) this.visibility.publish(document.visibilityState !== "hidden");
    };

    private readonly visibilitychange = (): void => {
        this.visibility.publish(document.visibilityState !== "hidden");
    };

    private async connectSession(session: DiscSession, isCurrent: () => boolean): Promise<void> {
        if (this.disposed || !isCurrent()) return;
        let current = true;
        const disposers = new Set<() => void | Promise<void>>();
        const lifetime: ResourceLifetime = {
            isCurrent: () => current && !this.disposed && isCurrent(),
            register: dispose => {
                if (!current) {
                    void Promise.resolve().then(dispose).catch(error => console.error("late resource disposal failed", error));
                    return () => {};
                }
                disposers.add(dispose);
                return () => {
                    // An invalidated session must retain pending cleanup until the queue drains it.
                    if (lifetime.isCurrent()) disposers.delete(dispose);
                };
            },
        };
        const audio = new AudioSession(() => {
            if (movies.controller.snapshot().playing) movies.controller.togglePlayback();
        });
        const movies = createMovieViewStore({
            pauseOtherMedia: () => audio.pauseAll(),
            deliver: output => {
                if (lifetime.isCurrent()) download(output.bytes, output.filename, output.mime);
            },
        });
        let disposal: Promise<void> | null = null;
        const bundle: ResourceBundle = {
            session, audio, movies, lifetime,
            dispose: () => {
                if (disposal) return disposal;
                current = false;
                const registered = [...disposers];
                disposers.clear();
                const pending = [audio.dispose(), movies.dispose()];
                for (const dispose of registered) {
                    try { pending.push(Promise.resolve(dispose())); }
                    catch (error) { pending.push(Promise.reject(error)); }
                }
                session.models.clearMemoryCache();
                disposal = Promise.allSettled(pending).then(results => {
                    const failures = results.filter(result => result.status === "rejected");
                    if (failures.length) throw new AggregateError(failures.map(result => result.reason), "media resource teardown failed");
                });
                return disposal;
            },
        };
        this.bundle = bundle;
        try {
            await movies.controller.connect(session, lifetime.isCurrent);
            if (!lifetime.isCurrent()) await bundle.dispose();
        } catch (error) {
            if (this.bundle === bundle) this.bundle = null;
            await bundle.dispose();
            throw error;
        }
    }

    private resetResources(): Promise<void> {
        const old = this.bundle;
        this.bundle = null;
        return old?.dispose() ?? Promise.resolve();
    }

    dispose(): Promise<void> {
        if (this.disposal) return this.disposal;
        this.disposed = true;
        this.visibility.publish(false);
        window.removeEventListener("pagehide", this.pagehide);
        window.removeEventListener("pageshow", this.pageshow);
        document.removeEventListener("visibilitychange", this.visibilitychange);
        this.disposal = Promise.allSettled([
            this.session.dispose(), this.selfTestAudio?.dispose() ?? Promise.resolve(),
        ]).then(results => {
            const failures = results.filter(result => result.status === "rejected");
            if (failures.length) throw new AggregateError(failures.map(result => result.reason), "app disposal failed");
        });
        return this.disposal;
    }
}
