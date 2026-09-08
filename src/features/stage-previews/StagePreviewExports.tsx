import type { ReactElement } from "react";
import { Button } from "../../shared/ui/Button.tsx";
import type { StagePreviewExportKind } from "./stage-previews-context.ts";
import { useStagePreviews } from "./use-stage-previews.ts";
import styles from "./StagePreviewExports.module.css";

interface ExportAction {
    kind: StagePreviewExportKind;
    label: string;
    disabled: boolean;
}

export function StagePreviewExports(): ReactElement {
    const {
        archive,
        selected,
        titleAvailable,
        frameAvailable,
        exporting,
        exportAsset,
    } = useStagePreviews();
    const actions: readonly ExportAction[] = [
        { kind: "png", label: "Export preview PNG", disabled: !frameAvailable },
        { kind: "titlePng", label: "Export title PNG", disabled: !titleAvailable },
        {
            kind: "compositePng",
            label: "Export composite PNG",
            disabled: !titleAvailable || !frameAvailable,
        },
        { kind: "ipc", label: "Export IPC", disabled: !selected },
        { kind: "tm2", label: "Export TM2", disabled: !selected },
        { kind: "archive", label: "Export stages.bin", disabled: !archive },
    ];
    return (
        <div className={styles.actions} aria-label="Stage preview exports" aria-busy={exporting}>
            {actions.map(action => (
                <Button
                    key={action.kind}
                    disabled={exporting || action.disabled}
                    onClick={() => void exportAsset(action.kind)}
                >
                    {action.label}
                </Button>
            ))}
        </div>
    );
}
