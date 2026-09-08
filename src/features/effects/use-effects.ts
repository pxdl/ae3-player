import { useContext } from "react";
import { EffectsContext } from "./effects-context.ts";
import type { EffectsContextValue } from "./effects-context.ts";

export function useEffects(): EffectsContextValue {
    const context = useContext(EffectsContext);
    if (!context) throw new Error("useEffects must be used inside EffectsProvider");
    return context;
}
