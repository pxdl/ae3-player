import type { ReactElement } from "react";
import { StatusRegion } from "../../shared/ui/StatusRegion.tsx";
import { useStagePreviews } from "./use-stage-previews.ts";

export function StagePreviewsStatus(): ReactElement {
    const {
        active,
        catalog,
        hasIso,
        message,
        progress,
        catalogLoading,
        attaching,
        retryCatalog,
    } = useStagePreviews();
    const loadingCatalog = catalogLoading || (active && !catalog && !message && !attaching);
    const canRetryCatalog = !catalog && hasIso && message?.kind === "error";
    return (
        <StatusRegion
            message={message}
            progress={progress}
            action={canRetryCatalog ? {
                label: "Retry",
                onClick: retryCatalog,
                disabled: loadingCatalog || attaching,
            } : undefined}
        />
    );
}
