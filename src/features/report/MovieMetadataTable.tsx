import type { ReactElement } from "react";
import type { DiscSupportReport } from "../../vendor/extract/index.ts";
import styles from "./MovieMetadataTable.module.css";

export interface MovieMetadataTableProps {
    readonly report: DiscSupportReport;
}

export function MovieMetadataTable({ report }: MovieMetadataTableProps): ReactElement {
    const movies = report.fmv.movies;
    return (
        <details className={styles.details}>
            <summary>Movie metadata ({movies.length.toLocaleString("en-US")})</summary>
            {movies.length === 0 ? (
                <p className={styles.empty}>No movie metadata was inspected.</p>
            ) : (
                <div className={styles.tableWrap}>
                    <table>
                        <caption>Inspected movie metadata</caption>
                        <thead>
                            <tr>
                                <th scope="col">Name</th>
                                <th scope="col">Dimensions</th>
                                <th scope="col">Field order</th>
                                <th scope="col">Frame rate</th>
                            </tr>
                        </thead>
                        <tbody>
                            {movies.map((movie, index) => (
                                <tr key={`${movie.name}:${index}`}>
                                    <td>{movie.name}</td>
                                    <td>{movie.width} × {movie.height}</td>
                                    <td>{movie.fieldOrder}</td>
                                    <td>{movie.frameRate.toFixed(3)} fps</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </details>
    );
}
