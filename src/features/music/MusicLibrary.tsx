import { useRef } from "react";
import type { KeyboardEvent, ReactElement } from "react";
import { AssetRow } from "../../shared/ui/AssetRow.tsx";
import { EmptyState } from "../../shared/ui/EmptyState.tsx";
import { useWorkspaceShortcuts } from "../../shared/hooks/use-workspace-shortcuts.ts";
import { formatTime } from "./music-controller.ts";
import { useMusic, useMusicStructural } from "./use-music.ts";
import styles from "./MusicLibrary.module.css";

export function MusicLibrary(): ReactElement {
    const { active, controller } = useMusic();
    const snapshot = useMusicStructural();
    const rows = useRef<Array<HTMLButtonElement | null>>([]);

    useWorkspaceShortcuts(active, event => {
        switch (event.key) {
        case "ArrowUp":
            controller.select(controller.selected - 1);
            event.preventDefault();
            break;
        case "ArrowDown":
            controller.select(controller.selected + 1);
            event.preventDefault();
            break;
        case " ":
            controller.togglePlay();
            event.preventDefault();
            break;
        case "Enter":
            controller.selectAndPlay(controller.selected);
            event.preventDefault();
            break;
        case "l": case "L":
            controller.toggleLoop();
            event.preventDefault();
            break;
        case "t": case "T":
            controller.toggleTiming();
            event.preventDefault();
            break;
        case "g": case "G":
            controller.toggleKernel();
            event.preventDefault();
            break;
        case "r": case "R":
            controller.setReverb(controller.currentConfig.revDepth > 0 ? 0 : 30);
            event.preventDefault();
            break;
        case ",":
            controller.setReverb(controller.currentConfig.revDepth - 2);
            event.preventDefault();
            break;
        case ".":
            controller.setReverb(controller.currentConfig.revDepth + 2);
            event.preventDefault();
            break;
        case "-":
            controller.setVolume(controller.currentConfig.songvol - 1, false);
            event.preventDefault();
            break;
        case "=":
            controller.setVolume(controller.currentConfig.songvol + 1, false);
            event.preventDefault();
            break;
        case "a": case "A":
            controller.restoreAuthored();
            event.preventDefault();
            break;
        case "d": case "D":
            controller.toggleDuck();
            event.preventDefault();
            break;
        case "z": case "Z":
            controller.zoomIn();
            event.preventDefault();
            break;
        case "x": case "X":
            controller.zoomOut();
            event.preventDefault();
            break;
        case "e": case "E":
            void controller.exportWav("current", 2);
            event.preventDefault();
            break;
        default:
            break;
        }
    });

    if (snapshot.songs.length === 0) {
        return <EmptyState title="No sequenced music" text="This disc has no BGM entries to play." />;
    }

    return (
        <ul className={styles.list} aria-label="BGM songs">
            {snapshot.songs.map((song, index) => {
                const duration = snapshot.durations[index];
                const label = Number.isFinite(duration) ? formatTime(duration) : "—";
                const highlighted = index === snapshot.selectedIndex;
                const playing = index === snapshot.playingIndex;
                return (
                    <AssetRow
                        key={`${song.name}-${song.mid}`}
                        buttonRef={button => { rows.current[index] = button; }}
                        highlighted={highlighted}
                        playing={playing}
                        disabled={snapshot.synthLoading || snapshot.loadingIndex >= 0}
                        onClick={() => controller.selectAndPlay(index)}
                        onKeyDown={(event: KeyboardEvent<HTMLButtonElement>) => {
                            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
                            event.preventDefault();
                            const next = event.key === "ArrowUp" ? index - 1 : index + 1;
                            const clamped = Math.min(Math.max(next, 0), snapshot.songs.length - 1);
                            controller.select(clamped);
                            rows.current[clamped]?.focus();
                        }}
                    >
                        <span className={styles.song}>
                            <span className={styles.title}>{song.name}</span>
                            <span className={styles.duration}>{label}</span>
                        </span>
                    </AssetRow>
                );
            })}
        </ul>
    );
}
