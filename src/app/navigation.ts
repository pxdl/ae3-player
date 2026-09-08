export type AssetTab =
    | "bgm"
    | "streams"
    | "se"
    | "fmv"
    | "images"
    | "stage-previews"
    | "models"
    | "report";

export const ASSET_TABS = [
    { id: "bgm", label: "BGM" },
    { id: "streams", label: "Streams" },
    { id: "se", label: "SE" },
    { id: "fmv", label: "FMV" },
    { id: "images", label: "Images" },
    { id: "stage-previews", label: "Stages" },
    { id: "models", label: "3D" },
    { id: "report", label: "Report" },
] as const satisfies readonly { id: AssetTab; label: string }[];

const SHORTCUTS: Record<AssetTab, string> = {
    bgm: "Space play · ↑↓ select · Enter load · L loop · T timing · G kernel · R reverb · , . depth · − = volume · A authored · D duck · Z X zoom · E export · H help · click bar to seek",
    streams: "Space play · ↑↓ move · ←→ fold · Enter load/fold · T trim · E WAV · X raw · H help · click bar/stage to seek",
    se: "Space play · ↑↓ move · ←→ fold · Enter load/fold · L stream loop/once · − = volume · T timing · G kernel · R reverb · E WAV · X bank · click bar/score to seek · H help",
    fmv: "Space play · ↑↓ movie · Enter play · ←→ seek 5 s · C captions · F fullscreen · E exports · Escape exit/cancel · click bar to seek",
    images: "↑↓ image · Enter preview · E PNG · X original TM2 · A all PNG",
    "stage-previews": "↑↓ stage · ←→ frame · E preview PNG · X IPC · T TM2 · A stages.bin",
    models: "↑↓ asset · Enter preview · Space play/pause animation · drag background to orbit · enable ROTATE, then drag center freely or an X/Y/Z ring",
    report: "Check file structure · copy a Markdown summary or the full JSON report",
};

export function shortcutHelp(tab: AssetTab): string {
    return SHORTCUTS[tab];
}
