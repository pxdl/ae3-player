import type { ReactNode } from "react";
import type { DiscSessionController } from "../../core/disc/disc-session-controller.ts";
import { DiscContext } from "./disc-context.ts";

export function DiscProvider({ controller, children }: {
    controller: DiscSessionController;
    children: ReactNode;
}) {
    return <DiscContext value={controller}>{children}</DiscContext>;
}
