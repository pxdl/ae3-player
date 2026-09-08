export interface StreamsDiagnostics {
    readonly sSel: number;
    readonly sPlayingName: string | null;
    readonly sLoading: boolean;
    readonly sTrim: boolean;
    readonly sBusy: boolean;
    readonly rows: number;
    readonly folded: number;
}
