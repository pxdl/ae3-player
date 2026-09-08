import { useContext } from "react";
import {
    StagePreviewsContext,
    type StagePreviewsContextValue,
} from "./stage-previews-context.ts";

export function useStagePreviews(): StagePreviewsContextValue {
    const context = useContext(StagePreviewsContext);
    if (!context)
        throw new Error("useStagePreviews must be used inside StagePreviewsProvider");
    return context;
}
