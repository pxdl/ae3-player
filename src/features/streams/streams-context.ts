import { createContext } from "react";
import type { ReactNode } from "react";

import type { AudioSession } from "../../core/audio/audio-session.ts";
import type {
    DecodedStream,
    StreamCatalog,
    StreamEntry,
} from "../../core/audio/streams.ts";
import type { DiscSession } from "../../core/disc/disc.ts";
import type { ResourceLifetime } from "../../shared/lib/resource-lifetime.ts";
import type {
    ProgressState,
    ReadableStore,
    StatusMessage,
} from "../../shared/lib/snapshot-store.ts";
import type { StreamViz } from "../../core/audio/sviz.ts";
import type { StreamsDiagnostics } from "./streams-diagnostics.ts";
import type { StreamRow } from "./streams-utils.ts";

export interface StreamsRowKeyboardEvent {
    readonly key: string;
    readonly defaultPrevented: boolean;
    preventDefault(): void;
    stopPropagation(): void;
}

export type StreamsFailedOperation =
    | "catalog"
    | "extract"
    | "attach"
    | "load"
    | "wav"
    | "raw"
    | null;

export interface StreamsOperationState {
    readonly status: StatusMessage | null;
    readonly progress: ProgressState | null;
    readonly loading: boolean;
    readonly extracting: boolean;
    readonly busy: boolean;
    readonly failedOperation: StreamsFailedOperation;
}

export interface StreamsReadout {
    readonly position: number;
    readonly duration: number;
    readonly playing: boolean;
    readonly finished: boolean;
}

export interface StreamsContextValue {
    readonly active: boolean;
    readonly catalog: StreamCatalog | null;
    readonly rows: readonly StreamRow[];
    readonly selectedIndex: number;
    readonly selectedRow: StreamRow | null;
    readonly search: string;
    readonly source: string;
    readonly sources: readonly string[];
    readonly multipleSources: boolean;
    readonly folded: ReadonlySet<string>;
    readonly loadedName: string | null;
    readonly trim: boolean;
    readonly hasIso: boolean;
    readonly persistenceWarning: string | null;
    readonly operation: ReadableStore<StreamsOperationState>;
    readonly readout: ReadableStore<StreamsReadout>;
    setSearch(value: string): void;
    setSource(value: string): void;
    selectRow(index: number): void;
    toggleFold(id: string): void;
    handleRowKeyDown(index: number, event: StreamsRowKeyboardEvent): void;
    togglePlayback(): void;
    loadEntry(entry: StreamEntry, autoplay: boolean): void;
    toggleTrim(): void;
    seek(seconds: number): void;
    seekAt(element: HTMLElement, clientX: number): void;
    exportWav(): void;
    exportRaw(): void;
    retryFailed(): void;
    attachIso(file: File): void;
    retryExtraction(): void;
    registerVisualizer(visualizer: StreamViz): () => void;
    drawVisualizer(visualizer: StreamViz): void;
    getDecoded(): DecodedStream | null;
}

export interface StreamsProviderProps {
    readonly session: DiscSession;
    readonly audio: AudioSession;
    readonly active: boolean;
    readonly lifetime: ResourceLifetime;
    readonly children: ReactNode;
    readonly onDiagnostics?: (read: () => StreamsDiagnostics) => () => void;
}

export const StreamsContext = createContext<StreamsContextValue | null>(null);
