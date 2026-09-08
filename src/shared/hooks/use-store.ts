import { useSyncExternalStore } from "react";
import type { ReadableStore } from "../lib/snapshot-store.ts";

/** Store methods are stable closures, safe to pass without rebinding. */
export function useStore<T>(store: ReadableStore<T>): T {
    return useSyncExternalStore(store.subscribe, store.getSnapshot);
}
