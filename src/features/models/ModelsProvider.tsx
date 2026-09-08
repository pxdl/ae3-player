import {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
    type ReactElement,
    type ReactNode,
} from "react";
import { download } from "../../core/export/export.ts";
import type { DiscSession } from "../../core/disc/disc.ts";
import type { LoadedScene } from "../../core/models/model-scene.ts";
import type { ModelViewport } from "../../core/models/model-viewport.ts";
import type { ModelCatalog } from "../../core/models/models.ts";
import type { ModelAsset } from "../../vendor/extract/index.ts";
import type { ResourceLifetime } from "../../shared/lib/resource-lifetime.ts";
import type { ProgressState, StatusMessage } from "../../shared/lib/snapshot-store.ts";
import {
    ModelsContext,
    type ModelSceneMetadata,
    type ModelToolsState,
    type ModelsContextValue,
} from "./models-context.ts";
import type { ModelsDiagnostics } from "./models-diagnostics.ts";

const LIST_COLLATOR = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

export interface ModelsProviderProps {
    readonly session: DiscSession;
    readonly active: boolean;
    readonly lifetime: ResourceLifetime;
    readonly children: ReactNode;
    readonly onDiagnostics?: (read: () => ModelsDiagnostics) => () => void;
}
function sortAssets(assets: readonly ModelAsset[]): ModelAsset[] {
    return [...assets].sort((left, right) =>
        LIST_COLLATOR.compare(left.fileName, right.fileName)
        || LIST_COLLATOR.compare(left.sourcePath, right.sourcePath)
        || (left.memberIndex! - right.memberIndex!));
}

function sceneMetadata(scene: LoadedScene): ModelSceneMetadata {
    const model = scene.model;
    const collision = scene.collision;
    const animation = scene.animation;
    let shading = "Unlit · material lighting disabled or no authored normals";
    if (model) {
        const litPieces = model.meshes.filter(mesh =>
            mesh.normals.length === mesh.positions.length
            && (model.materialStates[mesh.materialIndex]?.lightingMode ?? 0) !== 0).length;
        if (litPieces > 0) {
            shading = `Approximate Lambert · game fallback lights · ${litPieces.toLocaleString()} / ${model.meshes.length.toLocaleString()} material-lit pieces`;
        }
    }
    return {
        association: scene.association,
        textureNames: scene.textureNames,
        clips: scene.clips.map(clip => ({ name: clip.name, duration: clip.duration })),
        model: model ? {
            meshes: model.meshes.length,
            vertices: model.vertexCount,
            triangles: model.triangleCount,
            bones: model.bones.length,
            materials: model.materials.filter(Boolean),
            shading,
        } : null,
        collision: collision ? {
            triangles: collision.triangleCount,
            material: collision.material || "unnamed",
        } : null,
        animation: animation ? {
            duration: animation.duration,
            tracks: animation.tracks.length,
            rotationTracks: animation.tracks.filter(track =>
                track.times.length > 0
                && track.rotations.length === track.times.length * 4).length,
        } : null,
    };
}

function errorText(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

function status(kind: StatusMessage["kind"], text: string): StatusMessage {
    return { kind, text };
}
function trackOperation<T>(pending: Set<Promise<unknown>>, operation: Promise<T>): Promise<T> {
    const settled = operation.then(() => undefined, () => undefined);
    pending.add(settled);
    void settled.finally(() => pending.delete(settled));
    return operation;
}
function disposeUnpresentedScene(scene: LoadedScene): Promise<void> {
    // Keep scene disposal out of the eager provider graph; the module owns Three.js.
    return import("../../core/models/model-scene.ts").then(module => {
        module.disposeLoadedScene(scene);
    });
}

export function ModelsProvider({
    session,
    active,
    lifetime,
    children,
    onDiagnostics,
}: ModelsProviderProps): ReactElement {
    const store = session.models;
    const activeRef = useRef(active);
    const generationRef = useRef(0);
    const disposedRef = useRef(false);
    const selectedRef = useRef<ModelAsset | null>(null);
    const bytesRef = useRef<Uint8Array | null>(null);
    const sceneRef = useRef<LoadedScene | null>(null);
    const viewportRef = useRef<ModelViewport | null>(null);
    const busyRef = useRef(false);
    const pendingRef = useRef(new Set<Promise<unknown>>());
    const exportingRef = useRef(false);
    const assetsRef = useRef<readonly ModelAsset[]>([]);
    const selectAssetRef = useRef<(asset: ModelAsset) => Promise<void>>(() => Promise.resolve());
    const [catalog, setCatalog] = useState<ModelCatalog | null>(null);
    const [assets, setAssets] = useState<readonly ModelAsset[]>([]);
    const [selected, setSelected] = useState<ModelAsset | null>(null);
    const [sceneMetadataValue, setSceneMetadataValue] = useState<ModelSceneMetadata | null>(null);
    const [sourceReady, setSourceReady] = useState(false);
    const [geometryReady, setGeometryReady] = useState(false);
    const [skeletonReady, setSkeletonReady] = useState(false);
    const [clipIndex, setClipIndex] = useState(-1);
    const [viewport, setViewport] = useState<ModelViewport | null>(null);
    const [viewportRevision, setViewportRevision] = useState(0);
    const [busy, setBusy] = useState(false);
    const [exporting, setExporting] = useState(false);
    const [message, setMessage] = useState<StatusMessage | null>(null);
    const [progress, setProgress] = useState<ProgressState | null>(null);
    const [tools, setTools] = useState<ModelToolsState>({
        wireframe: false,
        grid: true,
        skeleton: false,
        rotation: false,
    });
    const toolsRef = useRef<ModelToolsState>(tools);

    useEffect(() => {
        activeRef.current = active;
    }, [active]);
    useEffect(() => {
        toolsRef.current = tools;
    }, [tools]);

    const current = useCallback((generation: number): boolean =>
        !disposedRef.current && lifetime.isCurrent() && generationRef.current === generation,
    [lifetime]);

    const installCatalog = useCallback((next: ModelCatalog): void => {
        setCatalog(next);
        const sorted = sortAssets(next.assets);
        assetsRef.current = sorted;
        setAssets(sorted);
        const counts = next.assets.reduce((output, asset) => {
            output[asset.kind]++;
            return output;
        }, { model: 0, animation: 0, collision: 0 });
        setMessage(status(
            "info",
            `3D archive ready · ${counts.model.toLocaleString()} models · ${counts.animation.toLocaleString()} animations · ${counts.collision.toLocaleString()} collision meshes`,
        ));
    }, []);

    const ensureCatalog = useCallback(async (): Promise<void> => {
        if (!activeRef.current || catalog || busyRef.current || disposedRef.current) return;
        const generation = generationRef.current;
        busyRef.current = true;
        setBusy(true);
        setMessage(status("info", "Loading the 3D catalog…"));
        try {
            const next = await trackOperation(pendingRef.current, store.cached((done, total, path) => {
                if (!current(generation)) return;
                setProgress({ done, total, label: `Rebuilding 3D catalog · ${path}` });
            }));
            if (!current(generation)) return;
            if (next) installCatalog(next);
            else setMessage(status(
                store.hasIso() ? "info" : "warning",
                store.hasIso()
                    ? "Build the 3D catalog to browse this disc."
                    : "Reconnect the same ISO to build the 3D catalog.",
            ));
        } catch (error) {
            if (current(generation)) setMessage(status("error", errorText(error)));
        } finally {
            if (current(generation)) {
                busyRef.current = false;
                setBusy(false);
                setProgress(null);
            }
        }
    }, [catalog, current, installCatalog, store]);

    const extractCatalog = useCallback(async (): Promise<void> => {
        if (!activeRef.current || busyRef.current || disposedRef.current) return;
        if (!store.hasIso()) {
            setMessage(status("warning", "Reconnect the same ISO before building the 3D catalog."));
            return;
        }
        const generation = generationRef.current;
        busyRef.current = true;
        setBusy(true);
        setMessage(status("info", "Scanning the 3D catalog…"));
        try {
            const next = await trackOperation(pendingRef.current, store.extract((done, total, path) => {
                if (!current(generation)) return;
                setProgress({ done, total, label: `Scanning ${path}` });
            }));
            if (current(generation)) installCatalog(next);
        } catch (error) {
            if (current(generation)) setMessage(status("error", `3D scan failed: ${errorText(error)}`));
        } finally {
            if (current(generation)) {
                busyRef.current = false;
                setBusy(false);
                setProgress(null);
            }
        }
    }, [current, installCatalog, store]);

    const attachIso = useCallback(async (file: File): Promise<void> => {
        if (!activeRef.current || busyRef.current || exportingRef.current || disposedRef.current) return;
        const generation = generationRef.current;
        busyRef.current = true;
        setBusy(true);
        setMessage(status("info", "Opening disc…"));
        try {
            await trackOperation(pendingRef.current, store.attachIso(file));
            if (!current(generation)) return;
            busyRef.current = false;
            setBusy(false);
            if (catalog) {
                if (selectedRef.current) void selectAssetRef.current(selectedRef.current);
                return;
            }
            await extractCatalog();
        } catch (error) {
            if (current(generation)) {
                busyRef.current = false;
                setBusy(false);
                setMessage(status("error", `Disc open failed: ${errorText(error)}`));
            }
        }
    }, [catalog, current, extractCatalog, store]);

    const selectAsset = useCallback(async (asset: ModelAsset): Promise<void> => {
        if (exportingRef.current || disposedRef.current) return;
        const generation = ++generationRef.current;
        selectedRef.current = asset;
        setSelected(asset);
        bytesRef.current = null;
        const previousViewport = viewportRef.current;
        const previousScene = sceneRef.current;
        previousViewport?.clear();
        if (!previousViewport && previousScene)
            void trackOperation(pendingRef.current, disposeUnpresentedScene(previousScene));
        sceneRef.current = null;
        setSourceReady(false);
        setGeometryReady(false);
        setSkeletonReady(false);
        setClipIndex(-1);
        setSceneMetadataValue(null);
        busyRef.current = true;
        setBusy(true);
        setMessage(status("info", `Loading ${asset.fileName}…`));
        try {
            const bytes = await trackOperation(pendingRef.current, store.read(asset));
            if (!current(generation)) return;
            if (!bytes) throw new Error("reconnect the same ISO to load this uncached asset");
            // Scene decoding is intentionally outside the eager provider graph.
            const module = await import("../../core/models/model-scene.ts");
            if (!current(generation)) return;
            const loaded = await trackOperation(pendingRef.current, module.loadModelScene(
                store, assetsRef.current, asset, bytes, () => current(generation),
            ));
            if (!current(generation)) {
                module.disposeLoadedScene(loaded);
                return;
            }
            bytesRef.current = bytes;
            sceneRef.current = loaded;
            setSourceReady(true);
            setGeometryReady(loaded.root.children.length > 0);
            setSkeletonReady(Boolean(loaded.model?.bones.length));
            setClipIndex(loaded.clips.length > 0 ? 0 : -1);
            setSceneMetadataValue(sceneMetadata(loaded));
            viewportRef.current?.present(loaded);
            setMessage(status("info", `Viewing ${asset.fileName}`));
        } catch (error) {
            if (current(generation)) {
                const stale = error instanceof Error
                    && error.name === "StaleModelLoadError";
                if (!stale) setMessage(status("error", `3D preview failed: ${errorText(error)}`));
            }
        } finally {
            if (current(generation)) {
                busyRef.current = false;
                setBusy(false);
            }
        }
    }, [current, store]);

    useEffect(() => {
        selectAssetRef.current = selectAsset;
    }, [selectAsset]);

    const setTool = useCallback((key: keyof ModelToolsState, value: boolean): void => {
        setTools(previous => previous[key] === value
            ? previous
            : { ...previous, [key]: value });
    }, []);

    const setWireframe = useCallback((value: boolean): void => {
        setTool("wireframe", value);
        viewportRef.current?.setWireframe(value);
    }, [setTool]);

    const setGrid = useCallback((value: boolean): void => {
        setTool("grid", value);
        viewportRef.current?.setGrid(value);
    }, [setTool]);

    const setSkeleton = useCallback((value: boolean): void => {
        setTool("skeleton", value);
        viewportRef.current?.setSkeleton(value);
    }, [setTool]);

    const setRotationEnabled = useCallback((value: boolean): void => {
        setTool("rotation", value);
        viewportRef.current?.setRotationEnabled(value);
    }, [setTool]);

    const frame = useCallback((): void => {
        viewportRef.current?.frame();
    }, []);

    const selectClip = useCallback((index: number): void => {
        viewportRef.current?.selectClip(index);
        setClipIndex(index);
        setViewportRevision(value => value + 1);
    }, []);

    const setPlaying = useCallback((value: boolean): void => {
        viewportRef.current?.setPlaying(value);
        setViewportRevision(currentRevision => currentRevision + 1);
    }, []);

    const seek = useCallback((seconds: number): void => {
        viewportRef.current?.seek(seconds);
        setViewportRevision(currentRevision => currentRevision + 1);
    }, []);

    const viewportChanged = useCallback((): void => {
        setViewportRevision(value => value + 1);
    }, []);
    const exportSource = useCallback((): void => {
        const asset = selectedRef.current;
        const bytes = bytesRef.current;
        if (!asset || !bytes || busyRef.current || exportingRef.current) return;
        download(bytes, asset.fileName, "application/octet-stream");
        setMessage(status("info", `Exported ${asset.fileName}`));
    }, []);

    const exportGlb = useCallback(async (): Promise<void> => {
        const asset = selectedRef.current;
        const loaded = sceneRef.current;
        const generation = generationRef.current;
        if (!asset || !loaded || busyRef.current || exportingRef.current) return;
        exportingRef.current = true;
        setExporting(true);
        try {
            // GLTFExporter is loaded only from the explicit export action.
            const { GLTFExporter } = await import("three/addons/exporters/GLTFExporter.js");
            if (!current(generation)) return;
            const exporter = new GLTFExporter();
            const result = await trackOperation(pendingRef.current, exporter.parseAsync(loaded.root, {
                binary: true,
                onlyVisible: false,
                animations: loaded.clips,
            }));
            if (!current(generation)) return;
            if (!(result instanceof ArrayBuffer))
                throw new Error("GLB exporter returned JSON instead of binary data");
            const file = `${asset.fileName.replace(/\.(?:i3d|i3m|i3c)$/i, "")}.glb`;
            download(result, file, "model/gltf-binary");
            setMessage(status(
                "info",
                `Exported ${file}${loaded.clips.length
                    ? ` with ${loaded.clips.length} animation${loaded.clips.length === 1 ? "" : "s"}`
                    : ""}`,
            ));
        } catch (error) {
            if (current(generation)) setMessage(status("error", `GLB export failed: ${errorText(error)}`));
        } finally {
            if (current(generation)) {
                exportingRef.current = false;
                setExporting(false);
            }
        }
    }, [current]);

    const registerViewport = useCallback((next: ModelViewport): (() => void) => {
        if (viewportRef.current && viewportRef.current !== next) {
            viewportRef.current.dispose();
            viewportRef.current = null;
            sceneRef.current = null;
        }
        viewportRef.current = next;
        setViewport(next);
        next.setActive(activeRef.current);
        next.setWireframe(toolsRef.current.wireframe);
        next.setGrid(toolsRef.current.grid);
        next.setSkeleton(toolsRef.current.skeleton);
        next.setRotationEnabled(toolsRef.current.rotation);
        if (sceneRef.current) next.present(sceneRef.current);
        else if (selectedRef.current && !busyRef.current && activeRef.current)
            void selectAsset(selectedRef.current);
        return () => {
            if (viewportRef.current !== next) return;
            next.dispose();
            viewportRef.current = null;
            setViewport(null);
            sceneRef.current = null;
            setSourceReady(false);
            setGeometryReady(false);
            setSkeletonReady(false);
            setSceneMetadataValue(null);
        };
    }, [selectAsset]);
    const disposeResources = useCallback(async (): Promise<void> => {
        if (disposedRef.current) return;
        disposedRef.current = true;
        generationRef.current++;
        const currentViewport = viewportRef.current;
        const currentScene = sceneRef.current;
        viewportRef.current = null;
        currentViewport?.setActive(false);
        sceneRef.current = null;
        bytesRef.current = null;
        selectedRef.current = null;
        assetsRef.current = [];
        const pending = [...pendingRef.current];
        await Promise.all(pending);
        if (currentScene && !currentViewport) await disposeUnpresentedScene(currentScene);
        currentViewport?.dispose();
        store.clearMemoryCache();
        busyRef.current = false;
        exportingRef.current = false;
        setBusy(false);
        setExporting(false);
        setProgress(null);
        setCatalog(null);
        setAssets([]);
        setSelected(null);
        setSourceReady(false);
        setGeometryReady(false);
        setSkeletonReady(false);
        setClipIndex(-1);
        setViewport(null);
        setSceneMetadataValue(null);
    }, [store]);

    useEffect(() => {
        const unregister = lifetime.register(disposeResources);
        return () => {
            unregister();
            if (!lifetime.isCurrent()) disposeResources();
        };
    }, [disposeResources, lifetime]);

    useEffect(() => {
        if (active) viewportRef.current?.setActive(true);
        else viewportRef.current?.setActive(false);
    }, [active]);

    useEffect(() => {
        if (active && !catalog && !busyRef.current) void ensureCatalog();
    }, [active, catalog, ensureCatalog]);

    useEffect(() => {
        if (!onDiagnostics) return;
        const read = (): ModelsDiagnostics => ({
            selected: selectedRef.current?.id ?? null,
            scene: sceneRef.current ? sceneMetadata(sceneRef.current) : null,
            viewport: viewportRef.current?.memoryCounts() ?? null,
            packageCache: {
                capacity: 3,
                resident: store.cachedPackageCount,
            },
        });
        return onDiagnostics(read);
    }, [onDiagnostics, store]);

    const value = useMemo<ModelsContextValue>(() => ({
        session,
        store,
        active,
        catalog,
        assets,
        selected,
        sceneMetadata: sceneMetadataValue,
        sourceReady,
        geometryReady,
        skeletonReady,
        viewport,
        clipIndex,
        viewportRevision,
        tools,
        busy,
        exporting,
        message,
        progress,
        needsSource: !store.hasIso(),
        ensureCatalog,
        extractCatalog,
        attachIso,
        selectAsset,
        setWireframe,
        setGrid,
        setSkeleton,
        setRotationEnabled,
        frame,
        selectClip,
        setPlaying,
        seek,
        exportSource,
        exportGlb,
        registerViewport,
        viewportChanged,
    }), [active, assets, attachIso, busy, catalog, clipIndex, ensureCatalog, exporting,
        exportGlb, exportSource, extractCatalog, frame, geometryReady, message, progress,
        registerViewport, sceneMetadataValue, selectAsset, selectClip, selected,
        seek, session, setGrid, setPlaying, setRotationEnabled, setSkeleton,
        setWireframe, skeletonReady, sourceReady, store, tools, viewport,
        viewportChanged, viewportRevision]);

    return <ModelsContext.Provider value={value}>{children}</ModelsContext.Provider>;
}

