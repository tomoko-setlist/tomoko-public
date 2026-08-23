import { sortEventTagsByPriority } from "../../lib/eventTagPriority";

import type { ExploreRelation, ExploreScene } from "./exploreTypes";

export type ExploreEventTagOption = {
    name: string;
    count: number;
};

export const exploreRelationUsesEventTags = (
    relation: ExploreRelation | null,
): boolean => relation === "events" || relation === "performances";

export const eventTagOptionsForScene = (scene: ExploreScene): ExploreEventTagOption[] => {
    const counts = new Map<string, number>();
    for (const node of scene.nodes) {
        if (node.relation !== "events" || node.kind !== "event") continue;
        for (const tag of new Set(node.tags ?? [])) {
            counts.set(tag, (counts.get(tag) ?? 0) + 1);
        }
    }
    return sortEventTagsByPriority(
        [...counts].map(([name, count]) => ({ name, count })),
    );
};

export const filterExploreSceneByEventTags = (
    scene: ExploreScene,
    selectedTags: string[],
): ExploreScene => {
    if (selectedTags.length === 0) return scene;
    const selected = new Set(selectedTags);
    const matchesSelectedTags = (node: ExploreScene["nodes"][number]): boolean =>
        (node.relation !== "events" && node.relation !== "performances") ||
        Boolean(node.tags?.some((tag) => selected.has(tag)));
    const nodes = scene.nodes.filter(matchesSelectedTags);
    const tableNodes = scene.tableNodes?.filter(matchesSelectedTags);
    const countNodes = tableNodes ?? nodes;
    const eventCount = countNodes.filter(
        (node) => node.relation === "events" && node.kind === "event",
    ).length;
    const performanceCount = countNodes.filter(
        (node) => node.relation === "performances" && node.kind === "stage",
    ).length;
    return {
        ...scene,
        nodes,
        ...(tableNodes ? { tableNodes } : {}),
        geographyRows: scene.geographyRows?.filter((row) =>
            row.tags.some((tag) => selected.has(tag)),
        ),
        relations: scene.relations.map((relation) =>
            relation.relation === "events"
                ? { ...relation, count: eventCount }
                : relation.relation === "performances"
                  ? { ...relation, count: performanceCount }
                  : relation,
        ),
    };
};
