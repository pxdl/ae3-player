import { useState } from "react";
import type { ReactElement } from "react";
import { Button } from "../../shared/ui/Button.tsx";
import { Icon } from "../../shared/ui/Icons.tsx";
import { SeekSlider } from "../../shared/ui/SeekSlider.tsx";
import { ToggleButton } from "../../shared/ui/ToggleButton.tsx";
import { formatSeTime, SE_SEEK_LIMIT } from "./effects-domain.ts";
import { useEffects } from "./use-effects.ts";
import styles from "./EffectControls.module.css";

export function EffectControls(): ReactElement {
    const effects = useEffects();
    const [draftFrame, setDraftFrame] = useState<number | null>(null);
    const info = effects.playingInfo ?? effects.currentInfo(effects.selectedRow);
    const loopHost = info?.loop?.count === 0;
    const max = Math.max(1, Math.min(effects.transport.duration, SE_SEEK_LIMIT));
    const value = Math.max(0, Math.min(draftFrame ?? effects.transport.displayFrame, max));
    const canPlay = effects.playingRow !== null || effects.rows.some(row => row.kind === "cue");
    return (
        <section className={styles.controls} aria-label="Effects transport and controls">
            <div className={styles.transportHead}>
                <Button
                    className={styles.play}
                    aria-label={effects.transport.playing ? "Pause effect" : "Play selected effect"}
                    onClick={effects.togglePlay}
                    disabled={!canPlay || effects.loading}
                >
                    <Icon name={effects.transport.playing ? "pause" : "play"} size={18} />
                </Button>
                <div className={styles.title}>
                    <strong>{effects.playingRow
                        ? `${effects.playingRow.entry.name} · ${effects.playingRow.bank}:${effects.playingRow.request}`
                        : "No effect selected"}</strong>
                    <span>{effects.lengthLabel}</span>
                </div>
                <div className={styles.time}>
                    {formatSeTime(effects.transport.displayFrame)} / {effects.lengthLabel}
                </div>
            </div>
            <SeekSlider
                label="Effect position"
                value={value}
                max={max}
                disabled={!effects.playingRow || effects.loading}
                valueText={formatSeTime(value)}
                onValueChange={setDraftFrame}
                onCommit={next => {
                    setDraftFrame(null);
                    effects.seekFrame(next, true);
                }}
            />
            <div className={styles.dials} aria-label="Effect playback settings">
                <Button
                    aria-label="Reset effect volume to 64"
                    title="Caller volume, 1 to 127"
                    onClick={() => effects.setVolume(64)}
                >
                    Volume {effects.config.volume}
                </Button>
                <ToggleButton
                    pressed={effects.config.loop}
                    onPressedChange={() => effects.toggleLoop()}
                    disabled={!loopHost}
                    title={loopHost ? "Repeat the authored infinite stream" : "This request does not contain an authored stream loop"}
                >
                    {loopHost ? (effects.config.loop ? "Loop stream" : "Stream once") : info?.loop ? `Repeat ×${info.loop.count}` : info?.sustained ? "Sustained source" : info?.loopingVoices ? "Source loop" : "One shot"}
                </ToggleButton>
                <ToggleButton pressed={effects.config.exact} onPressedChange={() => effects.toggleExact()}>
                    {effects.config.exact ? "Exact" : "Console tick"}
                </ToggleButton>
                <ToggleButton pressed={effects.config.gaussian} onPressedChange={() => effects.toggleKernel()}>
                    {effects.config.gaussian ? "Gauss" : "Bright"}
                </ToggleButton>
                <ToggleButton pressed={effects.config.revDepth > 0} onPressedChange={() => effects.toggleReverb()}>
                    {effects.config.revDepth > 0 ? `Reverb ${effects.config.revDepth}` : "Reverb off"}
                </ToggleButton>
            </div>
            <p className={styles.event}>{effects.eventLabel}</p>
            <p className={styles.source}>{effects.sourceLabel}</p>
            {effects.measurement.error && (
                <p className={styles.error} role="alert">
                    Duration analysis unavailable: {effects.measurement.error}
                </p>
            )}
            {effects.seekLimited && (
                <p className={styles.warning} role="status">
                    This source exceeds the five-minute transport seek limit. Use the event score to seek authored commands.
                </p>
            )}
        </section>
    );
}
