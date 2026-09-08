import type { ReactElement } from "react";
import { SourceSetup } from "../../shared/ui/SourceSetup.tsx";
import { ImageExports } from "./ImageExports.tsx";
import { ImageInspector } from "./ImageInspector.tsx";
import { ImagePreview } from "./ImagePreview.tsx";
import { SkippedImageMembers } from "./SkippedImageMembers.tsx";
import { useImages } from "./use-images.ts";
import styles from "./ImagesPanel.module.css";

export function ImagesPanel(): ReactElement {
    const {
        catalog,
        catalogLoading,
        extracting,
        extract,
        attachIso,
        hasIso,
        needsSource,
    } = useImages();
    return (
        <section className={styles.panel} aria-labelledby="images-panel-title" aria-busy={catalogLoading || extracting || undefined}>
            <header className={styles.header}>
                <div>
                    <span className={styles.kicker}>LOCAL / TEXTURES</span>
                    <h1 id="images-panel-title">Images</h1>
                </div>
                {catalog && <span className={styles.count}>{catalog.textures.length.toLocaleString()} source textures</span>}
            </header>
            {!catalog ? (
                <SourceSetup
                    title="Image archive"
                    text="Scan TIM2 textures and sprite sheets from every game package. Image data stays in this browser."
                    needsSource={needsSource || !hasIso}
                    busy={catalogLoading || extracting}
                    onFile={file => { void attachIso(file); }}
                    action={hasIso ? {
                        label: catalogLoading || extracting ? "Scanning…" : "Scan image archive",
                        onClick: () => { void extract(); },
                        disabled: catalogLoading || extracting,
                    } : undefined}
                />
            ) : (
                <>
                    <div className={styles.workspace}>
                        <ImagePreview />
                        <ImageInspector />
                    </div>
                    <ImageExports />
                    <SkippedImageMembers />
                </>
            )}

        </section>
    );
}
