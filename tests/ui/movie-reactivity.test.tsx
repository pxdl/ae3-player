import { StrictMode, type ReactNode } from "react";
import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DiscSession } from "../../src/core/disc/disc.ts";
import type {
    MovieCatalog,
    MovieEntry,
    MoviePlaybackSource,
} from "../../src/core/movies/movies.ts";
import { useStore } from "../../src/shared/hooks/use-store.ts";
import {
    createMovieViewStore,
    type MovieViewStore,
} from "../../src/features/movies/movie-view-store.ts";

interface PlaybackProbe {
    readonly name: string;
    readonly duration: number;
    currentTime: number;
    state: string;
    playing: boolean;
    caption: string | null;
    emitState(state: string): void;
    emitCaption(caption: string | null): void;
}

const playbackHarness = vi.hoisted(() => ({
    instances: [] as PlaybackProbe[],
}));

vi.mock("../../src/core/movies/movie-playback.ts", () => {
    interface PlaybackEvents {
        stateChanged(state: string): void;
        captionChanged(caption: string | null): void;
        error(cause: Error): void;
    }

    class ControllablePlayback {
        readonly name: string;
        readonly duration: number;
        currentTime = 0;
        state = "idle";
        playing = false;
        caption: string | null = null;
        private readonly events: PlaybackEvents;

        constructor(source: { name: string; duration: number }, events: PlaybackEvents) {
            this.name = source.name;
            this.duration = source.duration;
            this.events = events;
            playbackHarness.instances.push(this);
        }

        attach(_canvas: HTMLCanvasElement): Promise<void> {
            return Promise.resolve();
        }

        detach(): void {}

        async play(): Promise<void> {
            this.emitState("playing");
        }

        pause(): void {
            this.playing = false;
            if (this.state === "playing")
                this.emitState("paused");
        }

        async seek(seconds: number): Promise<void> {
            this.currentTime = Math.min(Math.max(seconds, 0), this.duration);
            this.emitState("seeking");
            this.emitState("paused");
        }

        setCaptionsEnabled(_enabled: boolean): void {}

        setSubtitleTrack(_id: string | null): void {}

        dispose(): Promise<void> {
            this.playing = false;
            this.emitState("disposed");
            return Promise.resolve();
        }

        emitState(state: string): void {
            this.state = state;
            this.playing = state === "playing";
            this.events.stateChanged(state);
        }

        emitCaption(caption: string | null): void {
            this.caption = caption;
            this.events.captionChanged(caption);
        }
    }

    return { MoviePlaybackSession: ControllablePlayback };
});

interface MovieViewProbeProps {
    view: MovieViewStore;
}

function MovieViewProbe({ view }: MovieViewProbeProps): ReactNode {
    const library = useStore(view.library);
    const information = useStore(view.information);
    const transport = useStore(view.transport);
    const captions = useStore(view.captions);
    return (
        <section>
            <output data-testid="library-entry">{library.entry?.name ?? ""}</output>
            <output data-testid="progress">{information.progress}</output>
            <output data-testid="status">{information.status}</output>
            <output data-testid="transport">
                {transport.current}:{transport.playing ? "playing" : "paused"}
            </output>
            <output data-testid="caption">
                {captions.text ?? ""}:{captions.language}
            </output>
        </section>
    );
}

type PrepareMovie = (
    name: string,
    onProgress: (value: number) => void,
) => Promise<MoviePlaybackSource>;

function movieEntry(name: string): MovieEntry {
    return {
        name,
        label: name,
        group: "story",
        movie: { size: 1 } as MovieEntry["movie"],
        audioTracks: [{ index: 0, language: "eng", label: "English" }],
        subtitleTracks: [{
            id: `${name}-eng`,
            language: "eng",
            label: "English",
        } as MovieEntry["subtitleTracks"][number]],
        sourceBytes: 1,
        subtitleBytes: 0,
        subtitleCues: 1,
        subtitleEnd: 1,
        header: {} as MovieEntry["header"],
        video: {} as MovieEntry["video"],
        duration: 10,
        sourceFingerprints: [],
    };
}

function preparedMovie(name: string): MoviePlaybackSource {
    return {
        name,
        video: new Uint8Array([1]),
        wav: new Uint8Array([1]),
        subtitleTracks: [],
        subtitleId: null,
        videoInfo: {} as MoviePlaybackSource["videoInfo"],
        seekIndex: {} as MoviePlaybackSource["seekIndex"],
        duration: 10,
        cache: { sourceBytes: 1, exportBytes: 0, totalBytes: 1 },
    };
}

function movieSession(entries: readonly MovieEntry[], prepare: PrepareMovie): DiscSession {
    const catalog: MovieCatalog = {
        v: 4,
        sourceKey: "ui-test-disc",
        entries,
        issues: [],
    };
    return {
        movies: {
            async catalog(): Promise<MovieCatalog> {
                return catalog;
            },
            hasIso(): boolean {
                return true;
            },
            async cacheInfo(): Promise<{
                sourceBytes: number;
                exportBytes: number;
                totalBytes: number;
            }> {
                return { sourceBytes: 1, exportBytes: 0, totalBytes: 1 };
            },
            prepare(name: string, onProgress: (value: number) => void): Promise<MoviePlaybackSource> {
                return prepare(name, onProgress);
            },
        },
    } as unknown as DiscSession;
}

async function flushPromises(turns = 8): Promise<void> {
    await act(async () => {
        for (let turn = 0; turn < turns; turn++)
            await Promise.resolve();
    });
}

function createView(): MovieViewStore {
    return createMovieViewStore({
        pauseOtherMedia: vi.fn(),
        deliver: vi.fn(),
    });
}

afterEach(() => {
    vi.useRealTimers();
    playbackHarness.instances.length = 0;
});

describe("movie view-store reactivity", () => {
    it("publishes preparation, caption, and transport changes without rebuilding catalog views", async () => {
        const entry = movieEntry("movie-a");
        const prepared = Promise.withResolvers<MoviePlaybackSource>();
        const view = createView();
        const session = movieSession([entry], async (name, onProgress) => {
            onProgress(0.35);
            return prepared.promise;
        });

        try {
            await view.controller.connect(session);
            view.controller.setActive(true);
            await flushPromises();
            expect(view.information.getSnapshot().progress).toBe(0.35);
            expect(view.information.getSnapshot().loading).toBe(true);

            prepared.resolve(preparedMovie(entry.name));
            await flushPromises();
            const playback = playbackHarness.instances[0]!;
            const initialLibrary = view.library.getSnapshot();
            const initialInformation = view.information.getSnapshot();
            render(
                <StrictMode>
                    <MovieViewProbe view={view} />
                </StrictMode>,
            );

            act(() => playback.emitCaption("A line from the movie."));
            expect(screen.getByTestId("caption")).toHaveTextContent("A line from the movie.:eng");
            expect(view.library.getSnapshot()).toBe(initialLibrary);
            expect(view.information.getSnapshot()).toBe(initialInformation);

            vi.useFakeTimers();
            view.setClockActive(true);
            act(() => playback.emitState("playing"));
            const playingLibrary = view.library.getSnapshot();
            const playingInformation = view.information.getSnapshot();
            playback.currentTime = 4;
            act(() => { vi.advanceTimersByTime(100); });
            expect(screen.getByTestId("transport")).toHaveTextContent("4:playing");
            expect(view.library.getSnapshot()).toBe(playingLibrary);
            expect(view.information.getSnapshot()).toBe(playingInformation);

            act(() => playback.emitState("paused"));
            playback.currentTime = 7;
            act(() => { vi.advanceTimersByTime(100); });
            expect(view.transport.getSnapshot().current).toBe(4);
        } finally {
            prepared.resolve(preparedMovie(entry.name));
            await view.dispose();
        }
    });

    it("ignores callbacks from a disposed playback after a new selection is installed", async () => {
        const first = movieEntry("movie-a");
        const second = movieEntry("movie-b");
        const view = createView();
        const session = movieSession([first, second], async (name, onProgress) => {
            onProgress(0.5);
            return preparedMovie(name);
        });

        try {
            await view.controller.connect(session);
            view.controller.setActive(true);
            await flushPromises();
            const oldPlayback = playbackHarness.instances[0]!;
            const oldPlaybackId = view.controller.snapshot().playbackId;
            expect(oldPlaybackId).not.toBeNull();

            act(() => view.controller.select(second.name, "preview"));
            await flushPromises();
            const current = view.controller.snapshot();
            const newPlayback = playbackHarness.instances[1]!;
            const stableLibrary = view.library.getSnapshot();
            const stableCaptions = view.captions.getSnapshot();
            const newPlaybackId = current.playbackId;

            expect(current.entry?.name).toBe(second.name);
            expect(newPlaybackId).toBeGreaterThan(oldPlaybackId ?? -1);

            act(() => {
                oldPlayback.emitCaption("stale caption");
                oldPlayback.emitState("playing");
            });

            expect(view.controller.snapshot().entry?.name).toBe(second.name);
            expect(view.library.getSnapshot()).toBe(stableLibrary);
            expect(view.captions.getSnapshot()).toBe(stableCaptions);
            expect(view.controller.snapshot().playbackId).toBe(newPlaybackId);
            expect(newPlayback.name).toBe(second.name);
        } finally {
            await view.dispose();
        }
    });
});
