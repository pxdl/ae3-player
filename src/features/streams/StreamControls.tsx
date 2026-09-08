import { useState } from "react";
import type { ReactElement } from "react";
import { Icon } from "../../shared/ui/Icons.tsx";
import { IconButton } from "../../shared/ui/IconButton.tsx";
import { SeekSlider } from "../../shared/ui/SeekSlider.tsx";
import { ToggleButton } from "../../shared/ui/ToggleButton.tsx";
import { useStore } from "../../shared/hooks/use-store.ts";
import { useStreams } from "./use-streams.ts";
import { formatStreamSeconds } from "./streams-utils.ts";
import styles from "./StreamControls.module.css";

export function StreamControls(): ReactElement {
    const streams = useStreams();
    const readout = useStore(streams.readout);
    const operation = useStore(streams.operation);
    const [preview, setPreview] = useState<number | null>(null);
    const decoded = streams.getDecoded();
    const name = streams.loadedName ?? decoded?.name ?? "";
    const shownPosition = preview ?? readout.position;
    const valueText = `${formatStreamSeconds(shownPosition)} / ${formatStreamSeconds(readout.duration)}`;
    const disabled = !decoded || operation.loading || operation.extracting;
    const padFraction = decoded && !streams.trim && decoded.samplesPerChannel > 0
        ? decoded.padFrames * 28 / decoded.samplesPerChannel
        : 0;

    return (
        <section className={styles.controls} aria-labelledby="streams-transport-heading">
            <div className={styles.heading}>
                <IconButton
                    aria-label={readout.playing ? "Pause stream" : "Play stream"}
                    disabled={disabled}
                    onClick={streams.togglePlayback}
                >
                    <Icon name={readout.playing ? "pause" : "play"} size={20} />
                </IconButton>
                <div className={styles.now}>
                    <h2 id="streams-transport-heading">{name || "No stream selected"}</h2>
                    {name && <p title={name}>{name}</p>}
                </div>
                <div className={styles.actions}>
                    <ToggleButton
                        pressed={streams.trim}
                        onPressedChange={streams.toggleTrim}
                        disabled={!decoded || operation.loading || operation.extracting}
                    >
                        Trim pad
                    </ToggleButton>
                </div>
            </div>
            <SeekSlider
                label="Stream position"
                value={readout.position}
                max={Math.max(readout.duration, 1)}
                step={0.01}
                disabled={disabled}
                valueText={valueText}
                onValueChange={setPreview}
                onCommit={value => {
                    setPreview(null);
                    streams.seek(value);
                }}
            >
                <span
                    className={styles.padHint}
                    style={{
                        insetInlineStart: `${(1 - padFraction) * 100}%`,
                        width: `${padFraction * 100}%`,
                    }}
                >
                    Trailing pad
                </span>
            </SeekSlider>
            {decoded && (
                <p className={styles.details}>
                    {decoded.header.channels} channels · {decoded.header.rate} Hz · {decoded.sectors} sectors ·
                    {" "}{formatStreamSeconds(decoded.samplesPerChannel / decoded.header.rate)} untrimmed ·
                    {" "}{decoded.padFrames} trailing pad frames
                    {decoded.header.loop ? ` · loop from sector ${decoded.header.loop_start}` : ""}
                </p>
            )}
            {decoded && decoded.header.length !== decoded.sectors && (
                <p className={styles.warning} role="note">
                    The header claims {decoded.header.length} sectors, but the file contains {decoded.sectors}; decoding the available data.
                </p>
            )}
        </section>
    );
}
