import { useCallback } from "react";
import type { ReactElement } from "react";
import { useWorkspaceShortcuts } from "../../shared/hooks/use-workspace-shortcuts.ts";
import { SourceSetup } from "../../shared/ui/SourceSetup.tsx";
import { useStagePreviews } from "./use-stage-previews.ts";
import { StageFrameSelector } from "./StageFrameSelector.tsx";
import { StagePreviewCanvas } from "./StagePreviewCanvas.tsx";
import { StagePreviewExports } from "./StagePreviewExports.tsx";
import { StagePreviewInspector } from "./StagePreviewInspector.tsx";
import styles from "./StagePreviewsPanel.module.css";

export function StagePreviewsPanel(): ReactElement {
    const {
        active,
        catalog,
        archive,
        selected,
        frame,
        catalogLoading,
        attaching,
        hasIso,
        message,
        reconnect,
        retryCatalog,
        selectStage,
        selectFrame,
        exportAsset,
    } = useStagePreviews();
    const initialCatalogLoad = active && !catalog && !message && !attaching;
    const loadingCatalog = catalogLoading || initialCatalogLoad;
    const handleWorkspaceKey = useCallback((event: KeyboardEvent): void => {
        if (!archive || archive.stages.length === 0) return;
        const selectedIndex = Math.max(0, archive.stages.findIndex(stage =>
            stage.id === selected?.id));
        if (event.key === "ArrowUp" || event.key === "ArrowDown") {
            const delta = event.key === "ArrowUp" ? -1 : 1;
            const index = (selectedIndex + delta + archive.stages.length) % archive.stages.length;
            const stage = archive.stages[index];
            if (!stage) return;
            event.preventDefault();
            selectStage(stage.id);
            return;
        }
        if ((event.key === "ArrowLeft" || event.key === "ArrowRight") && selected) {
            const delta = event.key === "ArrowLeft" ? -1 : 1;
            event.preventDefault();
            selectFrame((frame + delta + 8) % 8);
            return;
        }
        const exportKind = event.key.toLowerCase() === "e"
            ? "png"
            : event.key.toLowerCase() === "x"
                ? "ipc"
                : event.key.toLowerCase() === "t"
                    ? "tm2"
                    : event.key.toLowerCase() === "a" ? "archive" : null;
        if (exportKind) {
            event.preventDefault();
            void exportAsset(exportKind);
        }
    }, [archive, exportAsset, frame, selectFrame, selectStage, selected]);
    useWorkspaceShortcuts(active, handleWorkspaceKey);
    if (!catalog) {
        const text = loadingCatalog
            ? "Reading and validating stages.bin…"
            : hasIso
                ? "Stage previews are unavailable on this disc. No regional stages.bin archive was found."
                : "The stage archive is not cached yet. Reconnect the same ISO to load it once.";
        const retry = hasIso && message?.kind === "error"
            ? { label: "Retry", onClick: retryCatalog }
            : undefined;
        return (
            <section className={styles.panel}>
                <SourceSetup
                    title="Stage previews"
                    text={text}
                    needsSource={!hasIso}
                    busy={loadingCatalog || attaching}
                    onFile={file => void reconnect(file)}
                    action={retry}
                />
            </section>
        );
    }
    return (
        <section className={styles.panel} aria-labelledby="stage-previews-title">
            <header className={styles.header}>
                <div>
                    <span className={styles.kicker}>Warpgate stages</span>
                    <h1 id="stage-previews-title">
                        {selected ? selected.key : "Stage previews"}
                    </h1>
                    <p className={styles.subtitle}>
                        {archive ? `${archive.sourcePath} · ${archive.stages.length} stage previews` : "Stage previews"}
                    </p>
                </div>
                <StagePreviewExports />
            </header>
            <div className={styles.workspace}>
                <div className={styles.displayColumn}>
                    <StagePreviewCanvas />
                    <StageFrameSelector />
                </div>
                <StagePreviewInspector />
            </div>
        </section>
    );
}
