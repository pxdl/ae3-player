import { useMemo } from "react";
import type { ReactElement } from "react";
import { useStore } from "../../shared/hooks/use-store.ts";
import { friendlyError } from "../../core/disc/disc.ts";
import { EmptyState } from "../../shared/ui/EmptyState.tsx";
import { SourceSetup } from "../../shared/ui/SourceSetup.tsx";
import { useWorkspaceShortcuts } from "../../shared/hooks/use-workspace-shortcuts.ts";
import { filterMovieEntries } from "./movie-format.ts";
import { MovieCanvas } from "./MovieCanvas.tsx";
import { MovieExports } from "./MovieExports.tsx";
import { MovieInspector } from "./MovieInspector.tsx";
import { MovieTransport } from "./MovieTransport.tsx";
import { useMovies } from "./use-movies.ts";
import styles from "./MoviesPanel.module.css";

export function MoviesPanel(): ReactElement {
    const { view, active, search, lifetime } = useMovies();
    const controller = view.controller;
    const library = useStore(view.library);
    const information = useStore(view.information);
    const names = useMemo(
        () => filterMovieEntries(library.catalog, search).map(entry => entry.name),
        [library.catalog, search],
    );

    const move = (delta: number, mode: "preview" | "play"): boolean => {
        if (names.length === 0 || !lifetime.isCurrent()) return false;
        const selected = information.entry?.name ?? "";
        const currentIndex = names.indexOf(selected);
        const origin = currentIndex < 0 ? (delta > 0 ? -1 : 0) : currentIndex;
        const index = (origin + delta + names.length) % names.length;
        const name = names[index];
        if (!name) return false;
        controller.select(name, mode);
        return true;
    };

    useWorkspaceShortcuts(active, event => {
        if (!lifetime.isCurrent()) return;
        let handled = true;
        switch (event.key) {
        case " ":
            controller.togglePlayback();
            break;
        case "ArrowUp":
            handled = move(-1, "preview");
            break;
        case "ArrowDown":
            handled = move(1, "preview");
            break;
        case "Enter": {
            const name = information.entry?.name;
            if (name && lifetime.isCurrent()) controller.select(name, "play");
            else handled = false;
            break;
        }
        case "ArrowLeft":
            controller.seekBy(-5);
            break;
        case "ArrowRight":
            controller.seekBy(5);
            break;
        case "c":
        case "C":
            if (information.prepared && information.entry?.subtitleCues)
                controller.toggleCaptions();
            else
                handled = false;
            break;
        case "f":
        case "F": {
            const button = document.querySelector<HTMLButtonElement>("[data-movie-fullscreen]");
            if (button) button.click();
            else handled = false;
            break;
        }
        case "e":
        case "E": {
            const button = document.querySelector<HTMLButtonElement>(
                "[data-movie-export]:not(:disabled)",
            );
            if (button) button.focus({ preventScroll: true });
            else handled = false;
            break;
        }
        case "Escape":
            if (document.fullscreenElement !== null
                    && typeof document.exitFullscreen === "function") {
                void document.exitFullscreen();
            } else if (information.cancellable) {
                controller.cancel();
            } else {
                handled = false;
            }
            break;
        default:
            handled = false;
        }
        if (handled) event.preventDefault();
    });

    const attachSource = (file: File): void => {
        if (!lifetime.isCurrent()) return;
        void controller.attachIso(file).catch(cause => {
            if (lifetime.isCurrent()) controller.reportError(friendlyError(cause));
        });
    };

    return (
        <section className={styles.panel} aria-labelledby="movies-panel-title">
            <header className={styles.header}>
                <p className={styles.kicker}>Movies / inspection</p>
                <h1 id="movies-panel-title">
                    {information.entry
                        ? `${information.entry.label} / ${information.entry.name}`
                        : "FMV assets"}
                </h1>
            </header>
            {information.sourceRequired && (
                <SourceSetup
                    title={information.catalog ? "Reconnect movie source" : "Movie archive"}
                    text={information.hasIso
                        ? "The attached ISO can scan the movie archive."
                        : "Attach the same ISO to preview this movie and rebuild missing source files."}
                    needsSource
                    busy={information.loading || information.exporting}
                    onFile={attachSource}
                />
            )}
            {!information.catalog && !information.sourceRequired && !information.loading && (
                <EmptyState
                    title="Movie catalog unavailable"
                    text={information.status || "Reconnect the source ISO to scan movie assets."}
                />
            )}
            <div className={styles.workspace}>
                <MovieCanvas />
                <MovieInspector />
            </div>
            <MovieTransport />
            <MovieExports key={information.entry?.name ?? "no-movie"} />
        </section>
    );
}
