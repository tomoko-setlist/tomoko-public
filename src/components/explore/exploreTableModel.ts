import {
    featureNodes,
    type ExploreFeature,
    type ExploreFeatureFilters,
    type ExploreFeatureViewKey,
} from "./exploreCardActions";
import { exploreNodeStrength } from "./exploreModel";

import type { ExploreNode, ExploreScene } from "./exploreTypes";

export const sortedFeatureNodes = (
    scene: ExploreScene,
    feature: ExploreFeature,
    view: ExploreFeatureViewKey,
    filters: ExploreFeatureFilters = {},
): ExploreNode[] => {
    const timeline = view === "timeline";
    const relation = feature.relation;
    return featureNodes(scene, feature, filters).sort((left, right) => {
        if (timeline) {
            const leftDate = left.releaseDate ?? left.startDate ?? "9999-12-31";
            const rightDate = right.releaseDate ?? right.startDate ?? "9999-12-31";
            return leftDate.localeCompare(rightDate) || left.label.localeCompare(right.label, "ja");
        }
        if (scene.mode === "album" && relation === "songs") {
            return (
                (left.trackNumber ?? Number.MAX_SAFE_INTEGER) -
                    (right.trackNumber ?? Number.MAX_SAFE_INTEGER) ||
                left.label.localeCompare(right.label, "ja")
            );
        }
        if (
            scene.focus.kind === "person" &&
            (feature.key === "released-songs" || relation === "albums")
        ) {
            return (
                (right.releaseDate ?? "").localeCompare(left.releaseDate ?? "") ||
                left.label.localeCompare(right.label, "ja")
            );
        }
        if (relation === "performances") {
            const dateOrder =
                scene.mode === "event"
                    ? (left.startDate ?? "").localeCompare(right.startDate ?? "")
                    : (right.startDate ?? "").localeCompare(left.startDate ?? "");
            return (
                dateOrder ||
                (left.startTime ?? "").localeCompare(right.startTime ?? "") ||
                left.label.localeCompare(right.label, "ja")
            );
        }
        return (
            Number(Boolean(right.primary)) - Number(Boolean(left.primary)) ||
            exploreNodeStrength(right) - exploreNodeStrength(left) ||
            (right.statValue ?? 0) - (left.statValue ?? 0) ||
            left.label.localeCompare(right.label, "ja")
        );
    });
};

export const relationTableSortValue = (
    node: ExploreNode,
    key: string,
    originalIndex: number,
): string | number => {
    switch (key) {
        case "index": return originalIndex;
        case "name": return node.label;
        case "detail": return node.meta;
        case "count":
        case "tracks":
        case "tenure": return node.statValue ?? -1;
        case "eventCount": return node.performanceEventCount ?? -1;
        case "stageCount": return node.performanceStageCount ?? -1;
        case "entryCount": return node.performanceEntryCount ?? -1;
        case "trackNumber": return node.trackNumber ?? Number.MAX_SAFE_INTEGER;
        case "artist": return node.artistName ?? "";
        case "category": return node.albumCategoryLabel ?? node.kicker;
        case "releaseDate": return node.releaseDate ?? "";
        case "firstPerformed": return node.firstPerformedDate ?? "";
        case "lastPerformed": return node.lastPerformedDate ?? "";
        case "date": return node.releaseDate ?? node.startDate ?? node.dateLabel ?? "";
        case "event": return node.eventName ?? node.label;
        case "venue": return node.venueName ?? "";
        case "time": return node.startTime ?? "";
        case "pattern": return node.stagePattern ?? "";
        case "end": return node.endDate ?? "9999-12-31";
        case "kind":
        case "generation": return node.generation ?? node.kicker;
        case "role": return node.roleLabel ?? node.kicker;
        case "color": return node.colorName ?? "";
        case "prefecture": return node.prefectureName ?? "";
        case "capacity": return node.capacity ?? -1;
        default: return node.label;
    }
};

export const tableDate = (value: string | null | undefined): string => {
    const match = value?.match(/^(\d{4})-(\d{2})-(\d{2})/);
    return match
        ? `${match[1]}年${Number(match[2])}月${Number(match[3])}日`
        : value || "未登録";
};

export const countText = (value: number | null | undefined, unit: string): string =>
    value === null || value === undefined ? "—" : `${value.toLocaleString("ja-JP")}${unit}`;

export const uniqueText = (
    values: Array<string | null | undefined>,
    separator = " / ",
): string =>
    [...new Set(values.map((value) => value?.trim()).filter((value): value is string => Boolean(value)))]
        .join(separator) || "未登録";

export const summarizedUniqueText = (
    values: Array<string | null | undefined>,
    remainderUnit: string,
): string => {
    const unique = [
        ...new Set(
            values.map((value) => value?.trim()).filter((value): value is string => Boolean(value)),
        ),
    ];
    if (unique.length <= 2) return unique.join(" / ") || "未登録";
    return `${unique.slice(0, 2).join(" / ")} / ほか${(unique.length - 2).toLocaleString("ja-JP")}${remainderUnit}`;
};
