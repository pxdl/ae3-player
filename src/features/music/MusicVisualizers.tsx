import { useCallback, useEffect, useRef } from "react";
import type { ReactElement } from "react";
import { useAnimationLoop } from "../../shared/hooks/use-animation-loop.ts";
import { Viz } from "../../core/audio/viz.ts";
import { useMusic, useMusicStructural } from "./use-music.ts";
import styles from "./MusicVisualizers.module.css";

export function MusicVisualizers(): ReactElement {
    const { active, audio, controller, lifetime } = useMusic();
    const structural = useMusicStructural();
    const rollRef = useRef<HTMLCanvasElement>(null);
    const slotsRef = useRef<HTMLCanvasElement>(null);
    const waveRef = useRef<HTMLCanvasElement>(null);
    const visualizerRef = useRef<Viz | null>(null);

    useEffect(() => {
        const roll = rollRef.current;
        const slots = slotsRef.current;
        const wave = waveRef.current;
        if (!roll || !slots || !wave) return;
        const visualizer = new Viz(roll, slots, wave);
        visualizerRef.current = visualizer;
        controller.setVisualizer(visualizer);
        const unsubscribe = audio.subscribeSnapshots("bgm", snapshot => {
            if (lifetime.isCurrent()) visualizer.ingest(snapshot);
        });
        return () => {
            controller.setVisualizer(null);
            unsubscribe();
            roll.width = 0;
            roll.height = 0;
            slots.width = 0;
            slots.height = 0;
            wave.width = 0;
            wave.height = 0;
            visualizerRef.current = null;
        };
    }, [audio, controller, lifetime]);
    const draw = useCallback(() => {
        if (!lifetime.isCurrent()) return;
        const visualizer = visualizerRef.current;
        if (!visualizer) return;
        visualizer.draw(
            controller.latest,
            controller.currentTimeline,
            controller.currentSample(),
            structural.config.loop,
        );
    }, [controller, lifetime, structural.config.loop]);
    useAnimationLoop(active, draw);

    return (
        <section className={styles.stage} aria-label="BGM visualizers">
            <canvas ref={rollRef} className={styles.roll} role="img" aria-label="Piano roll" />
            <canvas ref={slotsRef} className={styles.slots} role="img" aria-label="Voice slots" />
            <canvas ref={waveRef} className={styles.wave} role="img" aria-label="Rolling waveform" />
        </section>
    );
}
