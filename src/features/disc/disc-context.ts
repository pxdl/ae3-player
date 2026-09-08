import { createContext } from "react";
import type { DiscSessionController } from "../../core/disc/disc-session-controller.ts";

export const DiscContext = createContext<DiscSessionController | null>(null);
