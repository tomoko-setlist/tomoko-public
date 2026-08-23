import { DETAIL_ANALYSIS_COLORS } from "./DetailAnalysisPalette";

type DetailTagBarChartProps = {
    rows: Array<[string, number]>;
    totalKinds: number;
    title?: string;
    className?: string;
    maxItems?: number;
};

export function DetailTagBarChart({
    rows,
    totalKinds,
    title = "イベントタグ別回数",
    className = "",
    maxItems = 5,
}: DetailTagBarChartProps) {
    if (rows.length === 0) {
        return <p className="text-xs text-ui-muted-text">イベントタグ情報がありません。</p>;
    }

    const topRows = rows.slice(0, Math.max(1, maxItems));
    const otherRows = rows.slice(Math.max(1, maxItems));
    const maxCount = Math.max(...topRows.map(([, count]) => count), 1);

    return (
        <div
            className={`ui-panel-compact p-2.5 ${className}`.trim()}
        >
            <div className="mb-2 flex items-start justify-between gap-2 border-b border-dashed border-ui-default pb-1.5">
                <div>
                    <p className="text-[9px] font-bold tracking-[0.14em] text-ui-muted-text">TAG MIX</p>
                    <h3 className="text-sm font-bold leading-tight text-ui-primary">{title}</h3>
                </div>
                <span className="shrink-0 border border-ui-strong bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {totalKinds}種類
                </span>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1fr)_180px]">
                <div className="space-y-1.5">
                    {topRows.map(([tag, count], index) => {
                        const width = `${Math.max(4, Math.round((count / maxCount) * 100))}%`;
                        const color = DETAIL_ANALYSIS_COLORS[index % DETAIL_ANALYSIS_COLORS.length];
                        return (
                            <div key={tag} className="grid grid-cols-[minmax(0,1fr)_3rem] items-center gap-2 text-xs">
                                <div className="min-w-0">
                                    <div className="mb-1 flex items-center gap-2">
                                        <span
                                            className="h-2 w-2 shrink-0"
                                            style={{ backgroundColor: color }}
                                        />
                                        <span className="truncate font-semibold text-ui-secondary" title={tag}>
                                            {tag}
                                        </span>
                                    </div>
                                    <div className="h-2 border border-ui-default bg-ui-surface">
                                        <div
                                            className="h-full"
                                            style={{ width, backgroundColor: color }}
                                            title={`${tag}: ${count}`}
                                        />
                                    </div>
                                </div>
                                <span className="text-right text-sm font-black tabular-nums text-ui-primary">
                                    {count}
                                </span>
                            </div>
                        );
                    })}
                </div>
                <div className="border-t border-dashed border-ui-default pt-2 md:border-l md:border-t-0 md:pl-3 md:pt-0">
                    <p className="mb-1.5 text-[10px] font-bold tracking-[0.12em] text-ui-muted-text">OTHER</p>
                    {otherRows.length === 0 ? (
                        <p className="text-[10px] text-ui-muted-text">なし</p>
                    ) : (
                        <div className="max-h-28 space-y-1 overflow-auto pr-1">
                            {otherRows.map(([tag, count], index) => (
                                <div key={`other-${tag}`} className="flex items-center justify-between gap-2 text-[10px]">
                                    <span className="truncate font-semibold text-ui-secondary" title={tag}>
                                        <span
                                            className="mr-1 inline-block h-1.5 w-1.5 align-middle"
                                            style={{
                                                backgroundColor:
                                                    DETAIL_ANALYSIS_COLORS[
                                                        (topRows.length + index) % DETAIL_ANALYSIS_COLORS.length
                                                    ],
                                            }}
                                        />
                                        {tag}
                                    </span>
                                    <span className="shrink-0 font-black tabular-nums text-ui-primary">{count}</span>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
