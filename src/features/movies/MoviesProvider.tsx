import { useEffect, useMemo, useState } from "react";
import type { ReactElement, ReactNode } from "react";
import type { ResourceLifetime } from "../../shared/lib/resource-lifetime.ts";
import type { MovieViewStore } from "./movie-view-store.ts";
import { MoviesContext } from "./movies-context.ts";
import { readMovieDiagnostics, type MoviesDiagnostics } from "./movies-diagnostics.ts";

export interface MoviesProviderProps {
    view: MovieViewStore;
    active: boolean;
    lifetime: ResourceLifetime;
    children: ReactNode;
    onDiagnostics?: (read: () => MoviesDiagnostics) => () => void;
}

export function MoviesProvider({
    view,
    active,
    lifetime,
    children,
    onDiagnostics,
}: MoviesProviderProps): ReactElement {
    const [search, setSearch] = useState("");

    useEffect(() => {
        if (!lifetime.isCurrent()) return;
        view.controller.setActive(active);
        view.setClockActive(active);
        return () => {
            view.setClockActive(false);
            view.controller.setActive(false);
        };
    }, [active, lifetime, view]);

    useEffect(() => {
        if (!onDiagnostics || !lifetime.isCurrent()) return;
        return onDiagnostics(() => readMovieDiagnostics(view, search));
    }, [lifetime, onDiagnostics, search, view]);

    const context = useMemo(() => ({
        view,
        active,
        search,
        setSearch,
        lifetime,
    }), [active, lifetime, search, view]);
    return <MoviesContext value={context}>{children}</MoviesContext>;
}
