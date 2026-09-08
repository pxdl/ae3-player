import { useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactElement } from "react";
import { useStore } from "../../shared/hooks/use-store.ts";
import { Icon } from "../../shared/ui/Icons.tsx";
import { IconButton } from "../../shared/ui/IconButton.tsx";
import { ToggleButton } from "../../shared/ui/ToggleButton.tsx";
import { MovieLanguages } from "./MovieLanguages.tsx";
import { useMovies } from "./use-movies.ts";
import styles from "./MovieCanvas.module.css";

export function MovieCanvas(): ReactElement {
    const { view, active, lifetime } = useMovies();
    const controller = view.controller;
    const information = useStore(view.information);
    const captions = useStore(view.captions);
    const pictureRef = useRef<HTMLDivElement>(null);
    const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
    const [fullscreen, setFullscreen] = useState(false);
    const entry = information.entry;
    const displayAspect = entry?.video.displayAspect ?? [16, 9];

    useEffect(() => {
        if (!canvas || !active || !information.prepared || information.playbackId === null)
            return;
        controller.attach(canvas);
    }, [active, canvas, controller, information.playbackId, information.prepared]);

    useEffect(() => {
        const onFullscreenChange = (): void => {
            setFullscreen(document.fullscreenElement === pictureRef.current);
        };
        document.addEventListener("fullscreenchange", onFullscreenChange);
        return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
    }, []);

    const toggleFullscreen = (): void => {
        const picture = pictureRef.current;
        if (!picture || !lifetime.isCurrent()) return;
        if (document.fullscreenElement === picture) {
            if (typeof document.exitFullscreen !== "function") return;
            void document.exitFullscreen().catch(error => {
                controller.reportError(
                    "Could not leave full screen. Press Escape or use the browser command.",
                );
                console.error("FMV fullscreen exit failed", error);
            });
            return;
        }
        if (typeof picture.requestFullscreen !== "function") {
            controller.reportError("Full screen is not available in this browser.");
            return;
        }
        void picture.requestFullscreen().catch(error => {
            controller.reportError(
                "Full screen was blocked. Allow full-screen access for this site.",
            );
            console.error("FMV fullscreen request failed", error);
        });
    };

    return (
        <section className={styles.player} aria-label="Movie player">
            <div
                ref={pictureRef}
                className={styles.picture}
                style={{ "--movie-aspect": `${displayAspect[0]} / ${displayAspect[1]}` } as CSSProperties}
                onDoubleClick={event => {
                    if (!(event.target instanceof Element)
                            || !event.target.closest("button, select, input"))
                        toggleFullscreen();
                }}
            >
                <canvas
                    ref={setCanvas}
                    className={styles.canvas}
                    aria-label={entry?.label ?? "Selected movie picture"}
                />
                <div
                    className={styles.caption}
                    hidden={!captions.enabled || captions.text === null}
                    aria-live="off"
                    lang={captions.language || undefined}
                >
                    {captions.text}
                </div>
                <div className={styles.pictureControls}>
                    <MovieLanguages />
                    <ToggleButton
                        aria-label="Toggle captions"
                        pressed={captions.enabled}
                        disabled={!information.prepared || !information.entry?.subtitleCues}
                        onPressedChange={() => {
                            if (lifetime.isCurrent()) controller.toggleCaptions();
                        }}
                    >
                        CC
                    </ToggleButton>
                    <IconButton
                        aria-label={fullscreen ? "Exit full screen" : "Enter full screen"}
                        data-movie-fullscreen="true"
                        onClick={toggleFullscreen}
                    >
                        <Icon name="fullscreen" size={18} />
                    </IconButton>
                </div>
            </div>
        </section>
    );
}
