import { useState } from "react";
import type { ReactElement } from "react";
import { ActionPopover } from "../../shared/ui/ActionPopover.tsx";
import { Button } from "../../shared/ui/Button.tsx";
import { useMusic, useMusicStructural } from "./use-music.ts";
import styles from "./MusicExports.module.css";

export function MusicExports(): ReactElement {
    const { controller } = useMusic();
    const structural = useMusicStructural();
    const [loopCount, setLoopCount] = useState(2);
    const disabled = structural.playingIndex < 0 || structural.loadingIndex >= 0;
    const busy = structural.exportBusy;

    return (
        <div className={styles.exports} aria-label="BGM exports">
            <ActionPopover label={busy ? "Exporting…" : "Export WAV"} disabled={disabled || busy}>
                <div className={styles.menu}>
                    <Button
                        className={styles.menuButton}
                        disabled={disabled || busy}
                        onClick={() => void controller.exportWav("current", loopCount)}
                    >
                        Current settings
                    </Button>
                    <Button
                        className={styles.menuButton}
                        disabled={disabled || busy}
                        onClick={() => void controller.exportWav("authored", loopCount)}
                    >
                        Authored original
                    </Button>
                    <div className={styles.loopRow}>
                        <Button
                            className={styles.menuButton}
                            disabled={disabled || busy}
                            onClick={() => void controller.exportWav("loop", loopCount)}
                        >
                            Loop ×{loopCount}
                        </Button>
                        <Button
                            aria-label="Decrease loop count"
                            className={styles.step}
                            disabled={disabled || busy || loopCount <= 2}
                            onClick={() => setLoopCount(value => Math.max(2, value - 1))}
                        >
                            −
                        </Button>
                        <Button
                            aria-label="Increase loop count"
                            className={styles.step}
                            disabled={disabled || busy || loopCount >= 99}
                            onClick={() => setLoopCount(value => Math.min(99, value + 1))}
                        >
                            +
                        </Button>
                    </div>
                </div>
            </ActionPopover>
            <Button disabled={disabled} onClick={() => void controller.exportMidi()}>
                Export MIDI
            </Button>
            <ActionPopover label="Export bank" disabled={disabled || busy}>
                <div className={styles.menu}>
                    <Button className={styles.menuButton} disabled={disabled || busy}
                        onClick={() => void controller.exportBank()}>
                        Raw .hd/.bd pair
                    </Button>
                    <Button className={styles.menuButton} disabled={disabled || busy}
                        onClick={() => void controller.exportKit()}>
                        Decoded samples
                    </Button>
                </div>
            </ActionPopover>
        </div>
    );
}
