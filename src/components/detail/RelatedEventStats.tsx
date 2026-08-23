import type { RelatedEventStats } from "./relatedEventStatsModel";

export function RelatedEventStatsLine({
    stats,
}: {
    stats: RelatedEventStats;
}) {
    return (
        <div className="flex shrink-0 flex-wrap items-stretch gap-2 text-xs">
            <span className="inline-flex min-w-20 flex-col border-l-4 border-ui-strong bg-ui-muted px-2.5 py-1">
                <span className="text-[10px] font-semibold leading-none tracking-wide text-ui-muted-text">
                    EVENTS
                </span>
                <span className="mt-0.5 flex items-baseline gap-1 font-semibold text-ui-secondary">
                    <strong className="font-mono text-base font-bold leading-none text-ui-primary">
                        {formatCount(stats.eventCount)}
                    </strong>
                    件
                </span>
            </span>
            <span className="inline-flex min-w-20 flex-col border-l-4 border-ui-default bg-ui-muted px-2.5 py-1">
                <span className="text-[10px] font-semibold leading-none tracking-wide text-ui-muted-text">
                    STAGES
                </span>
                <span className="mt-0.5 flex items-baseline gap-1 font-semibold text-ui-secondary">
                    <strong className="font-mono text-base font-bold leading-none text-ui-primary">
                        {formatCount(stats.stageCount)}
                    </strong>
                    件
                </span>
            </span>
        </div>
    );
}

function formatCount(value: number): string {
    return value.toLocaleString("ja-JP");
}
