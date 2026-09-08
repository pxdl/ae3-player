import { lazy, Suspense, useEffect, useRef, useState } from "react";
import type { ComponentType } from "react";
import type { AppRuntime, AppResources } from "./app-runtime.ts";
import type { AppDiagnostics } from "./diagnostics.ts";
import { ASSET_TABS } from "./navigation.ts";
import type { AssetTab } from "./navigation.ts";
import { AppProviders } from "./AppProviders.tsx";
import { AppShell } from "./shell/AppShell.tsx";
import { FeatureErrorBoundary } from "./shell/FeatureErrorBoundary.tsx";
import { HelpDialog } from "./shell/HelpDialog.tsx";
import { AudioSelfTest } from "./shell/AudioSelfTest.tsx";
import { StatusFooter } from "./shell/StatusFooter.tsx";
import { DiscProvider } from "../features/disc/DiscProvider.tsx";
import { DiscPicker } from "../features/disc/DiscPicker.tsx";
import { DiscFileInput } from "../features/disc/DiscFileInput.tsx";
import { ClearDataDialog } from "../features/disc/ClearDataDialog.tsx";
import { MusicStatus } from "../features/music/MusicStatus.tsx";
import { StreamsStatus } from "../features/streams/StreamsStatus.tsx";
import { EffectsStatus } from "../features/effects/EffectsStatus.tsx";
import { MoviesStatus } from "../features/movies/MoviesStatus.tsx";
import { ImagesStatus } from "../features/images/ImagesStatus.tsx";
import { StagePreviewsStatus } from "../features/stage-previews/StagePreviewsStatus.tsx";
import { ModelsStatus } from "../features/models/ModelsStatus.tsx";
import { ReportStatus } from "../features/report/ReportStatus.tsx";
import { useStore } from "../shared/hooks/use-store.ts";
import { useWorkspaceShortcuts } from "../shared/hooks/use-workspace-shortcuts.ts";
import styles from "./App.module.css";

const libraries = {
    bgm: lazy(() => import("../features/music/MusicLibrary.tsx").then(module => ({ default: module.MusicLibrary }))),
    streams: lazy(() => import("../features/streams/StreamsLibrary.tsx").then(module => ({ default: module.StreamsLibrary }))),
    se: lazy(() => import("../features/effects/EffectsLibrary.tsx").then(module => ({ default: module.EffectsLibrary }))),
    fmv: lazy(() => import("../features/movies/MoviesLibrary.tsx").then(module => ({ default: module.MoviesLibrary }))),
    images: lazy(() => import("../features/images/ImagesLibrary.tsx").then(module => ({ default: module.ImagesLibrary }))),
    "stage-previews": lazy(() => import("../features/stage-previews/StagePreviewsLibrary.tsx").then(module => ({ default: module.StagePreviewsLibrary }))),
    models: lazy(() => import("../features/models/ModelsLibrary.tsx").then(module => ({ default: module.ModelsLibrary }))),
    report: lazy(() => import("../features/report/ReportSidebar.tsx").then(module => ({ default: module.ReportSidebar }))),
} satisfies Record<AssetTab, ComponentType>;

const panels = {
    bgm: lazy(() => import("../features/music/MusicPanel.tsx").then(module => ({ default: module.MusicPanel }))),
    streams: lazy(() => import("../features/streams/StreamsPanel.tsx").then(module => ({ default: module.StreamsPanel }))),
    se: lazy(() => import("../features/effects/EffectsPanel.tsx").then(module => ({ default: module.EffectsPanel }))),
    fmv: lazy(() => import("../features/movies/MoviesPanel.tsx").then(module => ({ default: module.MoviesPanel }))),
    images: lazy(() => import("../features/images/ImagesPanel.tsx").then(module => ({ default: module.ImagesPanel }))),
    "stage-previews": lazy(() => import("../features/stage-previews/StagePreviewsPanel.tsx").then(module => ({ default: module.StagePreviewsPanel }))),
    models: lazy(() => import("../features/models/ModelsPanel.tsx").then(module => ({ default: module.ModelsPanel }))),
    report: lazy(() => import("../features/report/ReportPanel.tsx").then(module => ({ default: module.ReportPanel }))),
} satisfies Record<AssetTab, ComponentType>;

const statuses: Record<AssetTab, ComponentType> = {
    bgm: MusicStatus, streams: StreamsStatus, se: EffectsStatus, fmv: MoviesStatus,
    images: ImagesStatus, "stage-previews": StagePreviewsStatus, models: ModelsStatus, report: ReportStatus,
};

interface AppProps {
    runtime: AppRuntime;
    diagnostics: AppDiagnostics;
}

export function App({ runtime, diagnostics }: AppProps) {
    const snapshot = useStore(runtime.session);
    return <FeatureErrorBoundary resetKey={`app:${snapshot.epoch}`} onError={error => {
        console.error("application render failed", error);
        runtime.pauseMedia();
    }}>
        {runtime.selfTestAudio ? <AudioSelfTest audio={runtime.selfTestAudio} />
            : <DiscProvider controller={runtime.session}>
                {snapshot.phase === "ready" && runtime.resources
                    ? <Workspace key={snapshot.epoch} epoch={snapshot.epoch} resources={runtime.resources}
                        runtime={runtime} diagnostics={diagnostics} />
                    : <DiscPicker />}
            </DiscProvider>}
    </FeatureErrorBoundary>;
}

function Workspace({ runtime, diagnostics, resources, epoch }: AppProps & {
    resources: AppResources;
    epoch: number;
}) {
    const visible = useStore(runtime.visibility);
    const [active, setActive] = useState<AssetTab>("bgm");
    const [visited, setVisited] = useState(() => new Set<AssetTab>(["bgm"]));
    const [helpOpen, setHelpOpen] = useState(false);
    const [clearOpen, setClearOpen] = useState(false);
    const input = useRef<HTMLInputElement>(null);
    useEffect(() => diagnostics.registerTab(() => active), [active, diagnostics]);
    useWorkspaceShortcuts(visible, event => {
        if (event.key.toLowerCase() === "h") {
            event.preventDefault();
            setHelpOpen(true);
        }
    });
    const activate = (tab: AssetTab): void => {
        setActive(tab);
        setVisited(previous => previous.has(tab) ? previous : new Set(previous).add(tab));
    };
    const failed = (tab: AssetTab, error: unknown): void => {
        console.error(`${tab} render failed`, error);
        if (tab === "fmv") resources.movies.controller.setActive(false);
        else if (tab === "streams") resources.audio.stream.pause();
        else if (tab === resources.audio.state.getSnapshot().mode) resources.audio.pause();
    };
    const Status = statuses[active];
    const disc = resources.session;
    const discLabel = `${disc.serial ?? disc.volumeId}${disc.cached ? "" : " (no cache)"}`;
    return <AppProviders resources={resources} diagnostics={diagnostics} active={active} visible={visible}>
        <AppShell active={active} onActivate={activate} discLabel={discLabel}
            onChooseDisc={() => input.current?.click()} onClearData={() => setClearOpen(true)} onHelp={() => setHelpOpen(true)}
            sidebar={<div className={styles.libraries}>
                {ASSET_TABS.map(tab => {
                    if (!visited.has(tab.id)) return null;
                    const Library = libraries[tab.id];
                    return <div key={tab.id} className={styles.library} hidden={tab.id !== active}>
                        <FeatureErrorBoundary resetKey={`${epoch}:${active}`} onError={error => failed(tab.id, error)}>
                            <Suspense fallback={<p className={styles.loading} role="status">Loading {tab.label} library…</p>}>
                                <Library />
                            </Suspense>
                        </FeatureErrorBoundary>
                    </div>;
                })}
            </div>}
            footer={<StatusFooter active={active} onHelp={() => setHelpOpen(true)}>
                <FeatureErrorBoundary resetKey={`${epoch}:${active}`} onError={error => failed(active, error)}>
                    <Status />
                </FeatureErrorBoundary>
            </StatusFooter>}>
            <div className={styles.panels}>
                {ASSET_TABS.map(tab => {
                    if (!visited.has(tab.id)) return null;
                    const Panel = panels[tab.id];
                    return <div key={tab.id} className={styles.panel} hidden={tab.id !== active}>
                        <FeatureErrorBoundary resetKey={`${epoch}:${active}`} onError={error => failed(tab.id, error)}>
                            <Suspense fallback={<p className={styles.loading} role="status">Loading {tab.label} tool…</p>}>
                                <Panel />
                            </Suspense>
                        </FeatureErrorBoundary>
                    </div>;
                })}
            </div>
        </AppShell>
        <DiscFileInput inputRef={input} />
        <HelpDialog open={helpOpen} onClose={() => setHelpOpen(false)} />
        <ClearDataDialog open={clearOpen} onClose={() => setClearOpen(false)} />
    </AppProviders>;
}
