import type { ReactElement } from "react";
import { StatusRegion } from "../../shared/ui/StatusRegion.tsx";
import { useModels } from "./use-models.ts";

export function ModelsStatus(): ReactElement {
    const { message, progress, extractCatalog, busy, needsSource } = useModels();
    const action = message?.kind === "warning" && !needsSource
        ? { label: "Build 3D catalog", onClick: extractCatalog, disabled: busy }
        : undefined;
    return <StatusRegion message={message} progress={progress} action={action} />;
}
