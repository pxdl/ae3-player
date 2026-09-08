import { createContext } from "react";
import type { ResourceLifetime } from "../../shared/lib/resource-lifetime.ts";
import type { MovieViewStore } from "./movie-view-store.ts";

export interface MoviesContextValue {
    readonly view: MovieViewStore;
    readonly active: boolean;
    readonly lifetime: ResourceLifetime;
    readonly search: string;
    setSearch(value: string): void;
}

export const MoviesContext = createContext<MoviesContextValue | null>(null);
