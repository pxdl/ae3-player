import { useEffect, useRef } from "react";
import type { ReactElement } from "react";
import { StreamViz } from "../../core/audio/sviz.ts";
import { useAnimationLoop } from "../../shared/hooks/use-animation-loop.ts";
import { useStreams } from "./use-streams.ts";
import styles from "./StreamVisualizers.module.css";

export function StreamVisualizers(): ReactElement {
    const streams = useStreams();
    const { active, drawVisualizer, registerVisualizer, seekAt } = streams;
    const waveRef = useRef<HTMLCanvasElement | null>(null);
    const specRef = useRef<HTMLCanvasElement | null>(null);
    const visualizerRef = useRef<StreamViz | null>(null);

    useEffect(() => {
        const wave = waveRef.current;
        const spec = specRef.current;
        if (!wave || !spec) return;
        const visualizer = new StreamViz(wave, spec);
        visualizerRef.current = visualizer;
        const unregister = registerVisualizer(visualizer);
        return () => {
            unregister();
            if (visualizerRef.current === visualizer) visualizerRef.current = null;
            visualizer.dispose();
        };
    }, [registerVisualizer]);

    useAnimationLoop(active, () => {
        const visualizer = visualizerRef.current;
        if (visualizer) drawVisualizer(visualizer);
    });

    return (
        <section className={styles.visualizers} aria-label="Stream visualizers">
            <figure className={styles.figure}>
                <figcaption>Waveform</figcaption>
                <canvas
                    ref={waveRef}
                    className={styles.wave}
                    aria-label="Stream waveform"
                    role="img"
                    onClick={event => seekAt(event.currentTarget, event.clientX)}
                />
            </figure>
            <figure className={styles.figure}>
                <figcaption>Spectrogram</figcaption>
                <canvas
                    ref={specRef}
                    className={styles.spec}
                    aria-label="Stream spectrogram"
                    role="img"
                    onClick={event => seekAt(event.currentTarget, event.clientX)}
                />
            </figure>
        </section>
    );
}
