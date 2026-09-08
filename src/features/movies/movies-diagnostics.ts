import type { MovieCatalog } from "../../core/movies/movies.ts";
import type { MovieViewStore } from "./movie-view-store.ts";

export interface MoviesDiagnostics {
    readonly catalog: MovieCatalog | null;
    readonly selected: string | null;
    readonly search: string;
    readonly prepared: boolean;
    readonly hasIso: boolean;
    readonly sourceRequired: boolean;
    readonly cancellable: boolean;
    readonly loading: boolean;
    readonly exporting: boolean;
    readonly progress: number;
    readonly status: string;
    readonly error: boolean;
    readonly current: number;
    readonly duration: number;
    readonly playing: boolean;
    readonly caption: string | null;
    readonly captionsEnabled: boolean;
}

export function readMovieDiagnostics(view: MovieViewStore, search: string): MoviesDiagnostics {
    const snapshot = view.controller.snapshot();
    return {
        catalog: snapshot.catalog,
        selected: snapshot.entry?.name ?? null,
        search,
        prepared: snapshot.prepared,
        hasIso: snapshot.hasIso,
        sourceRequired: snapshot.sourceRequired,
        cancellable: snapshot.cancellable,
        loading: snapshot.loading,
        exporting: snapshot.exporting,
        progress: snapshot.progress,
        status: snapshot.status,
        error: snapshot.error,
        current: snapshot.current,
        duration: snapshot.duration,
        playing: snapshot.playing,
        caption: snapshot.caption,
        captionsEnabled: snapshot.captionsEnabled,
    };
}
