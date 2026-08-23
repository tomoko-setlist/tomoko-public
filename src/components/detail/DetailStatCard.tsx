import type { ReactNode } from "react";

type DetailStatCardProps = {
    label: string;
    value: ReactNode;
    rankText?: ReactNode;
    rankClassName?: string;
    className?: string;
};

export function DetailStatCard({
    label,
    value,
    rankText,
    rankClassName = "text-[11px] font-semibold text-ui-secondary",
    className = "",
}: DetailStatCardProps) {
    return (
        <div className={`border-2 border-ui-strong bg-ui-surface p-2 ${className}`.trim()}>
            <p className="text-ui-muted-text">{label}</p>
            <p className="text-lg font-bold text-ui-primary">{value}</p>
            {rankText !== undefined ? (
                <p className={rankClassName}>{rankText}</p>
            ) : null}
        </div>
    );
}

