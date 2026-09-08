import { useContext } from "react";
import { StreamsContext } from "./streams-context.ts";
import type { StreamsContextValue } from "./streams-context.ts";

export function useStreams(): StreamsContextValue {
    const context = useContext(StreamsContext);
    if (!context)
        throw new Error("useStreams must be used inside StreamsProvider");
    return context;
}
