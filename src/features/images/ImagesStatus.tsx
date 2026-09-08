import type { ReactElement } from "react";
import { StatusRegion } from "../../shared/ui/StatusRegion.tsx";
import { useImages } from "./use-images.ts";

export function ImagesStatus(): ReactElement {
    const { extracting, extract, message, needsSource, progress } = useImages();
    const action = message?.kind === "error" && !needsSource && !extracting
        ? { label: "Retry", onClick: () => { void extract(); } }
        : undefined;
    return <StatusRegion message={message} progress={progress} action={action} />;
}
