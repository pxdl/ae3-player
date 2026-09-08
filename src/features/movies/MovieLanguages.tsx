import type { ReactElement } from "react";
import { useStore } from "../../shared/hooks/use-store.ts";
import { useMovies } from "./use-movies.ts";
import styles from "./MovieLanguages.module.css";

export function MovieLanguages(): ReactElement | null {
    const { view, lifetime } = useMovies();
    const information = useStore(view.information);
    const entry = information.entry;
    if (!entry) return null;
    const disabled = information.loading || information.exporting;
    return (
        <div className={styles.controls} aria-label="Movie language controls">
            {entry.audioTracks.length > 1 && (
                <label className={styles.control}>
                    <span>Audio</span>
                    <select
                        value={String(information.selection?.audioTrack ?? entry.audioTracks[0]?.index ?? 0)}
                        disabled={disabled}
                        onChange={event => {
                            if (lifetime.isCurrent())
                                view.controller.setAudioTrack(Number(event.currentTarget.value));
                        }}
                    >
                        {entry.audioTracks.map(track => (
                            <option key={track.index} value={track.index}>{track.label}</option>
                        ))}
                    </select>
                </label>
            )}
            {entry.subtitleTracks.length > 1 && (
                <label className={styles.control}>
                    <span>Captions</span>
                    <select
                        value={information.selection?.subtitleId ?? ""}
                        disabled={disabled}
                        onChange={event => {
                            if (lifetime.isCurrent())
                                view.controller.setSubtitleTrack(event.currentTarget.value || null);
                        }}
                    >
                        <option value="">Off</option>
                        {entry.subtitleTracks.map(track => (
                            <option key={track.id} value={track.id}>{track.label}</option>
                        ))}
                    </select>
                </label>
            )}
        </div>
    );
}
