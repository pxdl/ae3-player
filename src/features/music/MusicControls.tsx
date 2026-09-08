import { useState } from "react";
import type { ReactElement } from "react";
import { Button } from "../../shared/ui/Button.tsx";
import { Icon } from "../../shared/ui/Icons.tsx";
import { SeekSlider } from "../../shared/ui/SeekSlider.tsx";
import { formatTime } from "./music-controller.ts";
import { useMusic, useMusicReadout, useMusicStructural } from "./use-music.ts";
import styles from "./MusicControls.module.css";

export function MusicControls(): ReactElement {
    const { controller } = useMusic();
    const structural = useMusicStructural();
    const readout = useMusicReadout();
    const [seekDraft, setSeekDraft] = useState<number | null>(null);
    const config = structural.config;
    const selectedSong = structural.songs[structural.selectedIndex];
    const playingSong = structural.songs[structural.playingIndex];
    const songName = playingSong?.name ?? selectedSong?.name ?? "No song selected";
    const canPlay = structural.songs.length > 0
        && !readout.loading && structural.loadingIndex < 0;
    const percent = readout.durationSamples > 0
        ? Math.min(Math.max(readout.currentSample / readout.durationSamples, 0), 1)
        : 0;
    const clipCount = readout.stats
        ? readout.stats.bus_clipped + readout.stats.wet_clipped
        : 0;

    return (
        <section className={styles.controls} aria-label="BGM transport">
            <div className={styles.transportRow}>
                <Button
                    className={styles.play}
                    variant="primary"
                    aria-label={`${readout.playing ? "Pause" : "Play"} ${songName}`}
                    aria-busy={readout.loading}
                    disabled={!canPlay}
                    onClick={() => controller.togglePlay()}
                >
                    <Icon name={readout.playing ? "pause" : "play"} size={20} />
                </Button>
                <div className={styles.now}>
                    <strong className={styles.songName} title={songName}>{songName}</strong>
                    <div className={styles.time}>
                        <span>{formatTime(readout.currentSample)}</span>
                        <span aria-hidden="true"> / </span>
                        <span>{formatTime(readout.durationSamples)}</span>
                        {readout.bpm > 0 && <span className={styles.bpm}>{readout.bpm.toFixed(1)} BPM</span>}
                        {readout.loops > 0 && <span className={styles.loops}>×{readout.loops}</span>}
                    </div>
                </div>
                <div className={styles.dials} aria-label="BGM settings">
                    <Button
                        disabled={readout.loading || structural.loadingIndex >= 0}
                        className={styles.dial}
                        aria-pressed={structural.authored}
                        title="Restore the authored song volume"
                        onClick={() => controller.restoreAuthored()}
                    >
                        VOL {config.cueOn ? (readout.cueSongvol ?? config.songvol).toFixed(1) : config.songvol}
                        {config.cueOn ? " CUE" : structural.authored ? " AUTH" : ""}
                    </Button>
                    <Button
                        disabled={readout.loading || structural.loadingIndex >= 0}
                        aria-pressed={config.loop}
                        title="Loop the song indefinitely"
                        onClick={() => controller.toggleLoop()}
                    >
                        LOOP
                    </Button>
                    <Button
                        disabled={readout.loading || structural.loadingIndex >= 0}
                        aria-pressed={config.exact}
                        title="Use exact event timing instead of the console tick grid"
                        onClick={() => controller.toggleTiming()}
                    >
                        {config.exact ? "EXACT" : "TICK"}
                    </Button>
                    <Button
                        disabled={readout.loading || structural.loadingIndex >= 0}
                        aria-pressed={config.gaussian}
                        title="Use the SPU2 gaussian kernel or brighter interpolation"
                        onClick={() => controller.toggleKernel()}
                    >
                        {config.gaussian ? "GAUSS" : "BRIGHT"}
                    </Button>
                    <Button
                        disabled={readout.loading || structural.loadingIndex >= 0}
                        aria-pressed={config.revDepth > 0}
                        title="Toggle hardware reverb"
                        onClick={() => controller.setReverb(config.revDepth > 0 ? 0 : 30)}
                    >
                        {config.revDepth > 0 ? `REV ${config.revDepth}` : "REV OFF"}
                    </Button>
                    <Button
                        disabled={readout.loading || structural.loadingIndex >= 0}
                        aria-pressed={config.duckDemo}
                        title="Lower music during cutscenes and phone calls"
                        onClick={() => controller.toggleDuck()}
                    >
                        DUCK
                    </Button>
                </div>
            </div>
            <SeekSlider
                label="Song position"
                value={readout.currentSample}
                max={Math.max(1, readout.durationSamples)}
                valueText={`${formatTime(seekDraft ?? readout.currentSample)} of ${formatTime(readout.durationSamples)}`}
                disabled={!readout.canSeek}
                onValueChange={setSeekDraft}
                onCommit={value => {
                    controller.seekSamples(value);
                    setSeekDraft(null);
                }}
            >
                <span className={styles.progressFill} style={{ width: `${(percent * 100).toFixed(3)}%` }} />
                {structural.timeline && config.loop
                    && structural.timeline.loopS0 >= 0
                    && structural.timeline.loopS1 > structural.timeline.loopS0
                    && <span
                        className={styles.loopShade}
                        style={{
                            left: `${(structural.timeline.loopS0 / structural.timeline.lenSamp * 100).toFixed(3)}%`,
                            width: `${((structural.timeline.loopS1 - structural.timeline.loopS0)
                                / structural.timeline.lenSamp * 100).toFixed(3)}%`,
                        }}
                    />}
            </SeekSlider>
            <div className={styles.stats}>
                {readout.stats
                    ? `Voices started ${readout.stats.voices_started} · bus peak ${readout.stats.bus_peak}/32767 · wet peak ${readout.stats.wet_peak}`
                    : ""}
                {clipCount > 0 && <span className={styles.clip}> · Clip {clipCount}</span>}
            </div>
        </section>
    );
}
