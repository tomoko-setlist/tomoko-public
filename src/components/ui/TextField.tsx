import type { InputHTMLAttributes } from "react";

type TextFieldProps = InputHTMLAttributes<HTMLInputElement>;

export function TextField({ className = "", ...props }: TextFieldProps) {
    return (
        <input
            autoComplete="off"
            {...props}
            className={`ui-field block h-7 w-full min-w-0 px-1.5 py-0 text-xs ${className}`.trim()}
        />
    );
}
