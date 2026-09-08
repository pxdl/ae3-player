import { useContext } from "react";
import { useStore } from "../../shared/hooks/use-store.ts";
import { DiscContext } from "./disc-context.ts";

export function useDisc() {
    const controller = useContext(DiscContext);
    if (!controller) throw new Error("DiscProvider is required");
    const snapshot = useStore(controller);
    return { controller, snapshot };
}
