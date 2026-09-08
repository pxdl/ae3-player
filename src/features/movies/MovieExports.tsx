import { useRef, useState } from "react";
import type { ReactElement } from "react";
import { useStore } from "../../shared/hooks/use-store.ts";
import { Button } from "../../shared/ui/Button.tsx";
import { Dialog } from "../../shared/ui/Dialog.tsx";
import type { MovieExportKind } from "../../core/movies/movies.ts";
import { formatMovieBytes } from "../../core/movies/movie-presentation.ts";
import { movieCanEncodeMp4, movieMp4Detail } from "./movie-format.ts";
import { useMovies } from "./use-movies.ts";
import styles from "./MovieExports.module.css";

interface ExportOption {
    readonly kind: MovieExportKind;
    readonly title: string;
    readonly detail: string;
}

const EXPORT_OPTIONS: readonly ExportOption[] = [
    { kind: "original", title: "Original ZIP", detail: ".str / .bin / .sbt · byte-exact" },
    { kind: "masters", title: "Masters ZIP", detail: "MPEG-2 / PCM WAV / SRT" },
    { kind: "mkv", title: "Lossless MKV", detail: "Original video / lossless PCM" },
    { kind: "mp4", title: "Fast MP4", detail: "H.264 / AAC · browser encode" },
];

export function MovieExports(): ReactElement {
    const { view, lifetime } = useMovies();
    const controller = view.controller;
    const information = useStore(view.information);
    const [includeCaptions, setIncludeCaptions] = useState(
        information.selection?.subtitleId != null,
    );
    const [removeOpen, setRemoveOpen] = useState(false);
    const cancelRef = useRef<HTMLButtonElement>(null);
    const removeTarget = useRef<string | null>(null);
    const entry = information.entry;
    const busy = information.loading || information.exporting;
    const canExport = entry !== null && !busy;
    const canMp4 = movieCanEncodeMp4();

    const startExport = (kind: MovieExportKind): void => {
        if (!canExport || !lifetime.isCurrent()) return;
        if (kind === "mp4" && !canMp4) return;
        controller.startExport(kind, includeCaptions);
    };
    const openRemoveDialog = (): void => {
        if (!entry || !information.cache?.totalBytes || busy || !lifetime.isCurrent()) return;
        removeTarget.current = entry.name;
        setRemoveOpen(true);
    };
    const removeCache = (): void => {
        if (!lifetime.isCurrent()
                || removeTarget.current !== entry?.name
                || !entry
                || !information.cache?.totalBytes
                || busy) {
            setRemoveOpen(false);
            return;
        }
        setRemoveOpen(false);
        controller.removeCached();
    };

    return (
        <>
            <section className={styles.exports} aria-labelledby="movie-export-title">
                <header className={styles.header}>
                    <div>
                        <p className={styles.kicker}>Local exports</p>
                        <h2 id="movie-export-title">Export formats</h2>
                    </div>
                    <label className={styles.captionOption}>
                        <input
                            type="checkbox"
                            checked={includeCaptions}
                            disabled={!entry || !entry.subtitleTracks.length
                                || information.selection?.subtitleId == null || busy}
                            onChange={event => setIncludeCaptions(event.currentTarget.checked)}
                        />
                        <span>Include available captions</span>
                    </label>
                </header>
                <p className={styles.captionHint}>Caption selection applies to converted video exports.</p>
                <div className={styles.grid}>
                    {EXPORT_OPTIONS.map(option => {
                        const unsupported = option.kind === "mp4" && !canMp4;
                        return (
                            <Button
                                key={option.kind}
                                className={styles.option}
                                data-movie-export={option.kind}
                                disabled={!canExport || unsupported}
                                onClick={() => startExport(option.kind)}
                                title={unsupported
                                    ? "This browser does not provide the video and audio encoders required for MP4 export."
                                    : undefined}
                            >
                                <strong>{option.title}</strong>
                                <span>{unsupported
                                    ? "Browser encoders unavailable"
                                    : option.kind === "mp4"
                                        ? movieMp4Detail(entry)
                                        : option.detail}</span>
                            </Button>
                        );
                    })}
                </div>
                <div className={styles.cacheActions}>
                    <Button
                        variant="danger"
                        disabled={!entry || !information.cache?.totalBytes || busy}
                        onClick={openRemoveDialog}
                    >
                        {information.cache?.totalBytes
                            ? `Remove ${formatMovieBytes(information.cache.totalBytes)} local cache`
                            : "Remove local cache"}
                    </Button>
                </div>
            </section>
            <Dialog
                open={removeOpen}
                title="Remove cached movie?"
                onClose={() => setRemoveOpen(false)}
                initialFocusRef={cancelRef}
            >
                <p>
                    Remove this movie’s cached files from this browser? The same ISO may be needed again.
                </p>
                <div className={styles.dialogActions}>
                    <Button ref={cancelRef} onClick={() => setRemoveOpen(false)}>Cancel</Button>
                    <Button variant="danger" onClick={removeCache}>Remove cached movie</Button>
                </div>
            </Dialog>
        </>
    );
}
