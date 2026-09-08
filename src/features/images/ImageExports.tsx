import type { ReactElement } from "react";
import { Button } from "../../shared/ui/Button.tsx";
import { useImages } from "./use-images.ts";
import styles from "./ImageExports.module.css";

export function ImageExports(): ReactElement {
    const { allRows, exporting, exportAll, exportSelected, selected } = useImages();
    return (
        <section className={styles.exports} aria-labelledby="image-exports-title">
            <h2 id="image-exports-title">Exports</h2>
            <div className={styles.actions}>
                <Button
                    onClick={() => { void exportSelected("png"); }}
                    disabled={!selected || exporting}
                    variant="primary"
                >
                    Export selected PNG
                </Button>
                <Button
                    onClick={() => { void exportSelected("tm2"); }}
                    disabled={!selected || exporting}
                >
                    Export selected TM2
                </Button>
                <Button
                    onClick={() => { void exportAll(); }}
                    disabled={allRows.length === 0 || exporting}
                >
                    Export all PNG
                </Button>
            </div>
            <p className={styles.scope}>Exports every image in this disc’s catalog.</p>
        </section>
    );
}
