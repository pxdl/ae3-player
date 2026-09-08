import { useEffect, useState, type ReactElement } from "react";
import { Button } from "../../shared/ui/Button.tsx";
import { SeekSlider } from "../../shared/ui/SeekSlider.tsx";
import { useModels } from "./use-models.ts";
import styles from "./Models.module.css";

interface AnimationReadout {
    current: number;
    duration: number;
    playing: boolean;
}

export function AnimationControls(): ReactElement {
    const {
        active,
        sceneMetadata,
        viewport,
        clipIndex,
        viewportRevision,
        selectClip,
        setPlaying,
        seek,
    } = useModels();
    const [readout, setReadout] = useState<AnimationReadout>(() =>
        viewport?.animationState() ?? { current: 0, duration: 0, playing: false });
    const [draft, setDraft] = useState<number | null>(null);
    const current = Math.min(draft ?? readout.current, readout.duration);

    useEffect(() => {
        if (!active || !viewport) return;
        const timer = window.setInterval(
            () => setReadout(viewport.animationState()),
            100,
        );
        return () => window.clearInterval(timer);
    }, [active, viewport, viewportRevision]);

    const hasAnimation = Boolean(sceneMetadata && sceneMetadata.clips.length > 0 && viewport);
    return (
        <section className={styles.tools} aria-labelledby="model-animation-heading">
            <h2 className={styles.sectionHeading} id="model-animation-heading">Animation</h2>
            <div className={styles.toolRow}>
                <label className={styles.controlLabel}>
                    Clip
                    <select
                        className={styles.select}
                        aria-label="Animation clip"
                        disabled={!hasAnimation}
                        value={hasAnimation ? String(clipIndex) : "-1"}
                        onChange={event => selectClip(Number(event.currentTarget.value))}
                    >
                        <option value="-1">Bind pose</option>
                        {sceneMetadata?.clips.map((clip, index) => (
                            <option key={`${clip.name}-${index}`} value={index}>{clip.name}</option>
                        ))}
                    </select>
                </label>
                <Button
                    className={styles.button}
                    disabled={!hasAnimation}
                    onClick={() => setPlaying(!readout.playing)}
                >
                    {readout.playing ? "Pause" : "Play"}
                </Button>
            </div>
            <SeekSlider
                label="Animation time"
                value={current}
                min={0}
                max={Math.max(0, readout.duration)}
                step={Math.max(1 / 300, readout.duration / 1000)}
                disabled={!hasAnimation || readout.duration <= 0}
                valueText={`${current.toFixed(2)} / ${readout.duration.toFixed(2)} seconds`}
                onValueChange={setDraft}
                onCommit={value => {
                    setDraft(null);
                    seek(value);
                }}
            />
        </section>
    );
}
