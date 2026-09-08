import { useId } from "react";
import type { ReactElement } from "react";
import { Icon } from "./Icons.tsx";
import styles from "./SearchField.module.css";

export interface SearchFieldProps {
    label: string;
    value: string;
    onValueChange: (value: string) => void;
    placeholder?: string;
    disabled?: boolean;
}

export function SearchField({
    label,
    value,
    onValueChange,
    placeholder,
    disabled = false,
}: SearchFieldProps): ReactElement {
    const inputId = `search-${useId().replace(/:/g, "")}`;
    return (
        <div className={styles.field}>
            <label className={styles.label} htmlFor={inputId}>{label}</label>
            <div className={styles.control}>
                <input
                    id={inputId}
                    type="search"
                    value={value}
                    placeholder={placeholder}
                    disabled={disabled}
                    autoComplete="off"
                    spellCheck={false}
                    onChange={event => onValueChange(event.currentTarget.value)}
                />
                <button
                    className={styles.clear}
                    type="button"
                    aria-label="Clear search"
                    disabled={disabled || value.length === 0}
                    onClick={() => onValueChange("")}
                >
                    <Icon name="close" size={15} />
                </button>
            </div>
        </div>
    );
}
