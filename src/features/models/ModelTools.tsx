import type { ReactElement } from "react";
import { Button } from "../../shared/ui/Button.tsx";
import { useModels } from "./use-models.ts";
import styles from "./Models.module.css";

const TEN_DEGREES = Math.PI / 18;
const ZOOM_FACTOR = 1.1;
const PAN_STEP = 0.1;

export function ModelTools(): ReactElement {
    const {
        viewport,
        selected,
        geometryReady,
        skeletonReady,
        tools,
        setWireframe,
        setGrid,
        setSkeleton,
        setRotationEnabled,
        frame,
    } = useModels();
    const hasScene = Boolean(selected && viewport);
    const hasGeometry = geometryReady;
    const hasSkeleton = skeletonReady;
    const canRotate = hasGeometry && tools.rotation;
    return (
        <section className={styles.tools} aria-labelledby="model-tools-heading">
            <h2 className={styles.sectionHeading} id="model-tools-heading">View and render</h2>
            <div className={styles.toolRow}>
                <Button
                    className={styles.button}
                    aria-pressed={tools.wireframe}
                    disabled={!hasGeometry}
                    onClick={() => setWireframe(!tools.wireframe)}
                >
                    Wireframe
                </Button>
                <Button
                    className={styles.button}
                    aria-pressed={tools.grid}
                    disabled={!hasScene}
                    onClick={() => setGrid(!tools.grid)}
                >
                    Grid
                </Button>
                <Button
                    className={styles.button}
                    aria-pressed={tools.skeleton}
                    disabled={!hasSkeleton}
                    onClick={() => setSkeleton(!tools.skeleton)}
                >
                    Skeleton
                </Button>
                <Button
                    className={styles.button}
                    aria-pressed={tools.rotation}
                    disabled={!hasGeometry}
                    onClick={() => setRotationEnabled(!tools.rotation)}
                >
                    Rotate
                </Button>
                <Button className={styles.button} disabled={!hasGeometry} onClick={frame}>
                    Frame
                </Button>
            </div>
            <details className={styles.details}>
                <summary className={styles.summary}>View controls</summary>
                <div className={styles.controlsGrid}>
                    <Button className={styles.button} disabled={!hasGeometry} onClick={() => viewport?.orbit(-TEN_DEGREES, 0)}>Orbit left</Button>
                    <Button className={styles.button} disabled={!hasGeometry} onClick={() => viewport?.orbit(TEN_DEGREES, 0)}>Orbit right</Button>
                    <Button className={styles.button} disabled={!hasGeometry} onClick={() => viewport?.orbit(0, -TEN_DEGREES)}>Orbit up</Button>
                    <Button className={styles.button} disabled={!hasGeometry} onClick={() => viewport?.orbit(0, TEN_DEGREES)}>Orbit down</Button>
                    <Button className={styles.button} disabled={!hasGeometry} onClick={() => viewport?.zoom(ZOOM_FACTOR)}>Zoom in</Button>
                    <Button className={styles.button} disabled={!hasGeometry} onClick={() => viewport?.zoom(1 / ZOOM_FACTOR)}>Zoom out</Button>
                    <Button className={styles.button} disabled={!hasGeometry} onClick={() => viewport?.pan(-PAN_STEP, 0)}>Pan left</Button>
                    <Button className={styles.button} disabled={!hasGeometry} onClick={() => viewport?.pan(PAN_STEP, 0)}>Pan right</Button>
                    <Button className={styles.button} disabled={!hasGeometry} onClick={() => viewport?.pan(0, PAN_STEP)}>Pan up</Button>
                    <Button className={styles.button} disabled={!hasGeometry} onClick={() => viewport?.pan(0, -PAN_STEP)}>Pan down</Button>
                    <Button className={styles.button} disabled={!canRotate} onClick={() => viewport?.rotate("x", -TEN_DEGREES)}>Rotate X −</Button>
                    <Button className={styles.button} disabled={!canRotate} onClick={() => viewport?.rotate("x", TEN_DEGREES)}>Rotate X +</Button>
                    <Button className={styles.button} disabled={!canRotate} onClick={() => viewport?.rotate("y", -TEN_DEGREES)}>Rotate Y −</Button>
                    <Button className={styles.button} disabled={!canRotate} onClick={() => viewport?.rotate("y", TEN_DEGREES)}>Rotate Y +</Button>
                    <Button className={styles.button} disabled={!canRotate} onClick={() => viewport?.rotate("z", -TEN_DEGREES)}>Rotate Z −</Button>
                    <Button className={styles.button} disabled={!canRotate} onClick={() => viewport?.rotate("z", TEN_DEGREES)}>Rotate Z +</Button>
                </div>
            </details>
        </section>
    );
}
