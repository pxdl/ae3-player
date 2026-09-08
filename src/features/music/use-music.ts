import { useContext } from "react";
import { useStore } from "../../shared/hooks/use-store.ts";
import { MusicContext } from "./music-context.ts";

export function useMusic() {
    const value = useContext(MusicContext);
    if (!value) throw new Error("Music components must be rendered inside MusicProvider");
    return value;
}

export function useMusicStructural() {
    return useStore(useMusic().structural);
}

export function useMusicReadout() {
    return useStore(useMusic().readout);
}
