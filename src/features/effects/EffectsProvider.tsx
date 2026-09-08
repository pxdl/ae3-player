import {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
} from "react";
import type { ReactElement, ReactNode } from "react";
import type { AudioSession } from "../../core/audio/audio-session.ts";
import type { Snapshot } from "../../core/audio/player.ts";
import type {
    SeBankEntry,
    SeCatalog,
    SeMeasureFiles,
    SeRequestInfo,
} from "../../core/audio/se.ts";
import { SeInspector } from "../../core/audio/se.ts";
import type { DiscSession } from "../../core/disc/disc.ts";
import { download, Exporter, type SeExportOpts } from "../../core/export/export.ts";
import { storeZip } from "../../core/export/zip.ts";
import { technicalReason } from "../../shared/lib/errors.ts";
import { useStore } from "../../shared/hooks/use-store.ts";
import type { ResourceLifetime } from "../../shared/lib/resource-lifetime.ts";
import type { ProgressState, StatusMessage } from "../../shared/lib/snapshot-store.ts";
import {
    EffectsContext,
    type EffectsConfig,
    type EffectsContextValue,
    type EffectsExportMode,
    type EffectsMeasurement,
    type EffectsTransport,
} from "./effects-context.ts";
import type { EffectsDiagnostics } from "./effects-diagnostics.ts";
import {
    buildEffectsRows,
    cloneMeasureFiles,
    currentSnapshotFrame,
    displayFrame,
    effectExportName,
    engineConfig,
    eventCountLabel,
    eventFrames,
    exportSeconds,
    infoLengthLabel,
    isNeedsExportCap,
    LOOP_FOREVER,
    rowIdentity,
    rowKey,
    seekDomain,
    sourceDirectory,
    sourceStatusLabel,
    type EffectsRow,
    SE_SEEK_LIMIT,
} from "./effects-domain.ts";

export interface EffectsProviderProps {
    session: DiscSession;
    audio: AudioSession;
    active: boolean;
    lifetime: ResourceLifetime;
    children: ReactNode;
    onDiagnostics?: (read: () => EffectsDiagnostics) => () => void;
}

interface CatalogRequest {
    readonly session: DiscSession;
    readonly promise: Promise<void>;
}

interface MeasurementState {
    readonly frames: number | null;
    readonly estimated: boolean;
    readonly sustained: boolean;
    readonly measuring: boolean;
    readonly error: string | null;
}

function messageFromError(error: unknown): string {
    return technicalReason(error);
}

function cancelledError(): Error {
    if (typeof DOMException === "function")
        return new DOMException("Effects operation superseded", "AbortError");
    const error = new Error("Effects operation superseded");
    error.name = "AbortError";
    return error;
}

class EffectsExporter {
    private readonly instance = new Exporter();

    get busy(): boolean {
        return this.instance.busy;
    }

    setStatusHandler(handler: ((message: string, isError: boolean) => void) | null): void {
        this.instance.onstatus = handler;
    }

    se(name: string, assets: SeMeasureFiles, options: SeExportOpts): void {
        this.instance.se(name, assets, options);
    }

    dispose(): void {
        this.instance.dispose();
    }
}

export function EffectsProvider({
    session,
    audio,
    active,
    lifetime,
    children,
    onDiagnostics,
}: EffectsProviderProps): ReactElement {
    const inspector = useState(() => new SeInspector())[0];
    const exporter = useState(() => new EffectsExporter())[0];
    const audioState = useStore(audio.state);
    const [catalog, setCatalog] = useState<SeCatalog | null>(null);
    const [catalogPhase, setCatalogPhase] = useState<EffectsContextValue["catalogPhase"]>("idle");
    const [catalogMessage, setCatalogMessage] = useState<StatusMessage | null>(null);
    const [catalogProgress, setCatalogProgress] = useState<ProgressState | null>(null);
    const [search, setSearch] = useState("");
    const [sourceFilter, setSourceFilter] = useState("");
    const [openBank, setOpenBank] = useState<string | null>(null);
    const [shape, setShape] = useState<Uint16Array | null>(null);
    const [details, setDetails] = useState<(SeRequestInfo | null)[][] | null>(null);
    const [selectedKey, setSelectedKey] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);
    const [status, setStatus] = useState<StatusMessage | null>(null);
    const [progress, setProgress] = useState<ProgressState | null>(null);
    const [playingRow, setPlayingRow] = useState<Extract<EffectsRow, { kind: "cue" }> | null>(null);
    const [playingInfo, setPlayingInfo] = useState<SeRequestInfo | null>(null);
    const [measurement, setMeasurement] = useState<MeasurementState>({
        frames: null,
        estimated: false,
        sustained: false,
        measuring: false,
        error: null,
    });
    const [config, setConfig] = useState<EffectsConfig>({
        volume: 64,
        exact: true,
        gaussian: true,
        revDepth: 30,
        loop: true,
    });
    const configRef = useRef<EffectsConfig>(config);
    const [exportBusy, setExportBusy] = useState(false);
    const [visualizerReset, setVisualizerReset] = useState(0);
    const [displayFrameState, setDisplayFrameState] = useState(0);
    const snapshotRef = useRef<Snapshot | null>(null);
    const catalogRequestRef = useRef<CatalogRequest | null>(null);
    const pendingStoreOperationsRef = useRef(new Set<Promise<void>>());
    const trackStoreOperation = useCallback((operation: Promise<void>): Promise<void> => {
        pendingStoreOperationsRef.current.add(operation);
        void operation.then(
            () => pendingStoreOperationsRef.current.delete(operation),
            () => pendingStoreOperationsRef.current.delete(operation),
        );
        return operation;
    }, []);
    const measurementTokenRef = useRef(0);
    const loadTokenRef = useRef(0);

    const currentInfo = useCallback((row: EffectsRow | null = playingRow): SeRequestInfo | null => {
        if (!row || row.kind !== "cue") return null;
        if (playingRow && rowKey(row) === rowKey(playingRow)) return playingInfo;
        if (row.entry.name !== openBank) return null;
        return details?.[row.bank]?.[row.request] ?? null;
    }, [details, openBank, playingInfo, playingRow]);

    const rows = useMemo(() => buildEffectsRows(
        catalog?.entries ?? [],
        search,
        sourceFilter,
        openBank,
        shape,
    ), [catalog, openBank, search, shape, sourceFilter]);

    const selectedIndex = selectedKey === null
        ? (rows.length > 0 ? 0 : -1)
        : rows.findIndex(row => rowKey(row) === selectedKey);
    const selectedRow = selectedIndex >= 0 ? rows[selectedIndex] ?? null : null;

    const sources = useMemo(() => {
        const names = new Set<string>();
        for (const entry of catalog?.entries ?? []) names.add(sourceDirectory(entry.name));
        names.delete("");
        return [...names].sort((a, b) => a.localeCompare(b));
    }, [catalog]);
    const multipleSources = sources.length > 1;

    const targetIsCurrent = useCallback((target: DiscSession): boolean =>
        target === session && lifetime.isCurrent(), [lifetime, session]);

    const beginExtraction = useCallback((target: DiscSession): Promise<void> => {
        const operation = (async (): Promise<void> => {
            if (!targetIsCurrent(target)) return;
            setCatalogPhase("extracting");
            setCatalogMessage(null);
            setCatalogProgress({ done: 0, total: 0, label: "Preparing Effects scan…" });
            try {
                const next = await target.se.extract((done, total, name) => {
                    if (!targetIsCurrent(target)) return;
                    setCatalogProgress({ done, total, label: `Extracting ${name}` });
                });
                if (!targetIsCurrent(target)) return;
                setCatalog(next);
                setCatalogPhase("ready");
                setCatalogProgress(null);
                setCatalogMessage(target.se.persistenceWarning
                    ? { kind: "warning", text: target.se.persistenceWarning }
                    : null);
                setStatus({ kind: "info", text: `${next.entries.length} Effects banks ready` });
            } catch (error) {
                if (!targetIsCurrent(target)) return;
                setCatalogPhase("error");
                setCatalogProgress(null);
                setCatalogMessage({ kind: "error", text: messageFromError(error) });
            }
        })();
        const tracked = trackStoreOperation(operation);
        catalogRequestRef.current = { session: target, promise: tracked };
        void tracked.finally(() => {
            if (catalogRequestRef.current?.promise === tracked)
                catalogRequestRef.current = null;
        });
        return tracked;
    }, [targetIsCurrent, trackStoreOperation]);

    const beginCatalogLoad = useCallback((target: DiscSession, forceExtract = false): Promise<void> => {
        const existing = catalogRequestRef.current;
        if (existing?.session === target) return existing.promise;
        const operation = (async (): Promise<void> => {
            if (!targetIsCurrent(target)) return;
            if (!forceExtract) {
                setCatalogPhase("loading");
                setCatalogProgress({ done: 0, total: 0, label: "Loading Effects index…" });
            }
            try {
                const cached = forceExtract ? null : await target.se.cached();
                if (!targetIsCurrent(target)) return;
                if (cached) {
                    setCatalog(cached);
                    setCatalogPhase("ready");
                    setCatalogProgress(null);
                    setCatalogMessage(target.se.persistenceWarning
                        ? { kind: "warning", text: target.se.persistenceWarning }
                        : null);
                    return;
                }
                if (!target.se.hasIso()) {
                    setCatalogPhase("idle");
                    setCatalogProgress(null);
                    setCatalogMessage({
                        kind: "warning",
                        text: target.se.persistenceWarning
                            ?? "Reconnect the same ISO to load the Effects sources.",
                    });
                    return;
                }
                await beginExtraction(target);
            } catch (error) {
                if (!targetIsCurrent(target)) return;
                setCatalogPhase("error");
                setCatalogProgress(null);
                setCatalogMessage({ kind: "error", text: messageFromError(error) });
            }
        })();
        const tracked = trackStoreOperation(operation);
        catalogRequestRef.current = { session: target, promise: tracked };
        void tracked.finally(() => {
            if (catalogRequestRef.current?.promise === tracked)
                catalogRequestRef.current = null;
        });
        return tracked;
    }, [beginExtraction, targetIsCurrent, trackStoreOperation]);


    useEffect(() => {
        if (!active || catalog) return;
        void beginCatalogLoad(session);
    }, [active, beginCatalogLoad, catalog, session]);

    useEffect(() => {
        const unsubscribe = audio.subscribeSnapshots("se", snapshot => {
            snapshotRef.current = snapshot;
            if (snapshot.done) setDisplayFrameState(currentSnapshotFrame(snapshot));
        });
        return unsubscribe;
    }, [audio]);

    useEffect(() => {
        if (!active || audioState.mode !== "se" || !audioState.playing) return;
        const timer = window.setInterval(() => {
            setDisplayFrameState(currentSnapshotFrame(snapshotRef.current));
        }, 100);
        return () => window.clearInterval(timer);
    }, [active, audioState.mode, audioState.playing]);
    
    useEffect(() => {
        if (!audioState.finished || !playingRow) return;
        const frame = snapshotRef.current?.pos ?? 0;
        if (frame <= 0) return;
        setMeasurement(previous => ({
            ...previous,
            frames: frame,
            estimated: false,
            measuring: false,
            error: null,
        }));
    }, [audioState.finished, playingRow]);

    const resourceEffectTokenRef = useRef<{ remounted: boolean } | null>(null);
    useEffect(() => {
        const previousToken = resourceEffectTokenRef.current;
        if (previousToken) previousToken.remounted = true;
        const token = { remounted: false };
        resourceEffectTokenRef.current = token;
        const unregisterInspector = lifetime.register(() => inspector.dispose());
        const unregisterExporter = lifetime.register(() => exporter.dispose());
        return () => {
            unregisterInspector();
            unregisterExporter();
            void Promise.resolve().then(() => {
                if (!token.remounted) {
                    inspector.dispose();
                    exporter.dispose();
                }
            });
        };
    }, [exporter, inspector, lifetime]);

    useEffect(() => {
        const unregister = lifetime.register(async () => {
            const pending = [...pendingStoreOperationsRef.current];
            await Promise.allSettled(pending);
        });
        return unregister;
    }, [lifetime]);

    const readDiagnostics = useCallback((): EffectsDiagnostics => ({
        seSel: selectedIndex < 0 ? 0 : selectedIndex,
        seOpenBank: openBank,
        seLoading: loading,
        seBusy: exportBusy,
        sePlaying: rowIdentity(playingRow),
        rows: rows.length,
        shape: shape ? [...shape] : null,
        catalogEntries: catalog?.entries.length ?? 0,
        sourceFilter,
        search,
        exact: config.exact,
        gaussian: config.gaussian,
        volume: config.volume,
        revDepth: config.revDepth,
        loop: config.loop,
        measuredFrames: measurement.frames,
        measuredEstimated: measurement.estimated,
        measuring: measurement.measuring,
        measurementError: measurement.error,
    }), [catalog, config, exportBusy, loading, measurement, openBank, rows.length, search, selectedIndex, shape, sourceFilter, playingRow]);

    useEffect(() => {
        if (!onDiagnostics) return;
        return onDiagnostics(readDiagnostics);
    }, [onDiagnostics, readDiagnostics]);

    const setCatalogSource = useCallback((value: string): void => {
        setSourceFilter(value);
    }, []);

    const extract = useCallback((): void => {
        if (!targetIsCurrent(session) || loading) return;
        void beginCatalogLoad(session, true);
    }, [beginCatalogLoad, loading, session, targetIsCurrent]);

    const attachIso = useCallback((file: File): void => {
        const target = session;
        if (!target || loading) return;
        setCatalogPhase("loading");
        setCatalogMessage(null);
        setCatalogProgress({ done: 0, total: 0, label: "Reading ISO…" });
        const operation = (async (): Promise<void> => {
            try {
                await target.se.attachIso(file);
                if (!targetIsCurrent(target)) return;
                setCatalog(null);
                setOpenBank(null);
                setShape(null);
                setDetails(null);
                await beginCatalogLoad(target, true);
            } catch (error) {
                if (!targetIsCurrent(target)) return;
                setCatalogPhase("error");
                setCatalogProgress(null);
                setCatalogMessage({ kind: "error", text: messageFromError(error) });
            }
        })();
        trackStoreOperation(operation);
    }, [beginCatalogLoad, loading, session, targetIsCurrent, trackStoreOperation]);

    const seSynthAssets = useCallback(async (target: DiscSession, entry: SeBankEntry): Promise<SeMeasureFiles> => {
        const files = await target.se.bank(entry);
        const [irx, libsd] = await Promise.all([
            target.read("irx/sg2iopm1.irx"),
            target.read("irx/libsd.irx"),
        ]);
        return { ...files, irx, libsd };
    }, []);

    const beginMeasurement = useCallback((
        target: DiscSession,
        row: Extract<EffectsRow, { kind: "cue" }>,
        assets: SeMeasureFiles,
        token: number,
    ): void => {
        setMeasurement(previous => ({
            ...previous,
            frames: null,
            estimated: false,
            sustained: false,
            measuring: true,
            error: null,
        }));
        void inspector.measure(
            cloneMeasureFiles(assets),
            row.bank,
            row.request,
            configRef.current.exact,
            configRef.current.revDepth,
        ).then(measure => {
            if (!targetIsCurrent(target) || token !== measurementTokenRef.current) return;
            setMeasurement({
                frames: measure.frames,
                estimated: measure.estimated,
                sustained: measure.sustained,
                measuring: false,
                error: null,
            });
        }).catch(error => {
            if (!targetIsCurrent(target) || token !== measurementTokenRef.current) return;
            const message = messageFromError(error);
            setMeasurement(previous => ({
                ...previous,
                measuring: false,
                error: message,
            }));
            setStatus({ kind: "error", text: `SE duration analysis unavailable: ${message}` });
        });
    }, [inspector, targetIsCurrent]);

    const refreshMeasurement = useCallback((row: Extract<EffectsRow, { kind: "cue" }> | null): void => {
        if (!row) return;
        const target = session;
        const token = ++measurementTokenRef.current;
        setMeasurement(previous => ({
            ...previous,
            frames: null,
            estimated: false,
            sustained: false,
            measuring: true,
            error: null,
        }));
        void seSynthAssets(target, row.entry).then(assets => {
            if (!targetIsCurrent(target) || token !== measurementTokenRef.current) return;
            beginMeasurement(target, row, assets, token);
        }).catch(error => {
            if (!targetIsCurrent(target) || token !== measurementTokenRef.current) return;
            const message = messageFromError(error);
            setMeasurement(previous => ({ ...previous, measuring: false, error: message }));
            setStatus({ kind: "error", text: `SE duration analysis unavailable: ${message}` });
        });
    }, [beginMeasurement, seSynthAssets, session, targetIsCurrent]);

    const loadCue = useCallback((row: Extract<EffectsRow, { kind: "cue" }>, autoplay: boolean): void => {
        const target = session;
        if (!targetIsCurrent(target) || loading) return;
        const info = currentInfo(row);
        const token = ++loadTokenRef.current;
        const measureToken = ++measurementTokenRef.current;
        setLoading(true);
        setProgress(null);
        setStatus({ kind: "info", text: `Loading ${row.entry.name} ${row.bank}:${row.request}…` });
        setVisualizerReset(value => value + 1);
        let playIntent: number | undefined;
        let loadPromise: Promise<{ warning: string }>;
        try {
            loadPromise = audio.loadEffect(
                async () => {
                    const assets = await seSynthAssets(target, row.entry);
                    if (!targetIsCurrent(target) || token !== loadTokenRef.current)
                        throw cancelledError();
                    beginMeasurement(target, row, assets, measureToken);
                    return assets;
                },
                row.bank,
                row.request,
                engineConfig(config.volume, config.revDepth, config.exact, config.gaussian, config.loop, info),
            );
            playIntent = audio.playIntent;
        } catch (error) {
            setLoading(false);
            setStatus({ kind: "error", text: messageFromError(error) });
            return;
        }
        void loadPromise.then(result => {
            if (!targetIsCurrent(target) || token !== loadTokenRef.current) return;
            setPlayingRow(row);
            setPlayingInfo(info);
            setVisualizerReset(value => value + 1);
            if (result.warning) {
                setStatus({ kind: "warning", text: result.warning });
            } else {
                setStatus({ kind: "info", text: `Loaded ${row.entry.name} ${row.bank}:${row.request}` });
            }
            if (autoplay) audio.play("se", playIntent);
        }).catch(error => {
            if (!targetIsCurrent(target) || token !== loadTokenRef.current) return;
            setStatus({ kind: "error", text: messageFromError(error) });
            setMeasurement(previous => ({ ...previous, measuring: false }));
        }).finally(() => {
            if (targetIsCurrent(target) && token === loadTokenRef.current)
                setLoading(false);
        });
    }, [audio, beginMeasurement, config, currentInfo, loading, seSynthAssets, session, targetIsCurrent]);

    const inspectBank = useCallback((row: Extract<EffectsRow, { kind: "bank" }>): void => {
        const target = session;
        if (!targetIsCurrent(target) || loading) return;
        if (openBank === row.entry.name) {
            setOpenBank(null);
            setShape(null);
            setDetails(null);
            return;
        }
        setLoading(true);
        setStatus({ kind: "info", text: `Reading ${row.entry.name} sequence table…` });
        void target.se.bank(row.entry).then(files => inspector.inspect(files)).then(inspection => {
            if (!targetIsCurrent(target)) return;
            setShape(inspection.requests);
            setDetails(inspection.details);
            setOpenBank(row.entry.name);
            setStatus({ kind: "info", text: `${row.entry.name}: sequence table ready` });
        }).catch(error => {
            if (targetIsCurrent(target)) setStatus({ kind: "error", text: messageFromError(error) });
        }).finally(() => {
            if (targetIsCurrent(target)) setLoading(false);
        });
    }, [inspector, loading, openBank, session, targetIsCurrent]);

    const toggleBank = useCallback((row: Extract<EffectsRow, { kind: "bank" }>): void => {
        setSelectedKey(rowKey(row));
        inspectBank(row);
    }, [inspectBank]);

    const selectRow = useCallback((index: number, play: boolean): void => {
        const row = rows[index];
        if (!row) return;
        setSelectedKey(rowKey(row));
        if (row.kind === "bank") inspectBank(row);
        else if (play) loadCue(row, true);
    }, [inspectBank, loadCue, rows]);

    const setVolume = useCallback((value: number): void => {
        const nextVolume = Math.max(1, Math.min(127, Math.round(value)));
        const nextConfig = { ...config, volume: nextVolume };
        configRef.current = nextConfig;
        setConfig(nextConfig);
        audio.set("songvol", nextVolume);
    }, [audio, config]);
    const toggleLoop = useCallback((): void => {
        const info = currentInfo(playingRow ?? selectedRow);
        if (info?.loop?.count !== 0) return;
        const loop = !config.loop;
        const nextConfig = { ...config, loop };
        configRef.current = nextConfig;
        setConfig(nextConfig);
        audio.set("loop", loop ? LOOP_FOREVER : 0);
        audio.seek(0);
    }, [audio, config, currentInfo, playingRow, selectedRow]);

    const toggleExact = useCallback((): void => {
        const exact = !config.exact;
        const nextConfig = { ...config, exact };
        configRef.current = nextConfig;
        setConfig(nextConfig);
        audio.set("exact", exact);
        audio.seek(0);
        refreshMeasurement(playingRow);
    }, [audio, config, playingRow, refreshMeasurement]);

    const toggleKernel = useCallback((): void => {
        const gaussian = !config.gaussian;
        const nextConfig = { ...config, gaussian };
        configRef.current = nextConfig;
        setConfig(nextConfig);
        audio.set("gaussian", gaussian);
    }, [audio, config]);

    const toggleReverb = useCallback((): void => {
        const revDepth = config.revDepth > 0 ? 0 : 30;
        const nextConfig = { ...config, revDepth };
        configRef.current = nextConfig;
        setConfig(nextConfig);
        audio.set("revDepth", revDepth);
        audio.seek(0);
        refreshMeasurement(playingRow);
    }, [audio, config, playingRow, refreshMeasurement]);

    const togglePlay = useCallback((): void => {
        if (!playingRow) {
            const firstCue = rows.findIndex(row => row.kind === "cue");
            if (firstCue >= 0) selectRow(firstCue, true);
            return;
        }
        if (audioState.mode !== "se" || !audio.player) {
            loadCue(playingRow, true);
            return;
        }
        if (audioState.finished) {
            audio.seek(0);
            audio.play("se");
        } else if (audioState.playing) {
            audio.pause();
        } else {
            audio.play("se");
        }
    }, [audio, audioState.finished, audioState.mode, audioState.playing, loadCue, playingRow, rows, selectRow]);

    const infoForTransport = playingInfo ?? currentInfo(selectedRow);
    const frame = displayFrameState;
    const duration = seekDomain(infoForTransport, config.exact, config.loop, measurement.frames);
    const shownFrame = displayFrame(frame, infoForTransport, config.exact, config.loop);
    const pastEvents = !!infoForTransport?.loopingVoices
        && !(infoForTransport.loop?.count === 0 && config.loop)
        && frame >= eventFrames(infoForTransport, config.exact);
    const transport: EffectsTransport = {
        frame,
        displayFrame: shownFrame,
        duration,
        playing: audioState.mode === "se" && audioState.playing,
        finished: audioState.finished,
        pastEvents,
    };
    const audioStatus: StatusMessage | null = audioState.mode === "se" && audioState.error
        ? { kind: "error", text: audioState.error }
        : null;
    const visibleStatus = audioStatus ?? status;
    const lengthLabel = infoLengthLabel(
        infoForTransport,
        config.exact,
        config.loop,
        measurement.frames,
        measurement.estimated,
        measurement.measuring,
        measurement.error,
    );
    const eventLabel = infoForTransport ? eventCountLabel(infoForTransport, config.exact) : "Event metadata unavailable";
    const sourceLabel = infoForTransport
        ? sourceStatusLabel(infoForTransport, config.exact)
        : "Choose a bank, then select a request.";
    const seekLimited = duration > SE_SEEK_LIMIT;

    const seekFrame = useCallback((nextFrame: number, fromTransport = true): void => {
        if (!audio.player || audioState.mode !== "se") return;
        const info = playingInfo ?? currentInfo(selectedRow);
        const domain = seekDomain(info, config.exact, config.loop, measurement.frames);
        if (fromTransport && domain > SE_SEEK_LIMIT) {
            setStatus({
                kind: "warning",
                text: "Audio seek is capped at five minutes for this long-lived source; click the event score to seek its commands.",
            });
            return;
        }
        const bounded = Math.max(0, Math.min(nextFrame, Math.max(domain, 1)));
        audio.seek(Math.round(bounded));
    }, [audio, audioState.mode, config.exact, config.loop, currentInfo, measurement.frames, playingInfo, selectedRow]);

    const exportCue = useCallback((mode: EffectsExportMode): void => {
        const target = session;
        const row = playingRow;
        const info = playingInfo ?? currentInfo(row);
        if (!targetIsCurrent(target) || !row || !info || exportBusy || exporter.busy) return;
        if (mode === "once" && isNeedsExportCap(info, config.exact)) {
            setStatus({ kind: "warning", text: "Full-duration export is unavailable for this long-lived source. Choose a capped export." });
            return;
        }
        if (typeof mode === "number" && info.loop?.count !== 0
                && !isNeedsExportCap(info, config.exact)) return;
        const capturedConfig = { ...config };
        const capturedRow = row;
        const capturedInfo = info;
        const { seconds, looping, suffix } = exportSeconds(
            mode,
            capturedInfo,
            capturedConfig.exact,
            measurement.frames,
        );
        const token = ++loadTokenRef.current;
        setExportBusy(true);
        setStatus({
            kind: "info",
            text: `Exporting se_${effectExportName(capturedRow.entry.name, multipleSources)}_${capturedRow.bank}_${capturedRow.request}_${suffix}.wav…`,
        });
        void seSynthAssets(target, capturedRow.entry).then(assets => {
            if (!targetIsCurrent(target) || token !== loadTokenRef.current) return;
            const options: SeExportOpts = {
                bank: capturedRow.bank,
                request: capturedRow.request,
                volume: capturedConfig.volume,
                revDepth: capturedConfig.revDepth,
                exact: capturedConfig.exact,
                bright: !capturedConfig.gaussian,
                seconds,
                loop: looping,
            };
            exporter.se(
                `se_${effectExportName(capturedRow.entry.name, multipleSources)}_${suffix}`,
                assets,
                options,
            );
        }).catch(error => {
            if (targetIsCurrent(target)) {
                setExportBusy(false);
                setStatus({ kind: "error", text: `Export failed: ${messageFromError(error)}` });
            }
        });
    }, [config, currentInfo, exportBusy, exporter, measurement.frames, multipleSources, playingInfo, playingRow, seSynthAssets, session, targetIsCurrent]);

    const exportBank = useCallback((): void => {
        const target = session;
        const row = playingRow;
        if (!targetIsCurrent(target) || !row || exportBusy || exporter.busy) return;
        const capturedRow = row;
        setExportBusy(true);
        void target.se.bank(capturedRow.entry).then(({ hd, bd }) => {
            if (!targetIsCurrent(target)) return;
            const zip = storeZip([
                [capturedRow.entry.hd, hd],
                [capturedRow.entry.bd, bd],
            ]);
            const file = `${effectExportName(capturedRow.entry.name, multipleSources)}_bank.zip`;
            download(zip, file, "application/zip");
            setStatus({ kind: "info", text: `Exported ${file}` });
        }).catch(error => {
            if (targetIsCurrent(target))
                setStatus({ kind: "error", text: `Export failed: ${messageFromError(error)}` });
        }).finally(() => {
            if (targetIsCurrent(target)) setExportBusy(false);
        });
    }, [exportBusy, exporter, multipleSources, playingRow, session, targetIsCurrent]);

    useEffect(() => {
        exporter.setStatusHandler((message, isError) => {
            if (!lifetime.isCurrent()) return;
            setStatus({ kind: isError ? "error" : "info", text: message });
            if (isError || message.startsWith("EXPORTED ")) setExportBusy(false);
        });
        return () => exporter.setStatusHandler(null);
    }, [exporter, lifetime]);

    const measurementValue: EffectsMeasurement = measurement;
    const value: EffectsContextValue = {
        session,
        audio,
        audioState,
        active,
        catalog,
        catalogPhase,
        catalogMessage,
        catalogProgress,
        needsSource: catalog === null && !session.se.hasIso(),
        extracting: catalogPhase === "extracting",
        search,
        sourceFilter,
        sources,
        setSearch,
        setSourceFilter: setCatalogSource,
        extract,
        attachIso,
        rows,
        selectedIndex,
        selectedRow,
        selectRow,
        toggleBank,
        openBank,
        shape,
        details,
        currentInfo,
        playingRow,
        playingInfo,
        loading,
        config,
        setVolume,
        toggleLoop,
        toggleExact,
        toggleKernel,
        toggleReverb,
        togglePlay,
        seekFrame,
        measurement: measurementValue,
        transport,
        lengthLabel,
        eventLabel,
        sourceLabel,
        seekLimited,
        status: visibleStatus,
        progress,
        exportBusy,
        exportCue,
        exportBank,
        getSnapshot: () => snapshotRef.current,
        visualizerReset,
        readDiagnostics,
    };

    return <EffectsContext.Provider value={value}>{children}</EffectsContext.Provider>;
}
