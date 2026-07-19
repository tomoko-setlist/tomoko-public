import type { PerformerSummaryRow, StageDetail } from "../../lib/setlistSearchDb/types";

const parseEventTags = (eventTagsJson: string | null | undefined): string[] => {
    try {
        const value: unknown = JSON.parse(eventTagsJson ?? "[]") as unknown;
        return Array.isArray(value)
            ? value.filter((tag): tag is string => typeof tag === "string")
            : [];
    } catch {
        return [];
    }
};

/**
 * フェスの出演枠を一つの公演群として集計すると、イベント全体の傾向を誤認させる。
 * 一方、全ステージに出る主体がいれば、欠席者やゲストの差は同一公演群として扱う。
 */
export function shouldHideEventSetlistAggregate({
    eventTagsJson,
    stages,
    performers,
}: {
    eventTagsJson: string | null | undefined;
    stages: StageDetail[];
    performers: PerformerSummaryRow[];
}): boolean {
    if (!parseEventTags(eventTagsJson).includes("フェス・対バン")) return false;

    const stagesWithSetlists = stages.filter(
        (stage) => !stage.cancelled && stage.totalPerformances > 0,
    ).length;
    if (stagesWithSetlists < 2) return false;

    const observedStageCounts = performers
        .map((performer) => performer.stageCount)
        .filter((stageCount) => Number.isFinite(stageCount) && stageCount > 0);
    if (observedStageCounts.length === 0) return false;

    return Math.max(...observedStageCounts) < stagesWithSetlists;
}
