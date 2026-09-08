import type { EffectsRowIdentity } from "./effects-domain.ts";

export interface EffectsDiagnostics {
    readonly seSel: number;
    readonly seOpenBank: string | null;
    readonly seLoading: boolean;
    readonly seBusy: boolean;
    readonly sePlaying: EffectsRowIdentity | null;
    readonly rows: number;
    readonly shape: readonly number[] | null;
    readonly catalogEntries: number;
    readonly sourceFilter: string;
    readonly search: string;
    readonly exact: boolean;
    readonly gaussian: boolean;
    readonly volume: number;
    readonly revDepth: number;
    readonly loop: boolean;
    readonly measuredFrames: number | null;
    readonly measuredEstimated: boolean;
    readonly measuring: boolean;
    readonly measurementError: string | null;
}
