import type { ReactElement } from "react";
import { ActionPopover } from "../../shared/ui/ActionPopover.tsx";
import { Button } from "../../shared/ui/Button.tsx";
import { isNeedsExportCap } from "./effects-domain.ts";
import { useEffects } from "./use-effects.ts";
import styles from "./EffectExports.module.css";

export function EffectExports(): ReactElement {
    const effects = useEffects();
    const info = effects.playingInfo ?? effects.currentInfo(effects.playingRow);
    const unavailable = !effects.playingRow || !info || effects.loading;
    const needsCap = isNeedsExportCap(info, effects.config.exact);
    const canCap = !!info && (info.loop?.count === 0 || needsCap);
    return (
        <section className={styles.exports} aria-label="Effects exports">
            <ActionPopover label={effects.exportBusy ? "Exporting…" : "Export WAV"} disabled={unavailable || effects.exportBusy}>
                <div className={styles.menu}>
                    <Button
                        disabled={needsCap}
                        title={needsCap ? "This source needs a capped export" : "Render the request once"}
                        onClick={() => effects.exportCue("once")}
                    >
                        {needsCap ? "Full duration unavailable" : "Play once"}
                    </Button>
                    <Button disabled={!canCap} onClick={() => effects.exportCue(10)}>10-second cap</Button>
                    <Button disabled={!canCap} onClick={() => effects.exportCue(30)}>30-second cap</Button>
                    <Button disabled={!canCap} onClick={() => effects.exportCue(60)}>60-second cap</Button>
                </div>
            </ActionPopover>
            <Button
                disabled={!effects.playingRow || effects.loading || effects.exportBusy}
                onClick={effects.exportBank}
                title="Save the selected bank's raw .hd and .bd pair"
            >
                Export raw bank ZIP
            </Button>
        </section>
    );
}
