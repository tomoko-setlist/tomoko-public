import type { ExploreNode, ExploreRelation } from "./exploreTypes";

export type ExplorePlacedNode = {
    node: ExploreNode;
    x: number;
    y: number;
    width: number;
    height: number;
    scale: number;
    locked: boolean;
    peripheral: boolean;
    dot?: boolean;
    lensStrength?: number;
};

export type ExploreLayout = {
    contentWidth: number;
    contentHeight: number;
    compact: boolean;
    focus: ExplorePlacedNode;
    nodes: ExplorePlacedNode[];
    sections: Array<{
        relation: ExploreRelation;
        y: number;
    }>;
};

export const cullExplorePlacedNodesForViewport = (
    nodes: ExplorePlacedNode[],
    focusKey: string,
    transform: { x: number; y: number; scale: number },
    viewportWidth: number,
    viewportHeight: number,
): ExplorePlacedNode[] => {
    if (transform.scale < 1.35) return nodes;
    const overscanX = Math.max(640, viewportWidth * 1.5);
    const overscanY = Math.max(480, viewportHeight * 1.5);
    return nodes.filter((placed) => {
        if (placed.node.key === focusKey) return true;
        const centerX = transform.x + placed.x * transform.scale;
        const centerY = transform.y + placed.y * transform.scale;
        const halfWidth = Math.max(28, placed.width * transform.scale * 0.5);
        const halfHeight = Math.max(20, placed.height * transform.scale * 0.5);
        return (
            centerX + halfWidth >= -overscanX &&
            centerX - halfWidth <= viewportWidth + overscanX &&
            centerY + halfHeight >= -overscanY &&
            centerY - halfHeight <= viewportHeight + overscanY
        );
    });
};

export const exploreSemanticZoomProgress = (displayScale: number): number => {
    const linear = Math.min(1, Math.max(0, (displayScale - 1) / 5.5));
    return linear * linear * (3 - 2 * linear);
};

export const mobileCompactFocusMinimumDimensions = (): { width: number; height: number } => ({
    width: 112,
    height: 72,
});

const viewportLensActivation = (displayScale: number): number => {
    const linear = Math.min(1, Math.max(0, (displayScale - 1) / 1.5));
    return linear * linear * (3 - 2 * linear);
};

export const applyExploreViewportLens = (
    layout: ExploreLayout,
    displayScale: number,
    viewportCenter: { x: number; y: number },
): ExploreLayout => {
    const activation = viewportLensActivation(displayScale);
    if (activation <= 0) return layout;
    const safeScale = Math.max(1, displayScale);
    const candidates = layout.nodes.filter(
        (placed) => placed.node.kind !== "signal" && !placed.dot,
    );
    const anchor = candidates
        .map((placed) => ({
            placed,
            distance: Math.hypot(
                (placed.x - viewportCenter.x) * safeScale,
                (placed.y - viewportCenter.y) * safeScale,
            ),
        }))
        .sort((left, right) => left.distance - right.distance)[0];
    if (!anchor || anchor.distance > 220) return layout;

    const nodes = layout.nodes.map((placed) => {
        if (placed.node.key === anchor.placed.node.key) {
            return { ...placed, lensStrength: activation };
        }
        const dx = placed.x - anchor.placed.x;
        const dy = placed.y - anchor.placed.y;
        const distance = Math.max(1, Math.hypot(dx, dy));
        const screenDistance = distance * safeScale;
        const proximity = Math.max(0, 1 - screenDistance / 380);
        const escapeDistance = (220 * activation * proximity * proximity) / safeScale;
        if (escapeDistance <= 0) return placed;
        return {
            ...placed,
            x: placed.x + (dx / distance) * escapeDistance,
            y: placed.y + (dy / distance) * escapeDistance,
        };
    });
    return {
        ...layout,
        focus: nodes.find((placed) => placed.node.key === layout.focus.node.key) ?? layout.focus,
        nodes,
    };
};
