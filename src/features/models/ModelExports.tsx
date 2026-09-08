import type { ReactElement } from "react";
import { Button } from "../../shared/ui/Button.tsx";
import { useModels } from "./use-models.ts";
import styles from "./Models.module.css";

export function ModelExports(): ReactElement {
    const {
        selected,
        sourceReady,
        geometryReady,
        busy,
        exporting,
        exportSource,
        exportGlb,
    } = useModels();
    const canGlb = geometryReady;
    return (
        <section className={styles.exports} aria-labelledby="model-exports-heading">
            <h2 className={styles.sectionHeading} id="model-exports-heading">Exports</h2>
            <div className={styles.actions}>
                <Button
                    className={styles.button}
                    disabled={!selected || !sourceReady || busy || exporting}
                    onClick={exportSource}
                >
                    Export source
                </Button>
                <Button
                    className={styles.button}
                    disabled={!canGlb || busy || exporting}
                    onClick={() => void exportGlb()}
                >
                    {exporting ? "Exporting GLB…" : "Export GLB"}
                </Button>
            </div>
            {!canGlb && selected?.kind === "animation" && (
                <p className={styles.note}>No compatible model is available; GLB export is disabled while source export remains available.</p>
            )}
        </section>
    );
}
