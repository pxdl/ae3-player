import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MovieController } from "../../src/core/movies/movie-controller.ts";
import type { MovieCatalog, MovieEntry } from "../../src/core/movies/movies.ts";
import type {
    MovieCaptionsSnapshot,
    MovieInformationSnapshot,
    MovieLibrarySnapshot,
    MovieTransportSnapshot,
    MovieViewStore,
} from "../../src/features/movies/movie-view-store.ts";
import { MoviesLibrary } from "../../src/features/movies/MoviesLibrary.tsx";
import { MoviesPanel } from "../../src/features/movies/MoviesPanel.tsx";
import { MoviesProvider } from "../../src/features/movies/MoviesProvider.tsx";
import type { ResourceLifetime } from "../../src/shared/lib/resource-lifetime.ts";
import { createSnapshotStore } from "../../src/shared/lib/snapshot-store.ts";
import type { SnapshotStore } from "../../src/shared/lib/snapshot-store.ts";

interface MovieSpy {
    (...args: unknown[]): unknown;
}
interface MovieHarness {
    readonly view: MovieViewStore;
    readonly transport: SnapshotStore<MovieTransportSnapshot>;
    readonly captions: SnapshotStore<MovieCaptionsSnapshot>;
    readonly controller: {
        readonly attach: MovieSpy;
        readonly removeCached: MovieSpy;
    };
}

function movieEntry(): MovieEntry {
    return {
        name: "new_scene01",
        label: "Scene 01",
        group: "story",
        movie: {
            name: "new_scene01.str",
            path: "movies/new_scene01.str",
            sector: 4,
            size: 128,
        } as MovieEntry["movie"],
        audioTracks: [{ index: 0, language: "eng", label: "English" }],
        subtitleTracks: [],
        sourceBytes: 128,
        subtitleBytes: 0,
        subtitleCues: 0,
        subtitleEnd: null,
        header: {
            fields: 2,
            fieldRate: 29.97,
            groups: 1,
            sampleRate: 44_100,
            channels: 2,
            interleave: 2,
            audioBlock: 16,
            preload: 32,
            audioBytes: 64,
        } as MovieEntry["header"],
        video: {
            width: 320,
            height: 240,
            frameRate: 29.97,
            fieldOrder: "progressive",
            sampleAspect: [1, 1],
            displayAspect: [4, 3],
        } as MovieEntry["video"],
        duration: 10,
        sourceFingerprints: [],
    };
}

function createHarness(): MovieHarness {
    const entry = movieEntry();
    const catalog: MovieCatalog = {
        v: 4,
        sourceKey: "movies-test",
        entries: [entry],
        issues: [],
    };
    const library = createSnapshotStore<MovieLibrarySnapshot>({
        catalog,
        entry,
        exporting: false,
    });
    const information = createSnapshotStore<MovieInformationSnapshot>({
        active: true,
        catalog,
        entry,
        cache: { sourceBytes: 128, exportBytes: 0, totalBytes: 128 },
        prepared: true,
        playbackId: 1,
        hasIso: true,
        sourceRequired: false,
        cancellable: false,
        loading: false,
        exporting: false,
        progress: 1,
        status: "Ready.",
        error: false,
        duration: 10,
        captionsEnabled: true,
        selection: { audioTrack: 0, subtitleId: null },
    });
    const transport = createSnapshotStore<MovieTransportSnapshot>({
        current: 0,
        duration: 10,
        playing: false,
        loading: false,
    });
    const captions = createSnapshotStore<MovieCaptionsSnapshot>({
        text: null,
        enabled: true,
        language: "",
    });
    const attach = vi.fn();
    const removeCached = vi.fn();
    const controller = {
        attach,
        removeCached,
        setActive: vi.fn(),
        togglePlayback: vi.fn(),
        seek: vi.fn(),
        seekBy: vi.fn(),
        toggleCaptions: vi.fn(),
        setAudioTrack: vi.fn(),
        setSubtitleTrack: vi.fn(),
        startExport: vi.fn(),
        cancel: vi.fn(),
        reportError: vi.fn(),
        snapshot: vi.fn(),
    } as unknown as MovieController;
    const view = {
        controller,
        library,
        information,
        transport,
        captions,
        setClockActive: vi.fn(),
        dispose: vi.fn(async () => {}),
    } as unknown as MovieViewStore;
    return { view, transport, captions, controller: { attach, removeCached } };
}

function renderMovies(harness: MovieHarness) {
    const lifetime: ResourceLifetime = {
        isCurrent: () => true,
        register: () => () => {},
    };
    return render(
        <MoviesProvider view={harness.view} active lifetime={lifetime}>
            <MoviesLibrary />
            <MoviesPanel />
        </MoviesProvider>,
    );
}

afterEach(() => {
    vi.restoreAllMocks();
});

describe("movie interactions", () => {
    it("keeps search focus, selection, and the attached canvas across caption and transport updates", () => {
        const harness = createHarness();
        renderMovies(harness);
        const search = screen.getByRole("searchbox", { name: "Filter movies" });
        const canvas = screen.getByLabelText("Scene 01");
        const row = screen.getByRole("button", { name: /Scene 01/ });
        search.focus();

        act(() => {
            harness.captions.publish({ text: "A caption", enabled: true, language: "eng" });
            harness.transport.publish({ current: 4, duration: 10, playing: true, loading: false });
        });

        expect(search).toHaveFocus();
        expect(row).toHaveAttribute("aria-current", "true");
        expect(screen.getByText("A caption")).toBeInTheDocument();
        expect(screen.getByLabelText("Scene 01")).toBe(canvas);
        expect(harness.controller.attach).toHaveBeenCalledWith(canvas);
    });

    it("cancelling cached-movie removal leaves the selected movie and cache action intact", () => {
        const previousShowModal = Object.getOwnPropertyDescriptor(
            HTMLDialogElement.prototype,
            "showModal",
        );
        const previousClose = Object.getOwnPropertyDescriptor(
            HTMLDialogElement.prototype,
            "close",
        );
        Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
            configurable: true,
            value: function showModal(this: HTMLDialogElement): void {
                this.setAttribute("open", "");
            },
        });
        Object.defineProperty(HTMLDialogElement.prototype, "close", {
            configurable: true,
            value: function close(this: HTMLDialogElement): void {
                this.removeAttribute("open");
            },
        });
        try {
            const harness = createHarness();
            renderMovies(harness);
            const selected = screen.getByRole("button", { name: /Scene 01/ });
            fireEvent.click(screen.getByRole("button", { name: /Remove .* local cache/ }));
            expect(screen.getByRole("dialog")).toHaveAttribute("open");
            fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

            expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
            expect(selected).toHaveAttribute("aria-current", "true");
            expect(harness.controller.removeCached).not.toHaveBeenCalled();
        } finally {
            if (previousShowModal)
                Object.defineProperty(HTMLDialogElement.prototype, "showModal", previousShowModal);
            else
                Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
            if (previousClose)
                Object.defineProperty(HTMLDialogElement.prototype, "close", previousClose);
            else
                Reflect.deleteProperty(HTMLDialogElement.prototype, "close");
        }
    });
});
