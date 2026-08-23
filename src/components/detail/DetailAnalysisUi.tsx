import { DETAIL_ANALYSIS_COLORS } from "./DetailAnalysisPalette";

import type { ReactNode } from "react";

type DetailAnalysisPanelProps = {
    title?: string;
    eyebrow?: string;
    children: ReactNode;
    className?: string;
    right?: ReactNode;
};

export function DetailAnalysisPanel({
    title,
    eyebrow,
    children,
    className = "",
    right,
}: DetailAnalysisPanelProps) {
    return (
        <section
            className={`ui-panel-compact p-2.5 ${className}`.trim()}
        >
            {title || eyebrow || right ? (
                <div className="mb-2 flex items-start justify-between gap-3 border-b border-dashed border-ui-default pb-1.5">
                    <div className="min-w-0">
                        {eyebrow ? (
                            <p className="text-[9px] font-bold tracking-[0.14em] text-ui-muted-text">
                                {eyebrow}
                            </p>
                        ) : null}
                        {title ? (
                            <h3 className="text-sm font-bold leading-tight text-ui-primary">{title}</h3>
                        ) : null}
                    </div>
                    {right ? <div className="shrink-0">{right}</div> : null}
                </div>
            ) : null}
            <div>{children}</div>
        </section>
    );
}

type DetailMetricGridProps = {
    children: ReactNode;
    className?: string;
};

export function DetailMetricGrid({ children, className = "" }: DetailMetricGridProps) {
    return (
        <div className={`grid grid-cols-2 border-l border-t border-ui-default ${className}`.trim()}>
            {children}
        </div>
    );
}

type DetailMetricItemProps = {
    label: string;
    value: ReactNode;
    rankText?: ReactNode;
    rankClassName?: string;
    accentColor?: string;
};

export function DetailMetricItem({
    label,
    value,
    rankText,
    rankClassName = "text-[10px] font-semibold text-ui-muted-text",
    accentColor = DETAIL_ANALYSIS_COLORS[0],
}: DetailMetricItemProps) {
    return (
        <div className="relative min-w-0 border-b border-r border-ui-default bg-ui-surface px-2.5 py-2">
            <span
                className="mb-1 block h-1.5 w-5"
                style={{ backgroundColor: accentColor }}
                aria-hidden="true"
            />
            <p className="truncate text-[10px] font-bold text-ui-muted-text">{label}</p>
            <p className="mt-0.5 text-lg font-black leading-none text-ui-primary tabular-nums">{value}</p>
            {rankText !== undefined ? <p className={`mt-1 ${rankClassName}`}>{rankText}</p> : null}
        </div>
    );
}

type DetailInlineBarListProps = {
    rows: Array<[string, number]>;
    maxItems?: number;
};

export function DetailInlineBarList({ rows, maxItems = 8 }: DetailInlineBarListProps) {
    if (rows.length === 0) {
        return <p className="text-xs text-ui-muted-text">データがありません。</p>;
    }

    const visibleRows = rows.slice(0, maxItems);
    const maxCount = Math.max(...visibleRows.map(([, count]) => count), 1);

    return (
        <div className="space-y-1.5">
            {visibleRows.map(([label, count], index) => {
                const width = `${Math.max(4, Math.round((count / maxCount) * 100))}%`;
                const color = DETAIL_ANALYSIS_COLORS[index % DETAIL_ANALYSIS_COLORS.length];
                return (
                    <div key={label} className="grid grid-cols-[minmax(0,1fr)_3rem] items-center gap-2 text-xs">
                        <div className="min-w-0">
                            <div className="mb-1 flex items-center gap-1.5">
                                <span className="h-2 w-2 shrink-0" style={{ backgroundColor: color }} />
                                <span className="truncate font-semibold text-ui-secondary">{label}</span>
                            </div>
                            <div className="h-2 border border-ui-default bg-ui-surface">
                                <div
                                    className="h-full"
                                    style={{ width, backgroundColor: color }}
                                    aria-hidden="true"
                                />
                            </div>
                        </div>
                        <span className="text-right text-sm font-black tabular-nums text-ui-primary">
                            {count}
                        </span>
                    </div>
                );
            })}
            {rows.length > visibleRows.length ? (
                <p className="text-[10px] font-semibold text-ui-disabled">
                    ほか {rows.length - visibleRows.length} 件
                </p>
            ) : null}
        </div>
    );
}
