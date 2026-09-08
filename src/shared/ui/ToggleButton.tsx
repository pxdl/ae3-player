import { forwardRef } from "react";
import type { ButtonHTMLAttributes } from "react";
import styles from "./ToggleButton.module.css";

export interface ToggleButtonProps
    extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onChange"> {
    pressed: boolean;
    onPressedChange: (next: boolean) => void;
}

export const ToggleButton = forwardRef<HTMLButtonElement, ToggleButtonProps>(function ToggleButton({
    pressed,
    onPressedChange,
    onClick,
    type = "button",
    className,
    disabled,
    ...props
}, ref) {
    const classes = [styles.button, className].filter(Boolean).join(" ");
    return (
        <button
            {...props}
            ref={ref}
            type={type}
            className={classes}
            aria-pressed={pressed}
            data-pressed={pressed ? "true" : "false"}
            disabled={disabled}
            onClick={event => {
                if (!disabled) onPressedChange(!pressed);
                onClick?.(event);
            }}
        />
    );
});
