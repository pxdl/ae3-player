import { useMemo } from "react";
import type { ReactElement } from "react";
import { useStore } from "../../shared/hooks/use-store.ts";
import type { MovieEntry } from "../../core/movies/movies.ts";
import { AssetRow } from "../../shared/ui/AssetRow.tsx";
import { EmptyState } from "../../shared/ui/EmptyState.tsx";
import { SearchField } from "../../shared/ui/SearchField.tsx";
import {
    movieGroupLabel,
    movieScanLabel,
} from "../../core/movies/movie-presentation.ts";
import {
    filterMovieEntries,
    filterMovieIssues,
    formatMovieTime,
} from "./movie-format.ts";
import { useMovies } from "./use-movies.ts";
import styles from "./MoviesLibrary.module.css";

const MOVIE_GROUPS = ["opening", "story", "gameplay"] as const;

type MovieGroup = typeof MOVIE_GROUPS[number];

export function MoviesLibrary(): ReactElement {
    const { view, search, setSearch, lifetime } = useMovies();
    const library = useStore(view.library);
    const entries = useMemo(
        () => filterMovieEntries(library.catalog, search),
        [library.catalog, search],
    );
    const issues = useMemo(
        () => filterMovieIssues(library.catalog, search),
        [library.catalog, search],
    );
    const grouped = useMemo<Record<MovieGroup, readonly MovieEntry[]>>(() => ({
        opening: entries.filter(entry => entry.group === "opening"),
        story: entries.filter(entry => entry.group === "story"),
        gameplay: entries.filter(entry => entry.group === "gameplay"),
    }), [entries]);
    const selectMovie = (name: string): void => {
        if (lifetime.isCurrent()) view.controller.select(name, "play");
    };

    return (
        <aside className={styles.library} aria-labelledby="movies-library-title">
            <h2 id="movies-library-title">Movies</h2>
            <div className={styles.search}>
                <SearchField
                    label="Filter movies"
                    value={search}
                    onValueChange={setSearch}
                    placeholder="label, filename, or path"
                    disabled={library.catalog === null}
                />
            </div>
            {!library.catalog ? (
                <EmptyState
                    title="Movie catalog unavailable"
                    text="Reconnect the ISO in the tool panel to load this disc’s movies."
                />
            ) : entries.length === 0 && issues.length === 0 ? (
                <EmptyState
                    title="No matching movies"
                    text="Change the movie filter to see another part of this catalog."
                    action={search ? { label: "Clear filters", onClick: () => setSearch("") } : undefined}
                />
            ) : (
                <ul className={styles.list} aria-label="Movies">
                    {MOVIE_GROUPS.flatMap(group => {
                        const groupEntries = grouped[group];
                        if (groupEntries.length === 0) return [];
                        return [
                            <li className={styles.group} key={`group-${group}`}>
                                <h3>{movieGroupLabel(groupEntries[0]!)}</h3>
                            </li>,
                            ...groupEntries.map(entry => (
                                <AssetRow
                                    key={entry.name}
                                    id={`movie-row-${encodeURIComponent(entry.name)}`}
                                    highlighted={entry.name === library.entry?.name}
                                    disabled={library.exporting}
                                    onClick={() => selectMovie(entry.name)}
                                >
                                    <span className={styles.row}>
                                        <span className={styles.rowMain}>
                                            <strong>{entry.label}</strong>
                                            <code title={entry.movie.path}>{entry.movie.path}</code>
                                        </span>
                                        <span className={styles.rowMeta}>
                                            <span>{formatMovieTime(entry.duration)}</span>
                                            <span>{movieScanLabel(entry, false)}</span>
                                        </span>
                                    </span>
                                </AssetRow>
                            ))
                        ];
                    })}
                    {issues.length > 0 && (
                        <li className={styles.issueGroup}>
                            <h3>Unavailable on this disc</h3>
                        </li>
                    )}
                    {issues.map(issue => (
                        <li className={styles.issue} key={`issue-${issue.name}`}>
                            <strong>{issue.label}</strong>
                            <code>{issue.name}</code>
                            <span>{issue.reason}</span>
                        </li>
                    ))}
                </ul>
            )}
        </aside>
    );
}
