import { useMemo } from "react";
import type { ReactElement } from "react";
import { ToggleButton } from "../../shared/ui/ToggleButton.tsx";
import { SearchField } from "../../shared/ui/SearchField.tsx";
import type { ImageRoleFilter } from "../../core/images/images.ts";
import { IMAGE_ROLE_LABELS } from "./image-labels.ts";
import { useImages } from "./use-images.ts";
import type { ImageViewMode } from "./image-window.ts";
import styles from "./ImageFilters.module.css";

const ROLES: readonly ImageRoleFilter[] = ["all", "sprite", "texture", "other"];
const VIEWS: readonly ImageViewMode[] = ["grid", "list", "tree"];

export function ImageFilters(): ReactElement {
    const { allRows, query, role, sort, view, setQuery, setRole, setSort, setView } = useImages();
    const counts = useMemo<Record<ImageRoleFilter, number>>(() => {
        const next: Record<ImageRoleFilter, number> = {
            all: allRows.length,
            sprite: 0,
            texture: 0,
            other: 0,
        };
        for (const entry of allRows) next[entry.texture.role]++;
        return next;
    }, [allRows]);
    const nextSort = sort === "asc" ? "desc" : "asc";
    return (
        <div className={styles.filters}>
            <SearchField
                label="Filter images"
                value={query}
                placeholder="Name, package, or attributes"
                onValueChange={setQuery}
            />
            <div className={styles.controls}>
                <label className={styles.selectLabel}>
                    <span>Image category</span>
                    <select value={role} onChange={event => setRole(event.currentTarget.value as ImageRoleFilter)}>
                        {ROLES.map(candidate => (
                            <option key={candidate} value={candidate}>
                                {IMAGE_ROLE_LABELS[candidate]} · {counts[candidate].toLocaleString()}
                            </option>
                        ))}
                    </select>
                </label>
                <button
                    className={styles.sort}
                    type="button"
                    aria-label={`Images sorted by name ${sort === "asc" ? "A to Z" : "Z to A"}; activate for ${nextSort === "asc" ? "A to Z" : "Z to A"}`}
                    title={`Sorted by name ${sort === "asc" ? "A to Z" : "Z to A"}; click to reverse`}
                    onClick={() => setSort(nextSort)}
                >
                    {sort === "asc" ? "A–Z" : "Z–A"}
                </button>
                <div className={styles.views} role="group" aria-label="Image display">
                    {VIEWS.map(candidate => (
                        <ToggleButton
                            key={candidate}
                            pressed={view === candidate}
                            onPressedChange={() => setView(candidate)}
                            aria-label={`${candidate} view`}
                        >
                            {candidate.toUpperCase()}
                        </ToggleButton>
                    ))}
                </div>
            </div>
        </div>
    );
}
