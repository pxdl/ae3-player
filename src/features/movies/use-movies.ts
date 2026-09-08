import { useContext } from "react";
import { MoviesContext, type MoviesContextValue } from "./movies-context.ts";

export function useMovies(): MoviesContextValue {
    const context = useContext(MoviesContext);
    if (context === null)
        throw new Error("Movies components must be rendered inside MoviesProvider");
    return context;
}
