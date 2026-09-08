import type { ReactNode } from "react";
import type { AppResources } from "./app-runtime.ts";
import type { AppDiagnostics } from "./diagnostics.ts";
import type { AssetTab } from "./navigation.ts";
import { MusicProvider } from "../features/music/MusicProvider.tsx";
import { StreamsProvider } from "../features/streams/StreamsProvider.tsx";
import { EffectsProvider } from "../features/effects/EffectsProvider.tsx";
import { MoviesProvider } from "../features/movies/MoviesProvider.tsx";
import { ImagesProvider } from "../features/images/ImagesProvider.tsx";
import { StagePreviewsProvider } from "../features/stage-previews/StagePreviewsProvider.tsx";
import { ModelsProvider } from "../features/models/ModelsProvider.tsx";
import { ReportProvider } from "../features/report/ReportProvider.tsx";

export function AppProviders({ resources, diagnostics, active, visible, children }: {
    resources: AppResources;
    diagnostics: AppDiagnostics;
    active: AssetTab;
    visible: boolean;
    children: ReactNode;
}) {
    const { session, audio, movies, lifetime } = resources;
    return <MusicProvider session={session} audio={audio} lifetime={lifetime}
        active={visible && active === "bgm"} onDiagnostics={diagnostics.register.bgm}>
        <StreamsProvider session={session} audio={audio} lifetime={lifetime}
            active={visible && active === "streams"} onDiagnostics={diagnostics.register.streams}>
            <EffectsProvider session={session} audio={audio} lifetime={lifetime}
                active={visible && active === "se"} onDiagnostics={diagnostics.register.se}>
                <MoviesProvider view={movies} lifetime={lifetime}
                    active={visible && active === "fmv"} onDiagnostics={diagnostics.register.fmv}>
                    <ImagesProvider session={session} lifetime={lifetime}
                        active={visible && active === "images"} onDiagnostics={diagnostics.register.images}>
                        <StagePreviewsProvider session={session} lifetime={lifetime}
                            active={visible && active === "stage-previews"} onDiagnostics={diagnostics.register["stage-previews"]}>
                            <ModelsProvider session={session} lifetime={lifetime}
                                active={visible && active === "models"} onDiagnostics={diagnostics.register.models}>
                                <ReportProvider session={session} lifetime={lifetime}
                                    active={visible && active === "report"} onDiagnostics={diagnostics.register.report}>
                                    {children}
                                </ReportProvider>
                            </ModelsProvider>
                        </StagePreviewsProvider>
                    </ImagesProvider>
                </MoviesProvider>
            </EffectsProvider>
        </StreamsProvider>
    </MusicProvider>;
}
