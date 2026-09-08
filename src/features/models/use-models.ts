import { useContext } from "react";
import { ModelsContext } from "./models-context.ts";
import type { ModelsContextValue } from "./models-context.ts";

export function useModels(): ModelsContextValue {
    const value = useContext(ModelsContext);
    if (!value) throw new Error("useModels must be used inside ModelsProvider");
    return value;
}
