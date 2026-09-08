import type { ReactElement } from "react";
import { AssetRow } from "../../shared/ui/AssetRow.tsx";
import { EmptyState } from "../../shared/ui/EmptyState.tsx";
import { useStagePreviews } from "./use-stage-previews.ts";
import styles from "./StagePreviewsLibrary.module.css";

export function StagePreviewsLibrary(): ReactElement {
    const {
        catalog,
        archive,
        selected,
        exporting,
        selectArchive,
        selectStage,
    } = useStagePreviews();
    const sourceId = "stage-previews-source";
    return (
        <aside className={styles.library} aria-label="Stage previews">
            <header className={styles.header}>
                <span>Warpgate stages</span>
                <strong>{archive ? `${archive.stages.length} slots` : "—"}</strong>
            </header>
            {catalog && catalog.archives.length > 1 && (
                <div className={styles.sourceFilter}>
                    <label htmlFor={sourceId}>Source / language</label>
                    <select
                        id={sourceId}
                        value={archive?.sourcePath ?? ""}
                        disabled={exporting}
                        onChange={event => selectArchive(event.currentTarget.value)}
                    >
                        {catalog.archives.map(candidate => (
                            <option key={candidate.sourcePath} value={candidate.sourcePath}>
                                {candidate.sourcePath}
                            </option>
                        ))}
                    </select>
                </div>
            )}
            {archive ? (
                <ul className={styles.list} aria-label="Stage previews">
                    {archive.stages.map(stage => (
                        <AssetRow
                            key={stage.id}
                            highlighted={stage.id === selected?.id}
                            disabled={exporting}
                            onClick={() => selectStage(stage.id)}
                        >
                            <strong><bdi>{stage.key}</bdi></strong>
                            <span>Slot {stage.slotIndex.toString().padStart(2, "0")}</span>
                        </AssetRow>
                    ))}
                </ul>
            ) : (
                <EmptyState
                    title="No stage archive loaded"
                    text="Open the tab to read the regional stage previews."
                />
            )}
        </aside>
    );
}
