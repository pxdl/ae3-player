import {
    MovieController,
    type MovieControllerHooks,
    type MovieControllerSnapshot,
} from "../../core/movies/movie-controller.ts";
import {
    createSnapshotStore,
    type ReadableStore,
} from "../../shared/lib/snapshot-store.ts";

export type MovieLibrarySnapshot = Pick<
    MovieControllerSnapshot,
    "catalog" | "entry" | "exporting"
>;

export type MovieInformationSnapshot = Omit<
    MovieControllerSnapshot,
    "revision" | "current" | "caption" | "playing"
>;

export type MovieTransportSnapshot = Pick<
    MovieControllerSnapshot,
    "current" | "duration" | "playing" | "loading"
>;

export interface MovieCaptionsSnapshot {
    readonly text: string | null;
    readonly enabled: boolean;
    readonly language: string;
}

export interface MovieViewStore {
    readonly controller: MovieController;
    readonly library: ReadableStore<MovieLibrarySnapshot>;
    readonly information: ReadableStore<MovieInformationSnapshot>;
    readonly transport: ReadableStore<MovieTransportSnapshot>;
    readonly captions: ReadableStore<MovieCaptionsSnapshot>;
    setClockActive(active: boolean): void;
    dispose(): Promise<void>;
}

export function createMovieViewStore(
    hooks: Omit<MovieControllerHooks, "changed">,
): MovieViewStore {
    let update: (() => void) | null = null;
    let disposed = false;
    let clockActive = false;
    let clockTimer: number | null = null;
    let disposeTask: Promise<void> | null = null;

    const controller = new MovieController({
        ...hooks,
        changed: () => {
            if (!disposed)
                update?.();
        },
    });
    const initial = controller.snapshot();
    let librarySnapshot = toLibrarySnapshot(initial);
    let informationSnapshot = toInformationSnapshot(initial);
    let transportSnapshot = toTransportSnapshot(initial);
    let captionsSnapshot = toCaptionsSnapshot(initial);

    const library = createSnapshotStore(librarySnapshot);
    const information = createSnapshotStore(informationSnapshot);
    const transport = createSnapshotStore(transportSnapshot);
    const captions = createSnapshotStore(captionsSnapshot);

    const stopClock = (): void => {
        if (clockTimer === null)
            return;
        clearInterval(clockTimer);
        clockTimer = null;
    };

    const startClock = (): void => {
        if (disposed || !clockActive || clockTimer !== null)
            return;
        clockTimer = setInterval(() => {
            if (disposed || !clockActive) {
                stopClock();
                return;
            }
            update?.();
        }, 100);
    };

    const syncClock = (snapshot: MovieControllerSnapshot): void => {
        if (clockActive && snapshot.playing)
            startClock();
        else
            stopClock();
    };

    update = (): void => {
        if (disposed)
            return;
        const snapshot = controller.snapshot();

        if (!sameLibrary(librarySnapshot, snapshot)) {
            const nextLibrary = toLibrarySnapshot(snapshot);
            librarySnapshot = nextLibrary;
            library.publish(nextLibrary);
        }

        if (!sameInformation(informationSnapshot, snapshot)) {
            const nextInformation = toInformationSnapshot(snapshot);
            informationSnapshot = nextInformation;
            information.publish(nextInformation);
        }

        if (!sameTransport(transportSnapshot, snapshot)) {
            const nextTransport = toTransportSnapshot(snapshot);
            transportSnapshot = nextTransport;
            transport.publish(nextTransport);
        }

        const language = captionLanguage(snapshot);
        if (!sameCaptions(captionsSnapshot, snapshot, language)) {
            const nextCaptions = {
                text: snapshot.caption,
                enabled: snapshot.captionsEnabled,
                language,
            };
            captionsSnapshot = nextCaptions;
            captions.publish(nextCaptions);
        }

        syncClock(snapshot);
    };

    return {
        controller,
        library,
        information,
        transport,
        captions,
        setClockActive(active: boolean): void {
            if (disposed)
                return;
            clockActive = active;
            if (!active)
                stopClock();
            update?.();
        },
        dispose(): Promise<void> {
            if (disposeTask !== null)
                return disposeTask;
            disposed = true;
            clockActive = false;
            stopClock();
            disposeTask = controller.dispose();
            return disposeTask;
        },
    };
}

function toLibrarySnapshot(snapshot: MovieControllerSnapshot): MovieLibrarySnapshot {
    return {
        catalog: snapshot.catalog,
        entry: snapshot.entry,
        exporting: snapshot.exporting,
    };
}

function toInformationSnapshot(
    snapshot: MovieControllerSnapshot,
): MovieInformationSnapshot {
    return {
        active: snapshot.active,
        catalog: snapshot.catalog,
        entry: snapshot.entry,
        cache: snapshot.cache,
        prepared: snapshot.prepared,
        playbackId: snapshot.playbackId,
        hasIso: snapshot.hasIso,
        sourceRequired: snapshot.sourceRequired,
        cancellable: snapshot.cancellable,
        loading: snapshot.loading,
        exporting: snapshot.exporting,
        progress: snapshot.progress,
        status: snapshot.status,
        error: snapshot.error,
        duration: snapshot.duration,
        captionsEnabled: snapshot.captionsEnabled,
        selection: snapshot.selection,
    };
}

function toTransportSnapshot(snapshot: MovieControllerSnapshot): MovieTransportSnapshot {
    return {
        current: snapshot.current,
        duration: snapshot.duration,
        playing: snapshot.playing,
        loading: snapshot.loading,
    };
}

function toCaptionsSnapshot(snapshot: MovieControllerSnapshot): MovieCaptionsSnapshot {
    return {
        text: snapshot.caption,
        enabled: snapshot.captionsEnabled,
        language: captionLanguage(snapshot),
    };
}

function captionLanguage(snapshot: MovieControllerSnapshot): string {
    const subtitleId = snapshot.selection?.subtitleId;
    const track = subtitleId === null || subtitleId === undefined
        ? undefined
        : snapshot.entry?.subtitleTracks.find(candidate => candidate.id === subtitleId);
    return track?.language ?? "";
}

function sameLibrary(
    first: MovieLibrarySnapshot,
    second: MovieControllerSnapshot,
): boolean {
    return first.catalog === second.catalog
        && first.entry === second.entry
        && first.exporting === second.exporting;
}

function sameInformation(
    first: MovieInformationSnapshot,
    second: MovieControllerSnapshot,
): boolean {
    return first.active === second.active
        && first.catalog === second.catalog
        && first.entry === second.entry
        && first.cache === second.cache
        && first.prepared === second.prepared
        && first.playbackId === second.playbackId
        && first.hasIso === second.hasIso
        && first.sourceRequired === second.sourceRequired
        && first.cancellable === second.cancellable
        && first.loading === second.loading
        && first.exporting === second.exporting
        && first.progress === second.progress
        && first.status === second.status
        && first.error === second.error
        && first.duration === second.duration
        && first.captionsEnabled === second.captionsEnabled
        && first.selection === second.selection;
}

function sameTransport(
    first: MovieTransportSnapshot,
    second: MovieControllerSnapshot,
): boolean {
    return first.current === second.current
        && first.duration === second.duration
        && first.playing === second.playing
        && first.loading === second.loading;
}

function sameCaptions(
    first: MovieCaptionsSnapshot,
    second: MovieControllerSnapshot,
    language: string,
): boolean {
    return first.text === second.caption
        && first.enabled === second.captionsEnabled
        && first.language === language;
}
