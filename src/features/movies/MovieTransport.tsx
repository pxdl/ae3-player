import { useMemo, useState } from "react";
import type { ReactElement } from "react";
import { useStore } from "../../shared/hooks/use-store.ts";
import { Button } from "../../shared/ui/Button.tsx";
import { Icon } from "../../shared/ui/Icons.tsx";
import { IconButton } from "../../shared/ui/IconButton.tsx";
import { SeekSlider } from "../../shared/ui/SeekSlider.tsx";
import { filterMovieEntries, formatMovieTime } from "./movie-format.ts";
import { useMovies } from "./use-movies.ts";
import styles from "./MovieTransport.module.css";

export function MovieTransport(): ReactElement {
    const { view, active, search, lifetime } = useMovies();
    const controller = view.controller;
    const transport = useStore(view.transport);
    const information = useStore(view.information);
    const library = useStore(view.library);
    const [seekDraft, setSeekDraft] = useState<number | null>(null);
    const names = useMemo(
        () => filterMovieEntries(library.catalog, search).map(entry => entry.name),
        [library.catalog, search],
    );
    const duration = Math.max(transport.duration, 0);
    const current = Math.min(Math.max(transport.current, 0), duration || 0);
    const displayed = seekDraft === null
        ? current
        : Math.min(Math.max(seekDraft, 0), duration || 0);
    const hasEntry = information.entry !== null;
    const navigationDisabled = names.length === 0 || information.exporting;
    const move = (delta: number): void => {
        if (!lifetime.isCurrent() || names.length === 0) return;
        const selected = information.entry?.name ?? "";
        const currentIndex = names.indexOf(selected);
        const origin = currentIndex < 0 ? (delta > 0 ? -1 : 0) : currentIndex;
        const index = (origin + delta + names.length) % names.length;
        const name = names[index];
        if (name) controller.select(name, "play");
    };
    const commitSeek = (value: number): void => {
        setSeekDraft(null);
        if (!lifetime.isCurrent() || duration <= 0) return;
        controller.seek(value / duration);
    };

    return (
        <section className={styles.transport} aria-label="Movie transport">
            <div className={styles.buttons}>
                <IconButton
                    aria-label="Previous movie"
                    disabled={navigationDisabled}
                    onClick={() => move(-1)}
                >
                    <Icon name="previous" size={18} />
                </IconButton>
                <Button
                    className={styles.play}
                    aria-label={transport.playing ? "Pause selected movie" : "Play selected movie"}
                    aria-busy={transport.loading || undefined}
                    disabled={!hasEntry || information.exporting || !active}
                    onClick={() => {
                        if (lifetime.isCurrent()) controller.togglePlayback();
                    }}
                >
                    <Icon name={transport.playing ? "pause" : "play"} size={18} />
                    <span>{transport.playing ? "Pause" : "Play"}</span>
                </Button>
                <IconButton
                    aria-label="Next movie"
                    disabled={navigationDisabled}
                    onClick={() => move(1)}
                >
                    <Icon name="next" size={18} />
                </IconButton>
            </div>
            <div className={styles.details}>
                <strong className={styles.title}>{information.entry?.label ?? "No movie selected"}</strong>
                <span className={styles.status}>
                    {information.status || "Choose a movie to preview."}
                </span>
                {(information.loading || information.exporting) && (
                    <div className={styles.progress}>
                        <progress
                            max={1}
                            value={information.progress}
                            aria-label="Movie operation progress"
                        />
                        <span>{Math.round(information.progress * 100)}%</span>
                    </div>
                )}
                {information.cancellable && (
                    <Button
                        variant="danger"
                        className={styles.cancel}
                        onClick={() => {
                            if (lifetime.isCurrent()) controller.cancel();
                        }}
                    >
                        Cancel
                    </Button>
                )}
            </div>
            <div className={styles.time}>
                <SeekSlider
                    label="Movie position"
                    value={displayed}
                    max={duration || 1}
                    disabled={!hasEntry || duration <= 0 || !active}
                    valueText={`${formatMovieTime(displayed)} of ${formatMovieTime(duration)}`}
                    onValueChange={setSeekDraft}
                    onCommit={commitSeek}
                />
                <span aria-hidden="true">{formatMovieTime(displayed)} / {formatMovieTime(duration)}</span>
            </div>
        </section>
    );
}
