import { formatDateRangeYmd } from "../../lib/uiFormat";

import type { ExploreNode, ExploreRelation, ExploreScene } from "./exploreTypes";
import type { CreatorRole } from "../../lib/setlistSearchDb/types";
import type { DetailPrefectureMapEvent } from "../detail/DetailPrefectureMap";

export type ExploreFeatureDomainKey =
    | "all"
    | "people"
    | "works"
    | "performance"
    | "credits";

export type ExploreFeatureViewKey =
    | "network"
    | "list"
    | "timeline"
    | "map"
    | "setlist";

export type ExploreFeatureView = {
    key: ExploreFeatureViewKey;
    label: string;
};

export type ExploreFeatureFilters = {
    kind?: "person" | "group";
    cohort?: ExploreNode["cohort"];
    creatorRole?: CreatorRole;
    albumCategory?: number;
    songRelationship?: "performed" | "released";
    releaseScope?: "direct" | "group";
    performerOnly?: boolean;
};

export type ExploreFeature = {
    key: string;
    label: string;
    count: number;
    relation: ExploreRelation | null;
    baseFilter?: ExploreFeatureFilters;
    views: ExploreFeatureView[];
};

export type ExploreFeatureDomain = {
    key: ExploreFeatureDomainKey;
    label: string;
    count: number;
    features: ExploreFeature[];
};

export type ExploreFeatureFacetKey = keyof ExploreFeatureFilters;

export type ExploreFeatureFacetOption = {
    value: string | number | null;
    label: string;
    count: number;
};

export type ExploreFeatureFacet = {
    key: ExploreFeatureFacetKey;
    label: string;
    options: ExploreFeatureFacetOption[];
};

export type ExploreComparisonModel = {
    title: string;
    description: string;
    unit: string;
    rows: Array<[string, number]>;
};

const creatorRoleLabels: Record<CreatorRole, string> = {
    lyricist: "作詞",
    composer: "作曲",
    arranger: "編曲",
};

const featureView = (key: ExploreFeatureViewKey, label: string): ExploreFeatureView => ({
    key,
    label,
});

const matchesFilters = (node: ExploreNode, filters: ExploreFeatureFilters): boolean => {
    if (filters.kind && node.kind !== filters.kind) return false;
    if (filters.cohort && node.cohort !== filters.cohort) return false;
    if (filters.creatorRole && !node.creatorRoles?.includes(filters.creatorRole)) return false;
    if (
        filters.songRelationship &&
        !node.songRelationships?.includes(filters.songRelationship)
    ) {
        return false;
    }
    if (filters.releaseScope && !node.releaseScopes?.includes(filters.releaseScope)) return false;
    if (filters.performerOnly && !node.isPerformer) {
        return false;
    }
    if (
        filters.albumCategory !== undefined &&
        node.albumCategory !== filters.albumCategory
    ) {
        return false;
    }
    return true;
};

const baseFeatureNodesFrom = (
    nodes: ExploreNode[],
    scene: ExploreScene,
    feature: ExploreFeature,
): ExploreNode[] =>
    nodes.filter(
        (node) =>
            feature.relation !== null &&
            node.relation === feature.relation &&
            node.key !== scene.focus.key &&
            matchesFilters(node, feature.baseFilter ?? {}),
    );

/** Data panels retain aggregates that share one graph identity. */
const baseFeatureNodes = (scene: ExploreScene, feature: ExploreFeature): ExploreNode[] =>
    baseFeatureNodesFrom(scene.tableNodes ?? scene.nodes, scene, feature);

const graphFeatureNodes = (
    scene: ExploreScene,
    feature: ExploreFeature,
    filters: ExploreFeatureFilters = {},
): ExploreNode[] =>
    baseFeatureNodesFrom(scene.nodes, scene, feature)
        .filter((node) => matchesFilters(node, filters));

export const featureNodes = (
    scene: ExploreScene,
    feature: ExploreFeature,
    filters: ExploreFeatureFilters = {},
): ExploreNode[] =>
    baseFeatureNodes(scene, feature).filter((node) => matchesFilters(node, filters));

const aggregate = (
    values: Array<[string, number]>,
): Array<[string, number]> => {
    const counts = new Map<string, number>();
    for (const [label, value] of values) {
        if (!label || value <= 0) continue;
        counts.set(label, (counts.get(label) ?? 0) + value);
    }
    return [...counts.entries()].sort(
        (left, right) => right[1] - left[1] || left[0].localeCompare(right[0], "ja"),
    );
};

const rankingComparison = (
    feature: ExploreFeature,
    nodes: ExploreNode[],
): ExploreComparisonModel | null => {
    const rows = nodes
        .flatMap((node): Array<[string, number]> =>
            node.statValue !== undefined && node.statValue > 0
                ? [[node.label, node.statValue]]
                : [],
        )
        .sort(
            (left, right) => right[1] - left[1] || left[0].localeCompare(right[0], "ja"),
        );
    const unit = nodes.find((node) => node.statLabel)?.statLabel ?? "件";
    if (rows.length < 2 || unit === "曲目") return null;
    return {
        title: `${feature.label}の上位比較`,
        description: `${unit}の登録値が大きい順に比較`,
        unit,
        rows,
    };
};

export const buildExploreComparison = (
    scene: ExploreScene,
    feature: ExploreFeature,
    filters: ExploreFeatureFilters = {},
): ExploreComparisonModel | null => {
    const nodes = featureNodes(scene, feature, filters);

    if (
        scene.focus.kind === "group" &&
        feature.relation === "subjects" &&
        feature.baseFilter?.kind === "person"
    ) {
        const rows = aggregate(
            nodes.map((node) => [
                node.cohort === "current"
                    ? "現役"
                    : node.cohort === "trainee"
                      ? "研修生"
                      : "OG",
                1,
            ]),
        );
        if (rows.length >= 2) {
            return {
                title: "メンバー構成",
                description: "現在の在籍区分ごとの人数",
                unit: "人",
                rows,
            };
        }
    }

    if (scene.mode === "creator" && feature.relation === "songs") {
        const rows = aggregate(
            nodes.flatMap((node) =>
                (node.creatorRoles ?? []).map(
                    (role): [string, number] => [creatorRoleLabels[role], 1],
                ),
            ),
        );
        if (rows.length >= 2) {
            return {
                title: "制作役割別の楽曲数",
                description: "複数の役割を担当した楽曲はそれぞれに集計",
                unit: "曲",
                rows,
            };
        }
    }

    if (feature.relation === "albums") {
        const rows = aggregate(
            nodes.map((node) => [node.albumCategoryLabel || node.kicker || "区分未登録", 1]),
        );
        if (rows.length >= 2) {
            return {
                title: "作品区分の内訳",
                description: "シングル・アルバムなど登録区分ごとの作品数",
                unit: "作",
                rows,
            };
        }
    }

    if (feature.relation === "events") {
        const rows = aggregate(
            nodes.flatMap((node) =>
                (node.tags ?? []).map((tag): [string, number] => [tag, 1]),
            ),
        );
        if (rows.length >= 2) {
            return {
                title: "イベント分類の内訳",
                description: "ひとつのイベントに複数タグがある場合は重複して集計",
                unit: "件",
                rows,
            };
        }
    }

    if (feature.relation === "subjects") {
        const kinds = aggregate(
            nodes.flatMap((node): Array<[string, number]> =>
                node.kind === "person"
                    ? [["人物", 1]]
                    : node.kind === "group"
                      ? [["グループ", 1]]
                      : [],
            ),
        );
        if (kinds.length >= 2) {
            return {
                title: `${feature.label}の構成`,
                description: "人物とグループの登録対象数",
                unit: "対象",
                rows: kinds,
            };
        }
    }

    return rankingComparison(feature, nodes);
};

export const buildExplorePrefectureRows = (
    scene: ExploreScene,
    feature: ExploreFeature,
    filters: ExploreFeatureFilters = {},
): Array<[string, number]> => {
    const venueRows = aggregate(
        featureNodes(scene, feature, filters).flatMap((node): Array<[string, number]> =>
            node.prefectureName
                ? [[
                      node.prefectureName,
                      feature.relation === "performances"
                          ? 1
                          : Math.max(1, node.statValue ?? 1),
                  ]]
                : [],
        ),
    );
    if (venueRows.length > 0) return venueRows;
    if (feature.relation !== "events") return [];
    return aggregate(
        (scene.geographyRows ?? []).map(
            (row): [string, number] => [row.prefectureName, 1],
        ),
    );
};

/**
 * Builds the event drill-down data for a prefecture map.  Event cards do not
 * carry a location themselves, so use their associated performance rows as
 * the source of truth for both the prefecture and the event date.
 */
export const buildExplorePrefectureEvents = (
    scene: ExploreScene,
    feature: ExploreFeature,
    filters: ExploreFeatureFilters = {},
): DetailPrefectureMapEvent[] => {
    const featureRows = featureNodes(scene, feature, filters);
    const eventIds = feature.relation === "events"
        ? new Set(
              featureRows.flatMap((node) =>
                  node.ref?.kind === "event" ? [node.ref.id] : [],
              ),
          )
        : null;
    const performanceRows = eventIds
        ? (scene.tableNodes ?? scene.nodes).filter(
              (node) =>
                  node.relation === "performances" &&
                  node.eventId !== null &&
                  node.eventId !== undefined &&
                  eventIds.has(node.eventId),
          )
        : featureRows.filter((node) => node.relation === "performances");

    const events = new Map<
        number,
        {
            eventId: number;
            eventName: string;
            firstDate: string | null;
            lastDate: string | null;
            countByPrefecture: Map<string, number>;
            count: number;
        }
    >();
    for (const row of performanceRows) {
        const eventId = row.eventId;
        if (typeof eventId !== "number" || !Number.isInteger(eventId)) continue;
        const existing = events.get(eventId);
        const date = row.startDate ?? null;
        const prefectureName = row.prefectureName?.trim() ?? "";
        if (existing) {
            existing.count += 1;
            if (prefectureName) {
                existing.countByPrefecture.set(
                    prefectureName,
                    (existing.countByPrefecture.get(prefectureName) ?? 0) + 1,
                );
            }
            if (date && (!existing.firstDate || date < existing.firstDate)) {
                existing.firstDate = date;
            }
            if (date && (!existing.lastDate || date > existing.lastDate)) {
                existing.lastDate = date;
            }
            continue;
        }
        events.set(eventId, {
            eventId,
            eventName: row.eventName || row.label,
            firstDate: date,
            lastDate: date,
            countByPrefecture: new Map(prefectureName ? [[prefectureName, 1]] : []),
            count: 1,
        });
    }

    return [...events.values()]
        .map((event) => ({
            eventId: event.eventId,
            eventName: event.eventName,
            dateLabel: formatDateRangeYmd(event.firstDate, event.lastDate),
            countByPrefecture: Object.fromEntries(event.countByPrefecture),
            count: event.count,
        }))
        .sort(
            (left, right) =>
                right.count - left.count || right.dateLabel.localeCompare(left.dateLabel),
        );
};

const buildFeature = (
    scene: ExploreScene,
    feature: Omit<ExploreFeature, "count" | "views">,
): ExploreFeature | null => {
    const draft: ExploreFeature = { ...feature, count: 0, views: [] };
    const count = baseFeatureNodes(scene, draft).length;
    if (count === 0) return null;

    if (feature.relation === "setlist") {
        return {
            ...draft,
            count,
            views: [featureView("setlist", "曲順")],
        };
    }

    const views = [featureView("list", "一覧")];
    if (buildExplorePrefectureRows(scene, { ...draft, count, views }).length > 0) {
        views.push(featureView("map", "地図"));
    }
    return { ...draft, count, views };
};

const subjectFeatures = (scene: ExploreScene): ExploreFeature[] => {
    const features: ExploreFeature[] = [];
    const push = (feature: Omit<ExploreFeature, "count" | "views">) => {
        const built = buildFeature(scene, feature);
        if (built) features.push(built);
    };

    if (scene.focus.kind === "group" && scene.mode === "subject") {
        push({
            key: "members",
            label: "メンバー",
            relation: "subjects",
            baseFilter: { kind: "person" },
        });
        return features;
    }
    if (scene.focus.kind === "person" && scene.mode === "subject") {
        push({
            key: "affiliations",
            label: "所属",
            relation: "subjects",
            baseFilter: { kind: "group" },
        });
        push({
            key: "related-people",
            label: "関係する人物",
            relation: "subjects",
            baseFilter: { kind: "person" },
        });
        return features;
    }
    if (scene.mode === "song") {
        push({
            key: "performers",
            label: "歌唱者",
            relation: "subjects",
            baseFilter: { performerOnly: true },
        });
        return features;
    }

    push({
        key: "subjects",
        label:
            scene.mode === "event" || scene.mode === "venue"
                  ? "出演者"
                  : scene.mode === "overview"
                    ? "人物・グループ"
                    : "紐づく実体",
        relation: "subjects",
    });
    return features;
};

const relationFeature = (
    scene: ExploreScene,
    key: string,
    label: string,
    relation: ExploreRelation,
): ExploreFeature | null => buildFeature(scene, { key, label, relation });

const domainCount = (scene: ExploreScene, features: ExploreFeature[]): number =>
    new Set(features.flatMap((feature) => baseFeatureNodes(scene, feature).map((node) => node.key))).size;

const featureDomain = (
    scene: ExploreScene,
    key: Exclude<ExploreFeatureDomainKey, "all">,
    label: string,
    features: Array<ExploreFeature | null>,
): ExploreFeatureDomain | null => {
    const present = features.filter((feature): feature is ExploreFeature => Boolean(feature));
    if (present.length === 0) return null;
    return { key, label, count: domainCount(scene, present), features: present };
};

export const cardFeatureDomains = (scene: ExploreScene): ExploreFeatureDomain[] => {
    const allCount = scene.nodes.filter(
        (node) => node.relation !== "focus" && node.relation !== "history",
    ).length;
    const domains: ExploreFeatureDomain[] = [
        {
            key: "all",
            label: "全体",
            count: allCount,
            features: [
                {
                    key: "network",
                    label: "関係図",
                    count: allCount,
                    relation: null,
                    views: [featureView("network", "関係図")],
                },
            ],
        },
    ];

    const people = featureDomain(scene, "people", "人・所属", subjectFeatures(scene));
    const personFocus = scene.focus.kind === "person" && scene.mode === "subject";
    const works = featureDomain(scene, "works", personFocus ? "リリース作品" : "楽曲・作品", [
        personFocus
            ? buildFeature(scene, {
                  key: "released-songs",
                  label: "発表した楽曲",
                  relation: "songs",
                  baseFilter: { songRelationship: "released" },
              })
            : relationFeature(
                  scene,
                  "songs",
                  scene.mode === "album"
                      ? "収録曲"
                      : scene.mode === "creator"
                        ? "制作曲"
                        : "楽曲",
                  "songs",
              ),
        relationFeature(scene, "albums", "作品", "albums"),
    ]);
    const performance = featureDomain(scene, "performance", personFocus ? "歌唱・公演" : "公演・セトリ", [
        personFocus
            ? buildFeature(scene, {
                  key: "performed-songs",
                  label: "歌った楽曲",
                  relation: "songs",
                  baseFilter: { songRelationship: "performed" },
              })
            : null,
        relationFeature(scene, "performances", "公演", "performances"),
        relationFeature(scene, "events", "イベント単位", "events"),
        relationFeature(scene, "setlist", "セットリスト", "setlist"),
    ]);
    const credits = featureDomain(scene, "credits", "制作・名義", [
        relationFeature(scene, "creators", "制作クレジット", "creators"),
    ]);

    for (const domain of [people, works, performance, credits]) {
        if (domain) domains.push(domain);
    }
    return domains;
};

export const featureFacets = (
    scene: ExploreScene,
    feature: ExploreFeature,
): ExploreFeatureFacet[] => {
    const nodes = baseFeatureNodes(scene, feature);
    const facets: ExploreFeatureFacet[] = [];
    const personCount = nodes.filter((node) => node.kind === "person").length;
    const groupCount = nodes.filter((node) => node.kind === "group").length;
    if (personCount > 0 && groupCount > 0) {
        facets.push({
            key: "kind",
            label: "対象",
            options: [
                { value: null, label: "すべて", count: personCount + groupCount },
                { value: "person", label: "人物", count: personCount },
                { value: "group", label: "グループ", count: groupCount },
            ],
        });
    }

    if (groupCount === 0 && personCount > 0) {
        const cohortOptions: ExploreFeatureFacetOption[] = [
            { value: null, label: "すべて", count: personCount },
            {
                value: "current",
                label: "現役",
                count: nodes.filter((node) => node.cohort === "current").length,
            },
            {
                value: "og",
                label: "OG",
                count: nodes.filter((node) => node.cohort === "og").length,
            },
            {
                value: "trainee",
                label: "研修生",
                count: nodes.filter((node) => node.cohort === "trainee").length,
            },
        ].filter((option) => option.value === null || option.count > 0);
        if (cohortOptions.length > 2) {
            facets.push({ key: "cohort", label: "在籍区分", options: cohortOptions });
        }
    }

    if (feature.relation === "songs" && scene.mode === "creator") {
        const options: ExploreFeatureFacetOption[] = [
            { value: null, label: "すべて", count: nodes.length },
            ...(["lyricist", "composer", "arranger"] as CreatorRole[]).map((role) => ({
                value: role,
                label: creatorRoleLabels[role],
                count: nodes.filter((node) => node.creatorRoles?.includes(role)).length,
            })),
        ].filter((option) => option.value === null || option.count > 0);
        if (options.length > 2) facets.push({ key: "creatorRole", label: "担当", options });
    }

    if (feature.relation === "albums") {
        const categories = new Map<number, { label: string; count: number }>();
        for (const node of nodes) {
            if (node.albumCategory === undefined) continue;
            const current = categories.get(node.albumCategory) ?? {
                label: node.albumCategoryLabel || `区分${node.albumCategory}`,
                count: 0,
            };
            current.count += 1;
            categories.set(node.albumCategory, current);
        }
        if (categories.size > 1) {
            facets.push({
                key: "albumCategory",
                label: "作品区分",
                options: [
                    { value: null, label: "すべて", count: nodes.length },
                    ...[...categories.entries()].map(([value, category]) => ({
                        value,
                        label: category.label,
                        count: category.count,
                    })),
                ],
            });
        }
    }
    if (
        scene.focus.kind === "person" &&
        (feature.key === "released-songs" || feature.relation === "albums")
    ) {
        const directCount = nodes.filter((node) => node.releaseScopes?.includes("direct")).length;
        const groupReleaseCount = nodes.filter((node) => node.releaseScopes?.includes("group")).length;
        if (directCount > 0 && groupReleaseCount > 0) {
            facets.push({
                key: "releaseScope",
                label: "発表名義",
                options: [
                    { value: null, label: "すべて", count: nodes.length },
                    { value: "direct", label: "本人名義", count: directCount },
                    { value: "group", label: "所属グループ名義", count: groupReleaseCount },
                ],
            });
        }
    }
    return facets;
};

export const filterExploreSceneForFeature = (
    scene: ExploreScene,
    feature: ExploreFeature,
    filters: ExploreFeatureFilters = {},
): ExploreScene => {
    if (!feature.relation) return scene;
    const keptKeys = new Set(graphFeatureNodes(scene, feature, filters).map((node) => node.key));
    const nodes = scene.nodes.filter(
        (node) => node.relation !== feature.relation || keptKeys.has(node.key),
    );
    return {
        ...scene,
        nodes,
        relations: scene.relations.map((summary) =>
            summary.relation === feature.relation
                ? { ...summary, count: keptKeys.size }
                : summary,
        ),
    };
};
