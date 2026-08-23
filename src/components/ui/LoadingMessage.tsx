type LoadingMessageProps = {
    label?: string;
    className?: string;
    size?: "sm" | "md";
};

const sizeClassNames = {
    sm: "h-3.5 w-3.5 border-2",
    md: "h-4 w-4 border-2",
};

export function LoadingMessage({
    label = "読み込み中…",
    className = "",
    size = "md",
}: LoadingMessageProps) {
    return (
        <span
            role="status"
            aria-live="polite"
            className={`inline-flex items-center gap-2 text-sm text-ui-secondary ${className}`.trim()}
        >
            <span
                aria-hidden="true"
                className={`${sizeClassNames[size]} shrink-0 animate-spin rounded-full border-ui-default border-t-ui-accent`}
            />
            <span>{label}</span>
        </span>
    );
}
