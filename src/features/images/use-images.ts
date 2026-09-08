import { useContext } from "react";
import { ImagesContext } from "./images-context.ts";

export function useImages() {
    const value = useContext(ImagesContext);
    if (!value) throw new Error("useImages must be used inside ImagesProvider");
    return value;
}
