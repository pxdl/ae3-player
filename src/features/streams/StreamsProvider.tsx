import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
    ReactElement,
} from "react";
import {
    StreamDecoder,
    type DecodedStream,
    type StreamCatalog,
    type StreamEntry,
} from "../../core/audio/streams.ts";
import type { StreamViz } from "../../core/audio/sviz.ts";
import { friendlyError } from "../../core/disc/disc.ts";
import { download } from "../../core/export/export.ts";
import { useWorkspaceShortcuts } from "../../shared/hooks/use-workspace-shortcuts.ts";
import { createSnapshotStore } from "../../shared/lib/snapshot-store.ts";
import type {
    SnapshotStore,
    StatusMessage,
} from "../../shared/lib/snapshot-store.ts";
import type { StreamsDiagnostics } from "./streams-diagnostics.ts";
import {
    StreamsContext,
    type StreamsContextValue,
    type StreamsRowKeyboardEvent,
    type StreamsOperationState,
    type StreamsProviderProps,
    type StreamsReadout,
} from "./streams-context.ts";
import {
    buildStreamRows,
    initialStreamFolds,
    streamExportName,
    streamRowId,
    streamSource,
    type StreamRow,
} from "./streams-utils.ts";

const INITIAL_OPERATION: StreamsOperationState = {
    status: null,
    progress: null,
    loading: false,
    extracting: false,
    busy: false,
    failedOperation: null,
};

const INITIAL_READOUT: StreamsReadout = {
    position: 0,
    duration: 0,
    playing: false,
    finished: false,
};

type LoadRetry = {
    readonly kind: "load";
    readonly entry: StreamEntry;
};

type ExportRetry = {
    readonly kind: "wav" | "raw";
    readonly name: string;
    readonly trim: boolean;
};

function message(kind: StatusMessage["kind"], text: string): StatusMessage {
    return { kind, text };
}

type StreamCallbackTarget = {
    onended: (() => void) | null;
    onerror: ((cause: Error) => void) | null;
};

function bindStreamCallbacks(
    player: StreamCallbackTarget,
    ended: () => void,
    failed: (cause: Error) => void,
): () => void {
    const previousEnded = player.onended;
    const previousError = player.onerror;
    player.onended = ended;
    player.onerror = failed;
    return () => {
        if (player.onended === ended) player.onended = previousEnded;
        if (player.onerror === failed) player.onerror = previousError;
    };
}

export function StreamsProvider({
    session,
    audio,
    active,
    lifetime,
    children,
    onDiagnostics,
}: StreamsProviderProps): ReactElement {
    const [catalog, setCatalog] = useState<StreamCatalog | null>(null);
    const [source, setSourceState] = useState("");
    const [search, setSearchState] = useState("");
    const [folded, setFolded] = useState<ReadonlySet<string>>(() => new Set());
    const [selectedRowId, setSelectedRowId] = useState<string | null>(null);
    const [loadedName, setLoadedName] = useState<string | null>(null);
    const [trim, setTrimState] = useState(true);

    const sessionRef = useRef(session);
    const lifetimeRef = useRef(lifetime);
    const catalogRef = useRef<StreamCatalog | null>(null);
    const catalogRequestRef = useRef<Promise<void> | null>(null);
    const decoderRef = useRef<StreamDecoder | null>(null);
    const decoderEpochRef = useRef(0);
    const trimRef = useRef(true);
    const selectedIndexRef = useRef(0);
    const rowsRef = useRef<readonly StreamRow[]>([]);
    const foldedRef = useRef<ReadonlySet<string>>(new Set());
    const extractingRef = useRef(false);
    const extractionPromiseRef = useRef<Promise<void> | null>(null);
    const attachPromiseRef = useRef<Promise<void> | null>(null);
    const attachingRef = useRef(false);
    const lastLoadRef = useRef<LoadRetry | null>(null);
    const lastExportRef = useRef<ExportRetry | null>(null);
    const visualizerRef = useRef<StreamViz | null>(null);
    const operation = useState<SnapshotStore<StreamsOperationState>>(
        () => createSnapshotStore(INITIAL_OPERATION),
    )[0];
    const readout = useState<SnapshotStore<StreamsReadout>>(
        () => createSnapshotStore(INITIAL_READOUT),
    )[0];

    const sources = useMemo(() => {
        if (!catalog) return [];
        return [...new Set(catalog.entries.map(entry => streamSource(entry.name)))].sort(
            (a, b) => a.localeCompare(b),
        );
    }, [catalog]);
    const multipleSources = sources.length > 1;
    const rows = useMemo(
        () => buildStreamRows(catalog, source, search, folded),
        [catalog, folded, search, source],
    );
    const matchingIndex = selectedRowId === null
        ? -1
        : rows.findIndex(row => streamRowId(row) === selectedRowId);
    const selectedIndex = matchingIndex < 0 ? 0 : matchingIndex;
    const selectedRow = rows[selectedIndex] ?? null;

    useEffect(() => {
        sessionRef.current = session;
        lifetimeRef.current = lifetime;
        rowsRef.current = rows;
        selectedIndexRef.current = selectedIndex;
        foldedRef.current = folded;
        trimRef.current = trim;
    }, [folded, lifetime, rows, selectedIndex, session, trim]);

    const updateOperation = useCallback(
        (patch: Partial<StreamsOperationState>): void => {
            operation.publish({ ...operation.getSnapshot(), ...patch });
        },
        [operation],
    );

    const publishReadout = useCallback((): void => {
        const player = audio.stream;
        const duration = player.dur();
        const position = Math.min(player.pos(), duration);
        const playing = player.playing();
        const next: StreamsReadout = {
            position,
            duration,
            playing,
            finished: Boolean(duration > 0 && !playing && position >= duration),
        };
        const previous = readout.getSnapshot();
        if (previous.position === next.position
                && previous.duration === next.duration
                && previous.playing === next.playing
                && previous.finished === next.finished)
            return;
        readout.publish(next);
    }, [audio, readout]);

    const isCurrent = useCallback((): boolean =>
        sessionRef.current === session && lifetimeRef.current.isCurrent(), [session]);
    const isDecoderCurrent = useCallback((epoch: number): boolean =>
        decoderEpochRef.current === epoch && isCurrent(), [isCurrent]);


    const disposeDecoder = useCallback((): Promise<void> => {
        const decoder = decoderRef.current;
        decoderRef.current = null;
        decoder?.dispose();
        const pendingCatalog = catalogRequestRef.current;
        const extraction = extractionPromiseRef.current;
        const attachment = attachPromiseRef.current;
        return Promise.all([
            pendingCatalog?.catch(() => undefined),
            extraction?.catch(() => undefined),
            attachment?.catch(() => undefined),
        ]).then(() => undefined);
    }, []);
    const invalidateDecoder = useCallback((): void => {
        decoderEpochRef.current++;
    }, []);
    useEffect(() => {
        invalidateDecoder();
        const unregister = lifetime.register(disposeDecoder);
        return () => {
            invalidateDecoder();
            unregister();
            void disposeDecoder();
        };
    }, [disposeDecoder, invalidateDecoder, lifetime]);

    const installCatalog = useCallback((next: StreamCatalog): void => {
        catalogRef.current = next;
        setCatalog(next);
        setFolded(initialStreamFolds(next));
        setSelectedRowId(null);
        const nextSources = [...new Set(next.entries.map(entry => streamSource(entry.name)))];
        setSourceState(previous => nextSources.includes(previous) ? previous : "");
        const warning = session.streams.persistenceWarning;
        updateOperation({
            status: warning
                ? message("warning", `${next.entries.length} streams loaded. ${warning}`)
                : message("info", `${next.entries.length} streams loaded. Select one to play.`),
            progress: null,
            extracting: false,
            failedOperation: null,
        });
    }, [session, updateOperation]);
    const extractStreams = useCallback(async (): Promise<void> => {
        if (!isCurrent() || extractingRef.current) return;
        extractingRef.current = true;
        updateOperation({
            status: message("info", "Reading stream sources…"),
            progress: { done: 0, total: 0, label: "Reading stream sources" },
            extracting: true,
            failedOperation: null,
        });
        try {
            const next = await session.streams.extract((done, total, name) => {
                if (!isCurrent()) return;
                updateOperation({
                    status: message("info", `Reading ${name}`),
                    progress: { done, total, label: "Reading stream sources" },
                    extracting: true,
                    failedOperation: null,
                });
            });
            if (!isCurrent()) return;
            installCatalog(next);
        } catch (cause) {
            if (!isCurrent()) return;
            updateOperation({
                status: message("error", friendlyError(cause)),
                progress: null,
                extracting: false,
                failedOperation: "extract",
            });
        } finally {
            extractingRef.current = false;
            if (isCurrent() && operation.getSnapshot().extracting)
                updateOperation({ extracting: false });
        }
    }, [installCatalog, isCurrent, operation, session, updateOperation]);
    const runExtract = useCallback((): Promise<void> => {
        const existing = extractionPromiseRef.current;
        if (existing) return existing;
        const pending = extractStreams();
        extractionPromiseRef.current = pending;
        const clear = (): void => {
            if (extractionPromiseRef.current === pending)
                extractionPromiseRef.current = null;
        };
        void pending.then(clear, clear);
        return pending;
    }, [extractStreams]);

    const ensureCatalog = useCallback(async (): Promise<void> => {
        if (!isCurrent() || catalogRef.current) return;
        const existing = catalogRequestRef.current;
        if (existing) return existing;
        const pending = (async (): Promise<void> => {
            try {
                const cached = await session.streams.cached();
                if (!isCurrent()) return;
                if (cached) {
                    installCatalog(cached);
                    return;
                }
                if (session.streams.hasIso()) {
                    await runExtract();
                    return;
                }
                updateOperation({
                    status: message(
                        "warning",
                        session.streams.persistenceWarning
                            ?? "Reconnect the same ISO to load the stream sources.",
                    ),
                    progress: null,
                    failedOperation: null,
                });
            } catch (cause) {
                if (!isCurrent()) return;
                updateOperation({
                    status: message("error", friendlyError(cause)),
                    progress: null,
                    failedOperation: "catalog",
                });
            }
        })();
        catalogRequestRef.current = pending;
        const clear = (): void => {
            if (catalogRequestRef.current === pending)
                catalogRequestRef.current = null;
        };
        void pending.then(clear, clear);
        return pending;
    }, [runExtract, installCatalog, isCurrent, session, updateOperation]);

    useEffect(() => {
        if (active) void ensureCatalog();
    }, [active, ensureCatalog]);

    useEffect(() => {
        const player = audio.stream;
        const ended = (): void => {
            publishReadout();
            if (isCurrent())
                updateOperation({ status: message("info", "Stream playback finished."), failedOperation: null });
        };
        const failed = (cause: Error): void => {
            publishReadout();
            if (isCurrent()) {
                updateOperation({
                    status: message("error", `Stream playback failed: ${friendlyError(cause)}`),
                    failedOperation: "load",
                });
            }
        };
        return bindStreamCallbacks(player, ended, failed);
    }, [audio, isCurrent, publishReadout, updateOperation]);

    useEffect(() => {
        if (!active) return;
        publishReadout();
        const timer = window.setInterval(publishReadout, 100);
        return () => window.clearInterval(timer);
    }, [active, publishReadout]);

    const setSearch = useCallback((value: string): void => {
        setSearchState(value);
        setSelectedRowId(null);
    }, []);

    const setSource = useCallback((value: string): void => {
        setSourceState(value);
        setSelectedRowId(null);
    }, []);

    const selectRow = useCallback((index: number): void => {
        const rows = rowsRef.current;
        if (rows.length === 0) {
            setSelectedRowId(null);
            return;
        }
        const selected = rows[Math.min(Math.max(index, 0), rows.length - 1)];
        setSelectedRowId(selected ? streamRowId(selected) : null);
    }, []);

    const toggleFold = useCallback((id: string): void => {
        setFolded(previous => {
            const next = new Set(previous);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    }, []);

    const loadEntry = useCallback(async (entry: StreamEntry, autoplay: boolean): Promise<void> => {
        const currentOperation = operation.getSnapshot();
        if (!isCurrent() || currentOperation.loading || currentOperation.extracting) return;
        const decoderEpoch = decoderEpochRef.current;
        let playIntent: number | null = null;
        if (autoplay) {
            audio.activateStream();
            playIntent = audio.playIntent;
        }
        lastLoadRef.current = { kind: "load", entry };
        updateOperation({
            status: message("info", `Loading ${entry.name}…`),
            progress: null,
            loading: true,
            failedOperation: null,
        });
        try {
            const bytes = await session.streams.read(entry.name);
            if (!isDecoderCurrent(decoderEpoch)) return;
            if (!bytes)
                throw new Error(`Missing stream ${entry.name}; reconnect the same ISO and try again.`);
            const decoder = decoderRef.current ?? new StreamDecoder();
            decoderRef.current = decoder;
            const decoded = await decoder.decode(entry.name, bytes);
            if (!isDecoderCurrent(decoderEpoch)) return;
            audio.stream.load(decoded, trimRef.current);
            setLoadedName(entry.name);
            visualizerRef.current?.set(decoded, trimRef.current);
            publishReadout();
            if (autoplay && playIntent === audio.playIntent) audio.stream.play();
            publishReadout();
            updateOperation({
                status: message("info", `Loaded ${entry.name}.`),
                loading: false,
                failedOperation: null,
            });
        } catch (cause) {
            if (!isDecoderCurrent(decoderEpoch)) return;
            updateOperation({
                status: message("error", friendlyError(cause)),
                loading: false,
                failedOperation: "load",
            });
        } finally {
            if (isDecoderCurrent(decoderEpoch) && operation.getSnapshot().loading)
                updateOperation({ loading: false });
        }
    }, [audio, isCurrent, isDecoderCurrent, operation, publishReadout, session, updateOperation]);

    const togglePlayback = useCallback((): void => {
        const player = audio.stream;
        const currentOperation = operation.getSnapshot();
        if (!isCurrent() || currentOperation.loading || currentOperation.extracting) return;
        if (!player.decoded()) {
            let index = selectedIndexRef.current;
            while (index < rowsRef.current.length
                    && rowsRef.current[index]?.kind !== "entry") index++;
            const row = rowsRef.current[index];
            if (row?.kind === "entry") {
                setSelectedRowId(streamRowId(row));
                void loadEntry(row.entry, true);
            }
            return;
        }
        if (player.playing()) {
            player.pause();
        } else {
            audio.activateStream();
            player.play();
        }
        publishReadout();

    }, [audio, isCurrent, loadEntry, operation, publishReadout]);
    const toggleTrim = useCallback((): void => {
        if (!audio.stream.decoded()) return;
        const next = !trimRef.current;
        trimRef.current = next;
        setTrimState(next);
        audio.stream.setTrim(next);
        visualizerRef.current?.set(audio.stream.decoded(), next);
        publishReadout();
    }, [audio, publishReadout]);

    const seek = useCallback((seconds: number): void => {
        const player = audio.stream;
        if (!player.decoded()) return;
        player.seek(seconds);
        publishReadout();
    }, [audio, publishReadout]);

    const seekAt = useCallback((element: HTMLElement, clientX: number): void => {
        const duration = audio.stream.dur();
        if (!audio.stream.decoded() || duration <= 0) return;
        const bounds = element.getBoundingClientRect();
        if (bounds.width <= 0) return;
        const ratio = Math.max(0, Math.min(1, (clientX - bounds.left) / bounds.width));
        seek(ratio * duration);
    }, [audio, seek]);

    const exportRaw = useCallback(async (): Promise<void> => {
        const decoded = audio.stream.decoded();
        if (!isCurrent() || !decoded || operation.getSnapshot().busy) return;
        const name = decoded.name;
        lastExportRef.current = { kind: "raw", name, trim: trimRef.current };
        updateOperation({
            status: message("info", `Exporting ${name}…`),
            progress: null,
            busy: true,
            failedOperation: null,
        });
        try {
            const bytes = await session.streams.read(name);
            if (!isCurrent()) return;
            if (!bytes) throw new Error(`Missing stream ${name}; reconnect the same ISO and try again.`);
            download(bytes, streamExportName(name, multipleSources), "application/octet-stream");
            updateOperation({
                status: message("info", `Exported ${name}.`),
                failedOperation: null,
            });
        } catch (cause) {
            if (isCurrent())
                updateOperation({ status: message("error", friendlyError(cause)), failedOperation: "raw" });
        } finally {
            if (isCurrent()) updateOperation({ busy: false });
        }
    }, [audio, isCurrent, multipleSources, operation, session, updateOperation]);

    const exportWav = useCallback(async (): Promise<void> => {
        const decoded = audio.stream.decoded();
        const currentTrim = trimRef.current;
        if (!isCurrent() || !decoded || operation.getSnapshot().busy) return;
        const decoderEpoch = decoderEpochRef.current;
        const name = decoded.name;
        lastExportRef.current = { kind: "wav", name, trim: currentTrim };
        const file = `${streamExportName(name, multipleSources).replace(/\.x$/i, "")}${
            currentTrim ? "_trim" : ""}.wav`;
        updateOperation({
            status: message("info", `Exporting ${file}…`),
            progress: null,
            busy: true,
            failedOperation: null,
        });
        try {
            const bytes = await session.streams.read(name);
            if (!isDecoderCurrent(decoderEpoch)) return;
            if (!bytes) throw new Error(`Missing stream ${name}; reconnect the same ISO and try again.`);
            const decoder = decoderRef.current ?? new StreamDecoder();
            decoderRef.current = decoder;
            const wav = await decoder.wav(name, bytes, currentTrim);
            if (!isDecoderCurrent(decoderEpoch)) return;
            download(wav, file, "audio/wav");
            updateOperation({
                status: message("info", `Exported ${file}.`),
                failedOperation: null,
            });
        } catch (cause) {
            if (!isDecoderCurrent(decoderEpoch)) return;
            updateOperation({ status: message("error", friendlyError(cause)), failedOperation: "wav" });
        } finally {
            if (isDecoderCurrent(decoderEpoch)) updateOperation({ busy: false });
        }
    }, [audio, isCurrent, isDecoderCurrent, multipleSources, operation, session, updateOperation]);

    const retryExtraction = useCallback((): void => {
        void runExtract();
    }, [runExtract]);

    const retryFailed = useCallback((): void => {
        const failed = operation.getSnapshot().failedOperation;
        if (failed === "catalog" || failed === "extract") {
            if (session.streams.hasIso()) void runExtract();
            else void ensureCatalog();
            return;
        }
        const load = lastLoadRef.current;
        if (failed === "load" && load) {
            void loadEntry(load.entry, true);
            return;
        }
        const exportJob = lastExportRef.current;
        if (failed === "wav" && exportJob?.kind === "wav") {
            void exportWav();
            return;
        }
        if (failed === "raw" && exportJob?.kind === "raw") void exportRaw();
    }, [ensureCatalog, exportRaw, exportWav, loadEntry, operation, runExtract, session]);

    const attachIso = useCallback(async (file: File): Promise<void> => {
        if (!isCurrent() || attachingRef.current) return;
        attachingRef.current = true;
        updateOperation({
            status: message("info", "Reading disc…"),
            progress: null,
            loading: true,
            failedOperation: null,
        });
        const pending = session.streams.attachIso(file);
        attachPromiseRef.current = pending;
        try {
            await pending;
            if (!isCurrent()) return;
            await runExtract();
        } catch (cause) {
            if (isCurrent()) {
                updateOperation({
                    status: message("error", friendlyError(cause)),
                    failedOperation: session.streams.hasIso() ? "extract" : "attach",
                });
            }
        } finally {
            if (attachPromiseRef.current === pending) attachPromiseRef.current = null;
            attachingRef.current = false;
            if (isCurrent()) updateOperation({ loading: false });
        }
    }, [isCurrent, runExtract, session, updateOperation]);

    const handleRowKeyDown = useCallback((index: number, event: StreamsRowKeyboardEvent): void => {
        const row = rowsRef.current[index];
        if (!row) return;
        let handled = true;
        if (event.key === "ArrowUp") {
            selectRow(index - 1);
        } else if (event.key === "ArrowDown") {
            selectRow(index + 1);
        } else if (event.key === "ArrowRight") {
            if (row.kind !== "entry" && foldedRef.current.has(row.id)) toggleFold(row.id);
            else handled = false;
        } else if (event.key === "ArrowLeft") {
            if (row.kind === "entry") {
                for (let i = index - 1; i >= 0; i--) {
                    const candidate = rowsRef.current[i];
                    if (candidate?.kind !== "entry") {
                        selectRow(i);
                        break;
                    }
                }
            } else if (!foldedRef.current.has(row.id)) {
                toggleFold(row.id);
            } else if (row.kind === "group") {
                for (let i = index - 1; i >= 0; i--) {
                    if (rowsRef.current[i]?.kind === "section") {
                        selectRow(i);
                        break;
                    }
                }
            } else {
                handled = false;
            }
        } else {
            handled = false;
        }
        if (handled) {
            event.preventDefault();
            event.stopPropagation();
        }
    }, [selectRow, toggleFold]);

    const registerVisualizer = useCallback((visualizer: StreamViz): (() => void) => {
        visualizerRef.current = visualizer;
        visualizer.set(audio.stream.decoded(), trimRef.current);
        return () => {
            if (visualizerRef.current === visualizer) visualizerRef.current = null;
        };
    }, [audio]);

    const drawVisualizer = useCallback((visualizer: StreamViz): void => {
        const duration = audio.stream.dur();
        visualizer.draw(duration > 0 ? audio.stream.pos() / duration : 0);
    }, [audio]);

    const getDecoded = useCallback((): DecodedStream | null => audio.stream.decoded(), [audio]);

    const context = useMemo<StreamsContextValue>(() => ({
        active,
        catalog,
        rows,
        selectedIndex,
        selectedRow,
        search,
        source,
        sources,
        multipleSources,
        folded,
        loadedName,
        trim,
        hasIso: session.streams.hasIso(),
        persistenceWarning: session.streams.persistenceWarning,
        operation,
        readout,
        setSearch,
        setSource,
        selectRow,
        toggleFold,
        handleRowKeyDown,
        togglePlayback,
        loadEntry: (entry, autoplay) => { void loadEntry(entry, autoplay); },
        toggleTrim,
        seek,
        seekAt,
        exportWav: () => { void exportWav(); },
        exportRaw: () => { void exportRaw(); },
        retryFailed,
        attachIso: file => { void attachIso(file); },
        retryExtraction,
        registerVisualizer,
        drawVisualizer,
        getDecoded,
    }), [
        active,
        attachIso,
        catalog,
        drawVisualizer,
        exportRaw,
        exportWav,
        folded,
        getDecoded,
        handleRowKeyDown,
        loadEntry,
        loadedName,
        multipleSources,
        operation,
        readout,
        registerVisualizer,
        retryExtraction,
        retryFailed,
        rows,
        search,
        seek,
        selectRow,
        seekAt,
        selectedIndex,
        selectedRow,
        session,
        setSearch,
        setSource,
        source,
        sources,
        toggleFold,
        togglePlayback,
        toggleTrim,
        trim,
    ]);

    const readDiagnostics = useCallback((): StreamsDiagnostics => {
        const currentOperation = operation.getSnapshot();
        return {
            sSel: selectedIndexRef.current,
            sPlayingName: loadedName,
            sLoading: currentOperation.loading,
            sTrim: trimRef.current,
            sBusy: currentOperation.busy,
            rows: rowsRef.current.length,
            folded: foldedRef.current.size,
        };
    }, [loadedName, operation]);

    useEffect(() => {
        if (!onDiagnostics) return;
        return onDiagnostics(readDiagnostics);
    }, [onDiagnostics, readDiagnostics]);

    useWorkspaceShortcuts(active, event => {
        switch (event.key) {
            case " ":
                togglePlayback();
                event.preventDefault();
                break;
            case "ArrowUp":
                selectRow(selectedIndexRef.current - 1);
                event.preventDefault();
                break;
            case "ArrowDown":
                selectRow(selectedIndexRef.current + 1);
                event.preventDefault();
                break;
            case "ArrowLeft":
            case "ArrowRight": {
                const row = rowsRef.current[selectedIndexRef.current];
                if (row) {
                    handleRowKeyDown(selectedIndexRef.current, event);
                    if (event.defaultPrevented) break;
                }
                return;
            }
            case "Enter": {
                const row = rowsRef.current[selectedIndexRef.current];
                if (!row) return;
                if (row.kind === "entry") void loadEntry(row.entry, true);
                else toggleFold(row.id);
                event.preventDefault();
                break;
            }
            case "t":
            case "T":
                toggleTrim();
                event.preventDefault();
                break;
            case "e":
            case "E":
                void exportWav();
                event.preventDefault();
                break;
            case "x":
            case "X":
                void exportRaw();
                event.preventDefault();
                break;
            default:
                return;
        }
    });

    return <StreamsContext.Provider value={context}>{children}</StreamsContext.Provider>;
}
