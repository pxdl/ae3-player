import { useEffect, useRef } from "react";
import type { ReactElement, MouseEvent } from "react";
import { Viz } from "../../core/audio/viz.ts";
import { SeSequenceViz, SeSourceLoopViz } from "../../core/audio/seviz.ts";
import type { Snapshot } from "../../core/audio/player.ts";
import { useAnimationLoop } from "../../shared/hooks/use-animation-loop.ts";
import { useEffects } from "./use-effects.ts";
import styles from "./EffectVisualizers.module.css";

interface VisualizerResource {
    readonly viz: Viz;
    readonly source: SeSourceLoopViz;
    readonly sequence: SeSequenceViz;
    snapshot: Snapshot | null;
}

export function EffectVisualizers(): ReactElement {
    const effects = useEffects();
    const {
        active,
        audio,
        config,
        currentInfo,
        playingInfo,
        selectedRow,
        seekFrame,
        visualizerReset,
    } = effects;
    const sequenceInfo = playingInfo ?? currentInfo(selectedRow);
    const rollRef = useRef<HTMLCanvasElement>(null);
    const slotsRef = useRef<HTMLCanvasElement>(null);
    const waveRef = useRef<HTMLCanvasElement>(null);
    const sourceRef = useRef<HTMLCanvasElement>(null);
    const eventsRef = useRef<HTMLCanvasElement>(null);
    const resourceRef = useRef<VisualizerResource | null>(null);

    useEffect(() => {
        const roll = rollRef.current;
        const slots = slotsRef.current;
        const wave = waveRef.current;
        const source = sourceRef.current;
        const events = eventsRef.current;
        if (!roll || !slots || !wave || !source || !events) return;
        const resource: VisualizerResource = {
            viz: new Viz(roll, slots, wave),
            source: new SeSourceLoopViz(source),
            sequence: new SeSequenceViz(events),
            snapshot: null,
        };
        resourceRef.current = resource;
        const unsubscribe = audio.subscribeSnapshots("se", snapshot => {
            resource.snapshot = snapshot;
            resource.viz.ingest(snapshot);
        });
        return () => {
            unsubscribe();
            resourceRef.current = null;
            for (const canvas of [roll, slots, wave, source, events]) {
                canvas.width = 1;
                canvas.height = 1;
            }
        };
    }, [audio]);

    useEffect(() => {
        const resource = resourceRef.current;
        if (!resource) return;
        resource.snapshot = null;
        resource.viz.clearWave();
        resource.source.clear();
        resource.sequence.set(sequenceInfo);
    }, [sequenceInfo, visualizerReset]);

    useEffect(() => {
        resourceRef.current?.sequence.set(sequenceInfo);
    }, [sequenceInfo]);

    useAnimationLoop(active, () => {
        const resource = resourceRef.current;
        if (!resource) return;
        const looping = sequenceInfo?.loop?.count === 0 && config.loop;
        const snapshot = resource.snapshot;
        resource.viz.draw(snapshot, null, snapshot?.pos ?? 0, false);
        resource.source.draw(snapshot);
        resource.sequence.draw(snapshot, looping, config.exact);
    });

    const seekEvent = (event: MouseEvent<HTMLCanvasElement>): void => {
        const frame = resourceRef.current?.sequence.frameAt(event.clientX);
        if (frame !== null && frame !== undefined) seekFrame(frame, false);
    };

    return (
        <section className={styles.visualizers} aria-label="Effects visualizers">
            <canvas ref={rollRef} className={styles.roll} aria-hidden="true" />
            <div className={styles.panel}>
                <h3>Live 48-voice pool</h3>
                <canvas ref={slotsRef} aria-label="Live effect voice pool" />
            </div>
            <div className={styles.panel}>
                <h3>Live source loops <span>intro · embedded loop · decoder phase · continuous envelope</span></h3>
                <canvas ref={sourceRef} aria-label="Live effect source loops" />
            </div>
            <div className={styles.panel}>
                <h3>Rolling output waveform</h3>
                <canvas ref={waveRef} aria-label="Rolling live effect waveform" />
            </div>
            <div className={styles.panel}>
                <h3>Authored event score <span>click to seek · one-shot · looped sample · noise · reverb</span></h3>
                <canvas
                    ref={eventsRef}
                    className={styles.events}
                    role="img"
                    aria-label="Authored effect event score; click to seek"
                    onClick={seekEvent}
                />
            </div>
        </section>
    );
}
