import type { ReactElement } from "react";
import { AnimationControls } from "./AnimationControls.tsx";
import { ModelCanvas } from "./ModelCanvas.tsx";
import { ModelExports } from "./ModelExports.tsx";
import { ModelInspector } from "./ModelInspector.tsx";
import { ModelTools } from "./ModelTools.tsx";
import styles from "./Models.module.css";

export function ModelsPanel(): ReactElement {
    return (
        <section className={styles.workspace} aria-label="3D model workspace">
            <ModelTools />
            <ModelCanvas />
            <div className={styles.panel}>
                <AnimationControls />
                <ModelInspector />
                <ModelExports />
            </div>
        </section>
    );
}
