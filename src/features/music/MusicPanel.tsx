import type { ReactElement } from "react";
import { MusicControls } from "./MusicControls.tsx";
import { MusicExports } from "./MusicExports.tsx";
import { MusicVisualizers } from "./MusicVisualizers.tsx";
import styles from "./MusicPanel.module.css";

export function MusicPanel(): ReactElement {
    return (
        <section className={styles.panel} aria-labelledby="music-panel-title">
            <h2 id="music-panel-title" className={styles.title}>Sequenced music</h2>
            <MusicControls />
            <MusicExports />
            <MusicVisualizers />
        </section>
    );
}
