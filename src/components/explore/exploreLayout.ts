import {
    exploreNodeMagnitude,
    exploreNodeStrength,
    exploreNodeVisualTier,
} from "./exploreModel";

import type { ExploreNode, ExploreRelation, ExploreScene } from "./exploreTypes";
import type { ExploreLayout, ExplorePlacedNode } from "./exploreViewport";

export {
    applyExploreViewportLens,
    cullExplorePlacedNodesForViewport,
    exploreSemanticZoomProgress,
    mobileCompactFocusMinimumDimensions,
    type ExploreLayout,
    type ExplorePlacedNode,
} from "./exploreViewport";

type MutablePlacedNode = ExplorePlacedNode & {
    targetX: number;
    targetY: number;
};

const hashKey = (value: string): number => {
    let hash = 2166136261;
    for (let index = 0; index < value.length; index += 1) {
        hash ^= value.charCodeAt(index);
        hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0) / 4294967295;
};

const compareNodePriority = (left: ExploreNode, right: ExploreNode): number => {
    return (
        Number(Boolean(right.primary)) - Number(Boolean(left.primary)) ||
        exploreNodeStrength(right) - exploreNodeStrength(left) ||
        exploreNodeMagnitude(right) - exploreNodeMagnitude(left) ||
        (right.relationCount ?? 0) - (left.relationCount ?? 0) ||
        left.label.localeCompare(right.label, "ja")
    );
};

const renderLimitForViewport = (
    width: number,
    expandedRelation: boolean,
): number => {
    if (width >= 1500) return expandedRelation ? 520 : 360;
    if (width < 700) return expandedRelation ? 220 : 140;
    if (width < 1000) return expandedRelation ? 280 : 180;
    return expandedRelation ? 360 : 220;
};

const selectRenderableNodes = (
    nodes: ExploreNode[],
    limit: number,
    preferredRelation: ExploreRelation | null,
): ExploreNode[] => {
    if (nodes.length <= limit) return nodes;

    const selected: ExploreNode[] = [];
    const selectedKeys = new Set<string>();
    const add = (node: ExploreNode | undefined) => {
        if (!node || selected.length >= limit || selectedKeys.has(node.key)) return;
        selected.push(node);
        selectedKeys.add(node.key);
    };
    const parentKeys = new Set(
        nodes.map((node) => node.relatedTo).filter((key): key is string => Boolean(key)),
    );
    const sorted = [...nodes].sort(
        (left, right) =>
            Number(parentKeys.has(right.key)) - Number(parentKeys.has(left.key)) ||
            compareNodePriority(left, right),
    );

    const byRelation = new Map<ExploreRelation, ExploreNode[]>();
    sorted.forEach((node) => {
        const bucket = byRelation.get(node.relation) ?? [];
        bucket.push(node);
        byRelation.set(node.relation, bucket);
    });
    const relationFloor = Math.max(1, Math.min(12, Math.floor(limit / byRelation.size)));
    byRelation.forEach((bucket) => bucket.slice(0, relationFloor).forEach(add));

    if (preferredRelation && preferredRelation !== "focus" && preferredRelation !== "setlist") {
        const preferredBudget = Math.floor(limit * 0.9);
        sorted
            .filter((node) => node.relation === preferredRelation)
            .slice(0, preferredBudget)
            .forEach(add);
    }

    sorted.forEach(add);

    return selected;
};

const sceneWithinRenderBudget = (
    scene: ExploreScene,
    width: number,
    activeRelation: ExploreRelation | null,
): ExploreScene => {
    const expandedRelation = Boolean(
        activeRelation &&
        activeRelation !== "focus" &&
        activeRelation !== "setlist" &&
        activeRelation !== "history",
    );
    const limit = renderLimitForViewport(width, expandedRelation);
    const setlistNodes = scene.nodes.filter((node) => node.relation === "setlist");
    const candidates = scene.nodes.filter(
        (node) => node.key !== scene.focus.key && node.relation !== "setlist",
    );
    const selected = selectRenderableNodes(candidates, limit, activeRelation);
    if (selected.length === candidates.length) return scene;
    return {
        ...scene,
        nodes: [scene.focus, ...selected, ...setlistNodes],
    };
};

const nodeDimensions = (
    node: ExploreNode,
    focus: boolean,
    compact: boolean,
    expanded = false,
): { width: number; height: number } => {
    if (focus) {
        if (compact) return { width: 320, height: 450 };
        return node.kind === "signal"
            ? { width: 430, height: 440 }
            : { width: 500, height: 510 };
    }
    if (node.kind === "entry") {
        return compact ? { width: 286, height: 62 } : { width: 244, height: 66 };
    }
    const tier = Math.max(expanded ? 5 : 0, exploreNodeVisualTier(node));
    const tracks = compact
        ? {
              group: [
                  [18, 18], [24, 20], [32, 24], [46, 30], [68, 42],
                  [94, 58], [122, 72], [154, 90], [188, 108],
              ],
              person: [
                  [16, 16], [22, 18], [30, 22], [42, 28], [62, 38],
                  [84, 52], [108, 66], [134, 80], [160, 96],
              ],
              other: [
                  [16, 16], [22, 18], [30, 22], [44, 28], [64, 40],
                  [90, 54], [116, 68], [144, 84], [174, 100],
              ],
          }
        : {
              group: [
                  [20, 18], [28, 20], [40, 26], [60, 34], [88, 46],
                  [126, 66], [172, 88], [224, 112], [276, 140],
              ],
              person: [
                  [18, 18], [24, 20], [34, 24], [50, 30], [72, 40],
                  [104, 58], [138, 74], [170, 92], [204, 112],
              ],
              other: [
                  [18, 18], [26, 20], [38, 24], [58, 32], [86, 46],
                  [122, 64], [158, 82], [196, 102], [242, 122],
              ],
          };
    const track = node.kind === "group"
        ? tracks.group
        : node.kind === "person"
          ? tracks.person
          : tracks.other;
    const [width, height] = track[tier];
    return { width, height };
};

const peripheralNodeDimensions = (
    node: ExploreNode,
    compact: boolean,
): { width: number; height: number } => {
    const tier = exploreNodeVisualTier(node);
    const widths = compact
        ? [16, 20, 26, 34, 42, 52, 62, 72, 82]
        : [16, 20, 26, 34, 44, 56, 68, 80, 94];
    const heights = [16, 18, 20, 22, 26, 30, 34, 38, 42];
    return { width: widths[tier], height: heights[tier] };
};

type AlignedArea = {
    left: number;
    right: number;
    top: number;
    bottom: number;
};

const alignedArea = (
    scene: ExploreScene,
    relation: ExploreRelation,
    width: number,
    height: number,
): AlignedArea => {
    if (scene.mode === "overview") {
        return { left: width * 0.06, right: width * 0.94, top: 366, bottom: height - 80 };
    }
    if (scene.mode === "song") {
        if (relation === "subjects") {
            return { left: 36, right: width * 0.31, top: 108, bottom: height - 88 };
        }
        if (relation === "events") {
            return { left: width * 0.69, right: width - 36, top: 108, bottom: height * 0.43 };
        }
        if (relation === "performances") {
            return { left: width * 0.55, right: width - 36, top: height * 0.74, bottom: height - 72 };
        }
        if (relation === "creators") {
            return { left: width * 0.69, right: width - 36, top: height * 0.49, bottom: height * 0.7 };
        }
        if (relation === "venues") {
            return { left: 36, right: width - 36, top: height * 0.76, bottom: height - 72 };
        }
    }
    if (scene.mode === "event") {
        if (relation === "subjects") {
            return { left: 36, right: width * 0.31, top: 225, bottom: height * 0.7 };
        }
        if (relation === "songs") {
            return { left: width * 0.69, right: width - 36, top: 225, bottom: height * 0.7 };
        }
        if (relation === "performances") {
            return { left: 36, right: width - 36, top: height * 0.76, bottom: height - 72 };
        }
        if (relation === "venues") {
            return { left: 36, right: width - 36, top: height * 0.76, bottom: height - 72 };
        }
    }
    if (relation === "subjects") {
        return { left: 36, right: width * 0.31, top: 108, bottom: height * 0.72 };
    }
    if (relation === "songs") {
        return { left: width * 0.69, right: width - 36, top: 108, bottom: height * 0.72 };
    }
    if (relation === "events") {
        return { left: width * 0.58, right: width - 36, top: height * 0.76, bottom: height - 72 };
    }
    if (relation === "performances") {
        return { left: 36, right: width * 0.55, top: height * 0.76, bottom: height - 72 };
    }
    if (relation === "venues") {
        return { left: 36, right: width - 36, top: height * 0.76, bottom: height - 72 };
    }
    return { left: 36, right: width - 36, top: 90, bottom: height - 80 };
};

const peripheralPosition = (
    node: ExploreNode,
    index: number,
    width: number,
    height: number,
    dimensions: { width: number; height: number },
): { x: number; y: number } => {
    const edge = index % 4;
    const stackIndex = Math.floor(index / 4);
    const marginX = dimensions.width / 2 + 8;
    const marginY = dimensions.height / 2 + 8;
    const verticalStep = Math.max(54, Math.round(dimensions.height * 0.68));
    const horizontalStep = Math.max(76, Math.round(dimensions.width * 0.68));
    const verticalSlots = Math.max(1, Math.floor((height - 180) / verticalStep));
    const horizontalSlots = Math.max(1, Math.floor((width - marginX * 2) / horizontalStep));
    const offset = Math.round(hashKey(`${node.key}:${index}`) * 4);
    if (edge === 0 || edge === 1) {
        const slot = stackIndex % verticalSlots;
        const layer = Math.floor(stackIndex / verticalSlots);
        return {
            x: edge === 0
                ? marginX + layer * 11 + offset
                : width - marginX - layer * 11 - offset,
            y: 88 + marginY + slot * verticalStep,
        };
    }
    const slot = stackIndex % horizontalSlots;
    const layer = Math.floor(stackIndex / horizontalSlots);
    return {
        x: marginX + slot * horizontalStep,
        y: edge === 2
            ? 70 + marginY + layer * 11 + offset
            : height - 70 - marginY - layer * 11 - offset,
    };
};

const placeOverviewSubjects = (
    scene: ExploreScene,
    nodes: ExploreNode[],
    width: number,
    height: number,
    focusPoint: { x: number; y: number },
): MutablePlacedNode[] => {
    const groups = nodes
        .filter((node) => node.kind === "group")
        .sort(
            (left, right) =>
                Number(Boolean(right.primary)) - Number(Boolean(left.primary)) ||
                exploreNodeStrength(right) - exploreNodeStrength(left) ||
                exploreNodeMagnitude(right) - exploreNodeMagnitude(left) ||
                left.label.localeCompare(right.label, "ja"),
        );
    const primaryGroups = groups.filter((group) => group.primary);
    const columns = width >= 900 ? 3 : width >= 700 ? 2 : 1;
    const margin = 28;
    const cellWidth = (width - margin * 2) / columns;
    const rowHeight = 158;
    const rowContentHeight = 140;
    const focusDimensions = nodeDimensions(scene.focus, true, false);
    const focusRect = {
        left: focusPoint.x - focusDimensions.width / 2,
        right: focusPoint.x + focusDimensions.width / 2,
        top: focusPoint.y - focusDimensions.height / 2,
        bottom: focusPoint.y + focusDimensions.height / 2,
    };
    const startY = columns >= 3 ? 84 : focusRect.bottom + 28;
    const availableHeight = height - 74 - startY;
    const availableRows = availableHeight < rowContentHeight
        ? 0
        : 1 + Math.floor((availableHeight - rowContentHeight) / rowHeight);
    const slots: Array<{ left: number; right: number; top: number }> = [];
    for (let row = 0; row < availableRows; row += 1) {
        const top = startY + row * rowHeight;
        const bottom = top + rowContentHeight;
        const overlapsFocusY = top < focusRect.bottom && bottom > focusRect.top;
        for (let column = 0; column < columns; column += 1) {
            let left = margin + column * cellWidth;
            let right = left + cellWidth;
            if (overlapsFocusY) {
                const center = (left + right) / 2;
                if (center < focusPoint.x) right = Math.min(right, focusRect.left - 18);
                else if (center > focusPoint.x) left = Math.max(left, focusRect.right + 18);
                else continue;
            }
            if (right - left < 170) continue;
            slots.push({ left, right, top });
        }
    }
    const hubLimit = slots.length;
    const hubCandidates = primaryGroups.length > 0 ? primaryGroups : groups;
    const hubs = hubCandidates.slice(0, hubLimit);
    const hubKeys = new Set(hubs.map((hub) => hub.key));
    const placedKeys = new Set<string>();
    const placed: MutablePlacedNode[] = [];

    hubs.forEach((group, hubIndex) => {
        const slot = slots[hubIndex];
        const cellLeft = slot.left;
        const slotWidth = slot.right - slot.left;
        const rowTop = slot.top;
        const groupBaseSize = nodeDimensions(group, false, false);
        const relatedMembers = nodes
            .filter((node) => node.kind === "person" && node.relatedTo === group.key)
            .sort(
                (left, right) =>
                    exploreNodeStrength(right) - exploreNodeStrength(left) ||
                    exploreNodeMagnitude(right) - exploreNodeMagnitude(left),
            )
            .slice(0, slotWidth >= 360 ? 1 : 0);
        const memberSizes = relatedMembers.map((member) => nodeDimensions(member, false, false));
        const sideBySide = slotWidth >= 360;
        const largestMemberWidth = Math.max(
            0,
            ...memberSizes.map((size) => Math.min(size.width, slotWidth * 0.28)),
        );
        const groupWidth = sideBySide
            ? Math.min(groupBaseSize.width, slotWidth - largestMemberWidth - 42)
            : Math.min(groupBaseSize.width, slotWidth - 20);
        const groupSize = {
            width: Math.min(slotWidth, Math.max(160, groupWidth)),
            height: Math.min(rowContentHeight, groupBaseSize.height),
        };
        const groupX = sideBySide
            ? cellLeft + 14 + groupSize.width / 2
            : cellLeft + slotWidth / 2;
        const groupY = rowTop + groupSize.height / 2;
        placed.push({
            node: group,
            x: groupX,
            y: groupY,
            width: groupSize.width,
            height: groupSize.height,
            scale: 1,
            locked: true,
            peripheral: false,
            targetX: groupX,
            targetY: groupY,
        });
        placedKeys.add(group.key);

        let memberCursorY = rowTop;
        relatedMembers.forEach((member, memberIndex) => {
            const baseSize = memberSizes[memberIndex];
            const memberSize = sideBySide
                ? {
                      width: Math.min(baseSize.width, slotWidth * 0.28),
                      height: Math.min(baseSize.height, 72),
                  }
                : { width: Math.min(baseSize.width, (slotWidth - 32) / 2), height: baseSize.height };
            const memberX = sideBySide
                ? cellLeft + slotWidth - memberSize.width / 2 - 14
                : cellLeft + slotWidth * (memberIndex === 0 ? 0.27 : 0.73);
            const memberY = sideBySide
                ? memberCursorY + memberSize.height / 2
                : rowTop + groupSize.height + 12 + memberSize.height / 2;
            placed.push({
                node: member,
                x: memberX,
                y: memberY,
                width: memberSize.width,
                height: memberSize.height,
                scale: 1,
                locked: true,
                peripheral: false,
                targetX: memberX,
                targetY: memberY,
            });
            if (sideBySide) memberCursorY += memberSize.height + 12;
            placedKeys.add(member.key);
        });
    });

    const peripheralNodes = nodes.filter(
        (node) => !placedKeys.has(node.key) && (!node.primary || !hubKeys.has(node.key)),
    );
    peripheralNodes.forEach((node, index) => {
        const baseSize = nodeDimensions(node, false, false);
        const size = {
            width: Math.min(132, baseSize.width),
            height: Math.min(86, baseSize.height),
        };
        const position = peripheralPosition(node, index, width, height, size);
        placed.push({
            node,
            x: position.x,
            y: position.y,
            width: size.width,
            height: size.height,
            scale: 1,
            locked: false,
            peripheral: true,
            targetX: position.x,
            targetY: position.y,
        });
    });
    return placed;
};

const placeCluster = (
    scene: ExploreScene,
    relation: ExploreRelation,
    nodes: ExploreNode[],
    width: number,
    height: number,
    compact: boolean,
    focusPoint: { x: number; y: number },
): MutablePlacedNode[] => {
    if (scene.mode === "overview" && relation === "subjects") {
        return placeOverviewSubjects(scene, nodes, width, height, focusPoint);
    }
    if (relation === "history" || relation === "alumni") {
        return nodes.map((node, index) => {
            const dimensions = peripheralNodeDimensions(node, compact);
            const position = peripheralPosition(node, index, width, height, dimensions);
            return {
                node,
                x: position.x,
                y: position.y,
                width: dimensions.width,
                height: dimensions.height,
                scale: 1,
                locked: false,
                peripheral: true,
                targetX: position.x,
                targetY: position.y,
            };
        });
    }
    const area = alignedArea(scene, relation, width, height);
    const parentKeys = new Set(
        nodes
            .map((node) => node.relatedTo)
            .filter((key): key is string => Boolean(key)),
    );
    const orderedNodes = [...nodes].sort(
        (left, right) =>
            Number(Boolean(right.ref)) - Number(Boolean(left.ref)) ||
            Number(parentKeys.has(right.key)) - Number(parentKeys.has(left.key)) ||
            Number(Boolean(right.primary)) - Number(Boolean(left.primary)) ||
            exploreNodeStrength(right) - exploreNodeStrength(left) ||
            exploreNodeMagnitude(right) - exploreNodeMagnitude(left) ||
            left.label.localeCompare(right.label, "ja"),
    );
    const dimensions = orderedNodes.map((node) => nodeDimensions(node, false, compact));
    const maxWidth = Math.max(...dimensions.map((size) => size.width));
    const maxHeight = Math.max(...dimensions.map((size) => size.height));
    const areaWidth = Math.max(maxWidth, area.right - area.left);
    const areaHeight = Math.max(maxHeight, area.bottom - area.top);
    const columns = Math.max(1, Math.floor(areaWidth / (maxWidth + 14)));
    const rows = Math.max(1, Math.floor(areaHeight / (maxHeight + 16)));
    const capacity = Math.max(1, columns * rows);
    const alignedCount = Math.min(orderedNodes.length, capacity);
    const usedColumns = Math.min(columns, alignedCount);
    const usedRows = Math.ceil(alignedCount / usedColumns);
    const cellWidth = areaWidth / usedColumns;
    const cellHeight = areaHeight / Math.max(1, usedRows);
    const availablePositions = Array.from({ length: alignedCount }, (_, index) => ({
        x: area.left + cellWidth * ((index % usedColumns) + 0.5),
        y: area.top + cellHeight * (Math.floor(index / usedColumns) + 0.5),
    }));
    const assignedPositions = new Map<string, { x: number; y: number }>();
    const maxAreaDistance = Math.hypot(areaWidth, areaHeight);
    return orderedNodes.map((node, index) => {
        const baseSize = dimensions[index];
        const peripheral = index >= capacity || node.ref === null;
        const size = peripheral && !compact
            ? { width: Math.min(126, baseSize.width), height: Math.min(84, baseSize.height) }
            : baseSize;
        let position: { x: number; y: number };
        if (peripheral) {
            position = peripheralPosition(
                node,
                Math.max(0, index - capacity),
                width,
                height,
                size,
            );
        } else {
            const source = node.relatedTo
                ? (assignedPositions.get(node.relatedTo) ?? focusPoint)
                : focusPoint;
            const idealDistance = (1 - exploreNodeStrength(node)) * maxAreaDistance * 0.58;
            let selectedIndex = 0;
            let selectedScore = Number.POSITIVE_INFINITY;
            availablePositions.forEach((candidate, candidateIndex) => {
                const distance = Math.hypot(candidate.x - source.x, candidate.y - source.y);
                const score = Math.abs(distance - idealDistance);
                if (score < selectedScore) {
                    selectedIndex = candidateIndex;
                    selectedScore = score;
                }
            });
            const candidate = availablePositions.splice(selectedIndex, 1)[0];
            const jitterX = Math.min(9, Math.max(0, (cellWidth - size.width) / 2 - 4));
            const jitterY = Math.min(7, Math.max(0, (cellHeight - size.height) / 2 - 4));
            position = {
                x: candidate.x + (hashKey(`${node.key}:x`) * 2 - 1) * jitterX,
                y: candidate.y + (hashKey(`${node.key}:y`) * 2 - 1) * jitterY,
            };
            assignedPositions.set(node.key, position);
        }
        return {
            node,
            x: position.x,
            y: position.y,
            width: size.width,
            height: size.height,
            scale: 1,
            locked: !peripheral,
            peripheral,
            targetX: position.x,
            targetY: position.y,
        };
    });
};

type PlacementRect = {
    left: number;
    right: number;
    top: number;
    bottom: number;
};

const placedNodeRect = (node: ExplorePlacedNode): PlacementRect => {
    const depth = node.dot
        ? 0
        : node.node.relation === "focus"
          ? 9
          : node.peripheral
            ? 3
            : 6;
    return {
        left: node.x - node.width / 2,
        right: node.x + node.width / 2 + depth,
        top: node.y - node.height / 2,
        bottom: node.y + node.height / 2 + depth,
    };
};

const focusVisualRect = (
    focus: ExplorePlacedNode,
    collisionScale: number,
): PlacementRect => {
    if (collisionScale <= 1) return placedNodeRect(focus);
    const diameter = Math.max(focus.width, focus.height) * collisionScale;
    return {
        left: focus.x - diameter / 2,
        right: focus.x + diameter / 2,
        top: focus.y - diameter / 2,
        bottom: focus.y + diameter / 2,
    };
};

const rectsOverlap = (
    candidate: PlacementRect,
    obstacle: PlacementRect,
    clearance: number,
): boolean =>
    candidate.left < obstacle.right + clearance &&
    candidate.right > obstacle.left - clearance &&
    candidate.top < obstacle.bottom + clearance &&
    candidate.bottom > obstacle.top - clearance;

const createPlacementIndex = (initial: PlacementRect[], cellSize = 128) => {
    const buckets = new Map<number, PlacementRect[]>();
    const bucketRange = (rect: PlacementRect, padding: number) => ({
        left: Math.floor((rect.left - padding) / cellSize),
        right: Math.floor((rect.right + padding) / cellSize),
        top: Math.floor((rect.top - padding) / cellSize),
        bottom: Math.floor((rect.bottom + padding) / cellSize),
    });
    const bucketKey = (x: number, y: number): number => y * 100_000 + x;
    const add = (rect: PlacementRect) => {
        const range = bucketRange(rect, 0);
        for (let y = range.top; y <= range.bottom; y += 1) {
            for (let x = range.left; x <= range.right; x += 1) {
                const key = bucketKey(x, y);
                const bucket = buckets.get(key) ?? [];
                if (!buckets.has(key)) buckets.set(key, bucket);
                bucket.push(rect);
            }
        }
    };
    initial.forEach(add);
    return {
        add,
        overlaps: (candidate: PlacementRect, clearance: number): boolean => {
            const range = bucketRange(candidate, clearance);
            for (let y = range.top; y <= range.bottom; y += 1) {
                for (let x = range.left; x <= range.right; x += 1) {
                    const bucket = buckets.get(bucketKey(x, y));
                    if (!bucket) continue;
                    for (const obstacle of bucket) {
                        if (rectsOverlap(candidate, obstacle, clearance)) return true;
                    }
                }
            }
            return false;
        },
    };
};

const clampLayoutValue = (value: number, minimum: number, maximum: number): number =>
    Math.min(maximum, Math.max(minimum, value));

const isLargeCard = (placed: ExplorePlacedNode): boolean =>
    !placed.dot &&
    ((placed.width >= 196 && placed.height >= 96) ||
        placed.width * placed.height >= 26_000 ||
        (Boolean(placed.node.primary) && placed.width * placed.height >= 9_000));

const clearLargeCardAreas = (
    nodes: MutablePlacedNode[],
    focus: MutablePlacedNode,
    focusCollisionScale: number,
    width: number,
    height: number,
): void => {
    const gap = 16;
    const allNodes = [focus, ...nodes];
    const protectedNodes = allNodes.filter(
        (placed) => placed.node.key === focus.node.key || isLargeCard(placed),
    );
    const protectedKeys = new Set(protectedNodes.map((placed) => placed.node.key));
    const protectedRect = (placed: MutablePlacedNode): PlacementRect => {
        return placed.node.key === focus.node.key
            ? focusVisualRect(focus, focusCollisionScale)
            : placedNodeRect(placed);
    };

    const cardRectAt = (
        placed: MutablePlacedNode,
        x: number,
        y: number,
    ): PlacementRect => {
        const depth = placed.node.relation === "focus" ? 9 : placed.peripheral ? 3 : 6;
        return {
            left: x - placed.width / 2,
            right: x + placed.width / 2 + depth,
            top: y - placed.height / 2,
            bottom: y + placed.height / 2 + depth,
        };
    };

    for (let pass = 0; pass < 4; pass += 1) {
        let moved = false;
        for (const placed of allNodes) {
            if (protectedKeys.has(placed.node.key)) continue;
            const overlappingCard = protectedNodes.find((large) =>
                rectsOverlap(placedNodeRect(placed), protectedRect(large), gap),
            );
            if (!overlappingCard) continue;

            const obstacle = protectedRect(overlappingCard);
            const halfWidth = placed.width / 2;
            const halfHeight = placed.height / 2;
            const horizontalAnchors = [placed.x, obstacle.left, obstacle.right];
            const verticalAnchors = [placed.y, obstacle.top, obstacle.bottom];
            const perimeterCandidates: Array<{ x: number; y: number }> = [];
            const verticalStep = Math.max(18, placed.height + 8);
            for (let y = halfHeight + 70; y <= height - halfHeight - 54; y += verticalStep) {
                perimeterCandidates.push(
                    { x: obstacle.left - gap - halfWidth - 6, y },
                    { x: obstacle.right + gap + halfWidth, y },
                );
            }
            const horizontalStep = Math.max(22, placed.width + 8);
            for (let x = halfWidth + 12; x <= width - halfWidth - 12; x += horizontalStep) {
                perimeterCandidates.push(
                    { x, y: obstacle.top - gap - halfHeight - 6 },
                    { x, y: obstacle.bottom + gap + halfHeight },
                );
            }
            const candidates = [
                ...verticalAnchors.flatMap((y) => [
                    { x: obstacle.left - gap - halfWidth - 6, y },
                    { x: obstacle.right + gap + halfWidth, y },
                ]),
                ...horizontalAnchors.flatMap((x) => [
                    { x, y: obstacle.top - gap - halfHeight - 6 },
                    { x, y: obstacle.bottom + gap + halfHeight },
                ]),
                ...perimeterCandidates,
            ].map((candidate) => ({
                x: clampLayoutValue(candidate.x, halfWidth + 12, width - halfWidth - 12),
                y: clampLayoutValue(candidate.y, halfHeight + 70, height - halfHeight - 54),
            }));

            const selected = candidates
                .filter((candidate) => {
                    const rect = cardRectAt(placed, candidate.x, candidate.y);
                    return (
                        protectedNodes.every(
                            (large) => !rectsOverlap(rect, protectedRect(large), gap),
                        ) &&
                        allNodes.every(
                            (other) =>
                                other.node.key === placed.node.key ||
                                protectedKeys.has(other.node.key) ||
                                !rectsOverlap(rect, placedNodeRect(other), 3),
                        )
                    );
                })
                .map((candidate) => ({
                    ...candidate,
                    score: Math.hypot(candidate.x - placed.x, candidate.y - placed.y),
                }))
                .sort((left, right) => left.score - right.score)[0];
            if (!selected) {
                const dimensions = dotDimensions(placed.node);
                let dotPosition: { x: number; y: number } | undefined;
                const seen = new Set<string>();
                const isOpenDotPosition = (candidate: { x: number; y: number }): boolean => {
                    const rect = {
                        left: candidate.x - dimensions.width / 2,
                        right: candidate.x + dimensions.width / 2,
                        top: candidate.y - dimensions.height / 2,
                        bottom: candidate.y + dimensions.height / 2,
                    };
                    return (
                        protectedNodes.every(
                            (large) => !rectsOverlap(rect, protectedRect(large), 5),
                        ) &&
                        allNodes.every(
                            (other) =>
                                other.node.key === placed.node.key ||
                                !rectsOverlap(rect, placedNodeRect(other), 2),
                        )
                    );
                };
                const maxRadius = Math.max(width, height);
                for (let radius = 18; radius <= maxRadius && !dotPosition; radius += 18) {
                    const ring = [
                        { x: placed.x - radius, y: placed.y },
                        { x: placed.x + radius, y: placed.y },
                        { x: placed.x, y: placed.y - radius },
                        { x: placed.x, y: placed.y + radius },
                        { x: placed.x - radius, y: placed.y - radius },
                        { x: placed.x + radius, y: placed.y - radius },
                        { x: placed.x - radius, y: placed.y + radius },
                        { x: placed.x + radius, y: placed.y + radius },
                    ];
                    for (const position of ring) {
                        const candidate = {
                            x: clampLayoutValue(position.x, 10, width - 10),
                            y: clampLayoutValue(position.y, 78, height - 72),
                        };
                        const key = `${candidate.x}:${candidate.y}`;
                        if (seen.has(key)) continue;
                        seen.add(key);
                        if (isOpenDotPosition(candidate)) {
                            dotPosition = candidate;
                            break;
                        }
                    }
                }
                if (!dotPosition) continue;
                placed.width = dimensions.width;
                placed.height = dimensions.height;
                placed.dot = true;
                placed.peripheral = true;
                placed.locked = true;
                placed.x = dotPosition.x;
                placed.y = dotPosition.y;
                placed.targetX = dotPosition.x;
                placed.targetY = dotPosition.y;
            } else {
                placed.x = selected.x;
                placed.y = selected.y;
                placed.targetX = selected.x;
                placed.targetY = selected.y;
            }
            moved = true;
        }
        if (!moved) break;
    }
};

const clearFocusVisualArea = (
    nodes: MutablePlacedNode[],
    focus: MutablePlacedNode,
    focusCollisionScale: number,
    width: number,
    height: number,
): void => {
    if (focusCollisionScale <= 1) return;
    const gap = 24;
    const focusRect = focusVisualRect(focus, focusCollisionScale);
    for (const placed of nodes) {
        if (!rectsOverlap(placedNodeRect(placed), focusRect, gap)) continue;
        const halfWidth = placed.width / 2;
        const halfHeight = placed.height / 2;
        const candidates = [
            { x: focusRect.left - gap - halfWidth, y: placed.y },
            { x: focusRect.right + gap + halfWidth, y: placed.y },
            { x: placed.x, y: focusRect.top - gap - halfHeight },
            { x: placed.x, y: focusRect.bottom + gap + halfHeight },
        ]
            .map((candidate) => ({
                x: clampLayoutValue(candidate.x, halfWidth + 12, width - halfWidth - 12),
                y: clampLayoutValue(candidate.y, halfHeight + 70, height - halfHeight - 54),
            }))
            .filter((candidate) => {
                const rect = {
                    left: candidate.x - halfWidth,
                    right: candidate.x + halfWidth,
                    top: candidate.y - halfHeight,
                    bottom: candidate.y + halfHeight,
                };
                return !rectsOverlap(rect, focusRect, gap / 2);
            });
        const selected = candidates.sort((left, right) =>
            Math.hypot(left.x - placed.x, left.y - placed.y) -
            Math.hypot(right.x - placed.x, right.y - placed.y),
        )[0];
        if (!selected) continue;
        placed.x = selected.x;
        placed.y = selected.y;
        placed.targetX = selected.x;
        placed.targetY = selected.y;
    }
};

const desktopFeaturePanelRect = (
    width: number,
    viewportHeight: number,
): PlacementRect => {
    const top = 74;
    const left = Math.min(620, Math.max(540, width * 0.44));
    const panelHeight = Math.min(560, Math.max(0, viewportHeight - 100));
    return {
        left,
        right: width - 18,
        top,
        bottom: top + panelHeight,
    };
};

const dotDimensions = (node: ExploreNode): { width: number; height: number } => {
    const diameter = 12 + Math.round(exploreNodeStrength(node) * 4);
    return { width: diameter, height: diameter };
};

const placeNodesAsDots = (
    nodes: ExploreNode[],
    width: number,
    height: number,
    obstacles: PlacementRect[],
    sourcePositions: Map<string, { x: number; y: number }>,
): MutablePlacedNode[] => {
    if (nodes.length === 0) return [];
    const step = 18;
    const top = 76;
    const bottom = Math.max(top + step, height - 72);
    const candidates: Array<{ x: number; y: number }> = [];
    let row = 0;
    for (let y = top; y <= bottom; y += step) {
        const offset = row % 2 === 0 ? 0 : step / 2;
        let column = 0;
        for (let x = 8 + offset; x <= width - 8; x += step) {
            const candidateX = Math.max(
                8,
                Math.min(width - 8, x + (hashKey(`cube:${row}:${column}:x`) * 2 - 1) * 0.4),
            );
            const candidateY = Math.max(
                top,
                Math.min(bottom, y + (hashKey(`cube:${row}:${column}:y`) * 2 - 1) * 0.8),
            );
            const candidate = {
                left: candidateX - 8,
                right: candidateX + 8,
                top: candidateY - 8,
                bottom: candidateY + 8,
            };
            if (obstacles.some((obstacle) => rectsOverlap(candidate, obstacle, 2))) continue;
            candidates.push({ x: candidateX, y: candidateY });
            column += 1;
        }
        row += 1;
    }
    const fallbackColumns = Math.max(1, Math.floor((width - 16) / step));
    const distanceRange = Math.min(width, height) * 0.43;
    return nodes.map((node, index) => {
        const source = node.relatedTo
            ? (sourcePositions.get(node.relatedTo) ?? { x: width / 2, y: height / 2 })
            : { x: width / 2, y: height / 2 };
        const idealDistance = 18 + (1 - exploreNodeStrength(node)) * distanceRange;
        let selectedIndex = 0;
        let selectedScore = Number.POSITIVE_INFINITY;
        candidates.forEach((candidate, candidateIndex) => {
            const distance = Math.hypot(candidate.x - source.x, candidate.y - source.y);
            const score =
                Math.abs(distance - idealDistance) +
                hashKey(`${node.key}:cube:${candidateIndex}`) * distanceRange * 0.055;
            if (score < selectedScore) {
                selectedIndex = candidateIndex;
                selectedScore = score;
            }
        });
        const fallbackRow = Math.floor(index / fallbackColumns);
        const position = candidates.length > 0
            ? candidates.splice(selectedIndex, 1)[0]
            : {
                  x: 8 + (index % fallbackColumns) * step,
                  y: top + fallbackRow * step,
              };
        const dimensions = dotDimensions(node);
        sourcePositions.set(node.key, position);
        return {
            node,
            x: position.x,
            y: Math.min(bottom, position.y),
            width: dimensions.width,
            height: dimensions.height,
            scale: 1,
            locked: true,
            peripheral: true,
            dot: true,
            targetX: position.x,
            targetY: Math.min(bottom, position.y),
        };
    });
};

const arrangePeripheralNodes = (
    nodes: MutablePlacedNode[],
    width: number,
    baseHeight: number,
    focus: MutablePlacedNode,
    contentEnd: number,
    extraObstacles: PlacementRect[] = [],
): number => {
    const peripheralNodes = nodes.filter((node) => node.peripheral);
    const dotOnly = peripheralNodes.filter((node) => node.node.ref === null);
    const parentKeys = new Set(
        peripheralNodes
            .map((node) => node.node.relatedTo)
            .filter((key): key is string => Boolean(key)),
    );
    const peripheral = peripheralNodes
        .filter((node) => node.node.ref !== null)
        .sort(
            (left, right) =>
                Number(parentKeys.has(right.node.key)) -
                    Number(parentKeys.has(left.node.key)) ||
                exploreNodeStrength(right.node) - exploreNodeStrength(left.node) ||
                exploreNodeMagnitude(right.node) - exploreNodeMagnitude(left.node) ||
                left.node.label.localeCompare(right.node.label, "ja"),
    );
    if (peripheral.length === 0 && dotOnly.length === 0) {
        return Math.max(baseHeight, contentEnd);
    }
    const obstacles: PlacementRect[] = [focus, ...nodes.filter((node) => !node.peripheral)].map(
        placedNodeRect,
    );
    const sourcePositions = new Map<string, { x: number; y: number }>(
        [focus, ...nodes.filter((node) => !node.peripheral)].map((node) => [
            node.node.key,
            { x: node.x, y: node.y },
        ]),
    );
    obstacles.push({
        left: Math.max(0, focus.x + focus.width / 2 - 24),
        right: Math.min(width, focus.x + focus.width / 2 + 190),
        top: focus.y + focus.height / 2 - 36,
        bottom: focus.y + focus.height / 2 + 38,
    });
    obstacles.push({ left: Math.max(0, width - 310), right: width, top: 70, bottom: 148 });
    obstacles.push(...extraObstacles);
    const occupied = [...obstacles];
    const assign = (
        placed: MutablePlacedNode,
        x: number,
        y: number,
        dimensions: { width: number; height: number },
        slotWidth: number,
        slotHeight: number,
    ) => {
        const jitterX = Math.min(3, Math.max(0, (slotWidth - dimensions.width) / 2 - 3));
        const jitterY = Math.min(3, Math.max(0, (slotHeight - dimensions.height) / 2 - 3));
        placed.x = x + (hashKey(`${placed.node.key}:px`) * 2 - 1) * jitterX;
        placed.y = y + (hashKey(`${placed.node.key}:py`) * 2 - 1) * jitterY;
        placed.width = dimensions.width;
        placed.height = dimensions.height;
        placed.scale = 1;
        placed.locked = true;
        placed.dot = false;
        placed.targetX = placed.x;
        placed.targetY = placed.y;
        occupied.push(placedNodeRect(placed));
        sourcePositions.set(placed.node.key, { x: placed.x, y: placed.y });
    };

    const makeCandidates = (
        slotWidth: number,
        slotHeight: number,
        gapX: number,
        gapY: number,
    ): Array<PlacementRect & { x: number; y: number }> => {
        const columns = Math.max(1, Math.floor((width - 24 + gapX) / (slotWidth + gapX)));
        const gridWidth = columns * slotWidth + (columns - 1) * gapX;
        const startX = (width - gridWidth) / 2;
        const candidates: Array<PlacementRect & { x: number; y: number }> = [];
        for (
            let rowTop = 72;
            rowTop + slotHeight <= baseHeight - 70;
            rowTop += slotHeight + gapY
        ) {
            for (let column = 0; column < columns; column += 1) {
                const left = startX + column * (slotWidth + gapX);
                const candidate = {
                    left,
                    right: left + slotWidth,
                    top: rowTop,
                    bottom: rowTop + slotHeight,
                    x: left + slotWidth / 2,
                    y: rowTop + slotHeight / 2,
                };
                if (occupied.some((obstacle) => rectsOverlap(candidate, obstacle, 3))) continue;
                candidates.push(candidate);
            }
        }
        return candidates;
    };

    const unplaced = new Set(peripheral);
    const distanceRange = Math.min(width, baseHeight) * 0.46;
    const placePass = (
        candidatesToPlace: MutablePlacedNode[],
        options: {
            slotWidth: number;
            slotHeight: number;
            gapX: number;
            gapY: number;
            limit?: number;
            dimensions: (placed: MutablePlacedNode) => { width: number; height: number };
        },
    ) => {
        const candidates = makeCandidates(
            options.slotWidth,
            options.slotHeight,
            options.gapX,
            options.gapY,
        );
        for (const placed of candidatesToPlace.slice(
            0,
            options.limit ?? candidatesToPlace.length,
        )) {
            if (candidates.length === 0) break;
            const source = placed.node.relatedTo
                ? (sourcePositions.get(placed.node.relatedTo) ?? { x: focus.x, y: focus.y })
                : { x: focus.x, y: focus.y };
            const idealDistance = 24 + (1 - exploreNodeStrength(placed.node)) * distanceRange;
            let candidateIndex = 0;
            let candidateScore = Number.POSITIVE_INFINITY;
            candidates.forEach((candidate, index) => {
                const distance = Math.hypot(candidate.x - source.x, candidate.y - source.y);
                const score = Math.abs(distance - idealDistance);
                if (score < candidateScore) {
                    candidateIndex = index;
                    candidateScore = score;
                }
            });
            const candidate = candidates.splice(candidateIndex, 1)[0];
            assign(
                placed,
                candidate.x,
                candidate.y,
                options.dimensions(placed),
                options.slotWidth,
                options.slotHeight,
            );
            unplaced.delete(placed);
            for (let index = candidates.length - 1; index >= 0; index -= 1) {
                if (rectsOverlap(candidates[index], placedNodeRect(placed), 3)) {
                    candidates.splice(index, 1);
                }
            }
        }
    };

    const largeBudget = Math.max(
        8,
        Math.min(20, Math.floor((width * baseHeight) / 52_000)),
    );
    placePass(peripheral, {
        slotWidth: 136,
        slotHeight: 68,
        gapX: 5,
        gapY: 6,
        limit: largeBudget,
        dimensions: ({ node }) => {
            const base = nodeDimensions(node, false, false, true);
            return {
                width: Math.min(128, Math.max(76, base.width)),
                height: Math.min(60, Math.max(38, base.height)),
            };
        },
    });
    placePass(
        [...unplaced].filter((placed) => exploreNodeVisualTier(placed.node) >= 4),
        {
            slotWidth: 74,
            slotHeight: 34,
            gapX: 4,
            gapY: 4,
            dimensions: ({ node }) => {
                const base = peripheralNodeDimensions(node, false);
                return { width: Math.min(68, base.width), height: Math.min(28, base.height) };
            },
        },
    );
    placePass(
        [...unplaced].filter((placed) => exploreNodeVisualTier(placed.node) >= 2),
        {
            slotWidth: 40,
            slotHeight: 22,
            gapX: 3,
            gapY: 3,
            dimensions: ({ node }) => {
                const base = peripheralNodeDimensions(node, false);
                return { width: Math.min(34, base.width), height: Math.min(18, base.height) };
            },
        },
    );

    if (unplaced.size === 0 && dotOnly.length === 0) {
        return Math.max(baseHeight, contentEnd);
    }
    const remaining = [...unplaced, ...dotOnly];
    const dotPlacements = placeNodesAsDots(
        remaining.map((placed) => placed.node),
        width,
        baseHeight,
        occupied,
        sourcePositions,
    );
    remaining.forEach((placed, index) => {
        const dot = dotPlacements[index];
        placed.x = dot.x;
        placed.y = dot.y;
        placed.width = dot.width;
        placed.height = dot.height;
        placed.scale = 1;
        placed.locked = true;
        placed.peripheral = true;
        placed.dot = true;
        placed.targetX = dot.x;
        placed.targetY = dot.y;
    });
    return Math.max(baseHeight, contentEnd);
};

const compactRelationOrder = (scene: ExploreScene): ExploreRelation[] => {
    if (scene.mode === "overview") return ["subjects", "alumni", "history"];
    if (scene.mode === "song") return ["artists", "albums", "subjects", "creators", "alumni", "performances", "events", "history"];
    if (scene.mode === "event") return ["subjects", "artists", "alumni", "songs", "performances", "setlist", "history"];
    if (scene.mode === "venue") return ["events", "subjects", "history"];
    if (scene.mode === "artist") return ["subjects", "songs", "albums", "history"];
    if (scene.mode === "album") return ["artists", "songs", "history"];
    return ["subjects", "alumni", "artists", "albums", "songs", "creators", "performances", "events", "history"];
};

const compactDensityDots = (
    nodes: ExploreNode[],
    width: number,
    startY: number,
): { nodes: ExplorePlacedNode[]; bottom: number } => {
    if (nodes.length === 0) return { nodes: [], bottom: startY };
    const margin = 14;
    const cellSize = 23;
    const columns = Math.max(1, Math.floor((width - margin * 2) / cellSize));
    const placed = nodes.map((node, index): ExplorePlacedNode => {
        const tier = exploreNodeVisualTier(node);
        const size = tier >= 7 ? 18 : tier >= 4 ? 15 : 12;
        return {
            node,
            x: margin + cellSize * (index % columns) + cellSize / 2,
            y: startY + cellSize * Math.floor(index / columns) + cellSize / 2,
            width: size,
            height: size,
            scale: 1,
            locked: true,
            peripheral: true,
            dot: true,
        };
    });
    return {
        nodes: placed,
        bottom: startY + Math.ceil(nodes.length / columns) * cellSize,
    };
};

const compactFocus = (
    scene: ExploreScene,
    width: number,
    height: number,
    top = 70,
): ExplorePlacedNode => ({
    node: scene.focus,
    x: width / 2,
    y: top + height / 2,
    width: Math.min(320, width - 24),
    height,
    scale: 1,
    locked: true,
    peripheral: false,
});

const buildCompactScrollableRelationLayout = (
    scene: ExploreScene,
    width: number,
    viewportHeight: number,
    activeRelation: ExploreRelation,
): ExploreLayout => {
    const focus = compactFocus(scene, width, 184);
    const selectedNodes = scene.nodes
        .filter(
            (node) =>
                node.key !== scene.focus.key &&
                node.relation === activeRelation &&
                node.ref !== null,
        )
        .sort(
            (left, right) =>
                Number(Boolean(right.primary)) - Number(Boolean(left.primary)) ||
                exploreNodeStrength(right) - exploreNodeStrength(left) ||
                exploreNodeMagnitude(right) - exploreNodeMagnitude(left) ||
                left.label.localeCompare(right.label, "ja"),
        );
    const columns = width >= 360 ? 2 : 1;
    const horizontalGap = 8;
    const verticalGap = 8;
    const margin = 12;
    const cardWidth = (width - margin * 2 - horizontalGap * (columns - 1)) / columns;
    const cardHeight = 72;
    const readingStart = focus.y + focus.height / 2 + 46;
    const selectedPlaced: ExplorePlacedNode[] = selectedNodes.map((node, index) => {
        const column = index % columns;
        const row = Math.floor(index / columns);
        return {
            node,
            x: margin + cardWidth / 2 + column * (cardWidth + horizontalGap),
            y: readingStart + cardHeight / 2 + row * (cardHeight + verticalGap),
            width: cardWidth,
            height: cardHeight,
            scale: 1,
            locked: true,
            peripheral: false,
        };
    });
    const otherNodes = scene.nodes.filter(
        (node) =>
            node.key !== scene.focus.key &&
            node.relation !== "setlist" &&
            (node.relation !== activeRelation || node.ref === null),
    );
    const rows = Math.ceil(selectedNodes.length / columns);
    const readingBottom = rows > 0
        ? readingStart + rows * cardHeight + (rows - 1) * verticalGap
        : readingStart;
    const dots = compactDensityDots(otherNodes, width, readingBottom + 26);
    return {
        contentWidth: width,
        contentHeight: Math.max(viewportHeight, dots.bottom + 72),
        compact: true,
        focus,
        nodes: [focus, ...selectedPlaced, ...dots.nodes],
        sections: [{ relation: activeRelation, y: readingStart - 28 }],
    };
};

const buildCompactExploreLayout = (
    scene: ExploreScene,
    width: number,
    viewportHeight: number,
    activeRelation: ExploreRelation | null,
): ExploreLayout => {
    if (activeRelation) {
        return buildCompactScrollableRelationLayout(
            scene,
            width,
            viewportHeight,
            activeRelation,
        );
    }
    const focus = compactFocus(scene, width, 450);
    const remaining = scene.nodes.filter((node) => node.key !== scene.focus.key);
    const objectNodes = remaining.filter((node) => node.relation !== "setlist");
    const availableRelations = new Set(objectNodes.map((node) => node.relation));
    const relationOrder = compactRelationOrder(scene).filter(
        (relation) => relation !== "setlist" && availableRelations.has(relation),
    );
    const orderedByRelation = new Map(
        relationOrder.map((relation) => [
            relation,
            objectNodes
                .filter((node) => node.relation === relation && node.ref !== null)
                .sort(
                    (left, right) =>
                        Number(Boolean(right.primary)) - Number(Boolean(left.primary)) ||
                        exploreNodeStrength(right) - exploreNodeStrength(left) ||
                        exploreNodeMagnitude(right) - exploreNodeMagnitude(left) ||
                        left.label.localeCompare(right.label, "ja"),
                ),
        ]),
    );
    const placed: ExplorePlacedNode[] = [focus];
    const sections: ExploreLayout["sections"] = [];
    const columns = width >= 360 ? 2 : 1;
    const margin = 12;
    const horizontalGap = 8;
    const verticalGap = 8;
    const cardWidth = (width - margin * 2 - horizontalGap * (columns - 1)) / columns;
    const cardHeight = 72;
    let cursor = focus.y + focus.height / 2 + 34;
    const featuredKeys = new Set<string>();
    for (const relation of relationOrder) {
        const candidates = orderedByRelation.get(relation) ?? [];
        const visible = candidates.slice(0, relation === "subjects" ? 6 : 4);
        if (visible.length === 0) continue;
        sections.push({ relation, y: cursor });
        const cardsTop = cursor + 26;
        visible.forEach((node, index) => {
            const column = index % columns;
            const row = Math.floor(index / columns);
            featuredKeys.add(node.key);
            placed.push({
                node,
                x: margin + cardWidth / 2 + column * (cardWidth + horizontalGap),
                y: cardsTop + cardHeight / 2 + row * (cardHeight + verticalGap),
                width: cardWidth,
                height: cardHeight,
                scale: 1,
                locked: true,
                peripheral: false,
            });
        });
        cursor = cardsTop + Math.ceil(visible.length / columns) * (cardHeight + verticalGap) + 12;
    }
    const density = compactDensityDots(
        objectNodes.filter((node) => !featuredKeys.has(node.key)),
        width,
        cursor,
    );
    placed.push(...density.nodes);
    cursor = density.bottom;

    return {
        contentWidth: width,
        contentHeight: Math.max(viewportHeight, cursor + 72),
        compact: true,
        focus,
        nodes: placed,
        sections,
    };
};

const buildDesktopRelationLayout = (
    scene: ExploreScene,
    width: number,
    viewportHeight: number,
    activeRelation: ExploreRelation,
    focusCollisionScale: number,
): ExploreLayout => {
    const panelRect = desktopFeaturePanelRect(width, viewportHeight);
    const focusDimensions = nodeDimensions(scene.focus, true, false);
    const focusPoint = {
        x: Math.max(focusDimensions.width / 2 + 20, Math.min(width * 0.27, 310)),
        y: 84 + focusDimensions.height / 2,
    };
    const focus: MutablePlacedNode = {
        node: scene.focus,
        x: focusPoint.x,
        y: focusPoint.y,
        width: focusDimensions.width,
        height: focusDimensions.height,
        scale: 1,
        locked: true,
        peripheral: false,
        targetX: focusPoint.x,
        targetY: focusPoint.y,
    };
    const remaining = scene.nodes.filter((node) => node.key !== scene.focus.key);
    const selectedNodes = remaining
        .filter((node) => node.relation === activeRelation && node.ref !== null)
        .sort(
            (left, right) =>
                Number(Boolean(right.primary)) - Number(Boolean(left.primary)) ||
                exploreNodeStrength(right) - exploreNodeStrength(left) ||
                (right.magnitude ?? 0) - (left.magnitude ?? 0) ||
                left.label.localeCompare(right.label, "ja"),
        );
    const readingStart = focus.y + focus.height / 2 + 36;
    const horizontalGap = 8;
    const verticalGap = 10;
    const availableWidth = width - 32;
    const panelClearance = 18;
    const baseHeight = Math.max(520, viewportHeight);
    const selectedPlaced: MutablePlacedNode[] = [];
    let cursorY = readingStart;
    let row: Array<{
        node: ExploreNode;
        size: { width: number; height: number };
    }> = [];
    let rowWidth = 0;

    const rowBounds = (): { left: number; right: number } => {
        const rowTop = cursorY;
        const rowBottom = cursorY + 96;
        const intersectsPanel =
            rowTop < panelRect.bottom + panelClearance &&
            rowBottom > panelRect.top - panelClearance;
        return {
            left: 16,
            right: intersectsPanel
                ? Math.max(16, panelRect.left - panelClearance)
                : width - 16,
        };
    };

    const flushRow = () => {
        if (row.length === 0) return;
        const bounds = rowBounds();
        const rowHeight = Math.max(...row.map((item) => item.size.height));
        const contentWidth =
            row.reduce((sum, item) => sum + item.size.width, 0) +
            horizontalGap * (row.length - 1);
        let cursorX = bounds.left + (bounds.right - bounds.left - contentWidth) / 2;
        row.forEach(({ node, size }) => {
            const x = cursorX + size.width / 2;
            const y = cursorY + rowHeight / 2 + (hashKey(`${node.key}:read-y`) * 2 - 1) * 4;
            selectedPlaced.push({
                node,
                x,
                y,
                width: size.width,
                height: size.height,
                scale: 1,
                locked: true,
                peripheral: false,
                targetX: x,
                targetY: y,
            });
            cursorX += size.width + horizontalGap;
        });
        cursorY += rowHeight + verticalGap;
        row = [];
        rowWidth = 0;
    };

    selectedNodes.forEach((node) => {
        const baseSize = nodeDimensions(node, false, false, true);
        const size = {
            width: Math.min(
                availableWidth,
                node.kind === "group" ? 210 : 180,
                baseSize.width,
            ),
            height: Math.min(96, baseSize.height),
        };
        const nextWidth = rowWidth + (row.length > 0 ? horizontalGap : 0) + size.width;
        const bounds = rowBounds();
        const rowAvailableWidth = bounds.right - bounds.left;
        if (row.length > 0 && nextWidth > rowAvailableWidth) flushRow();
        row.push({ node, size });
        rowWidth += (row.length > 1 ? horizontalGap : 0) + size.width;
    });
    flushRow();

    const selectedPlacedKeys = new Set(selectedPlaced.map((placed) => placed.node.key));
    const otherNodes = remaining.filter(
        (node) =>
            node.relation !== "setlist" &&
            (node.relation !== activeRelation || node.ref === null) &&
            !selectedPlacedKeys.has(node.key),
    );
    const otherPlaced = otherNodes.map<MutablePlacedNode>((node, index) => {
        const size = peripheralNodeDimensions(node, false);
        const position = peripheralPosition(node, index, width, baseHeight, size);
        return {
            node,
            x: position.x,
            y: position.y,
            width: size.width,
            height: size.height,
            scale: 1,
            locked: false,
            peripheral: true,
            targetX: position.x,
            targetY: position.y,
        };
    });
    const placed = [...selectedPlaced, ...otherPlaced];
    clearFocusVisualArea(placed, focus, focusCollisionScale, width, baseHeight);
    const relationEnd = Math.max(baseHeight, cursorY - verticalGap + 82);
    const contentHeight = Math.max(
        relationEnd,
        arrangePeripheralNodes(
            placed,
            width,
            baseHeight,
            focus,
            relationEnd,
            [
                {
                    left: 16,
                    right: width - 16,
                    top: readingStart - 56,
                    bottom: readingStart - 12,
                },
                {
                    left: panelRect.left - panelClearance,
                    right: panelRect.right + panelClearance,
                    top: panelRect.top - panelClearance,
                    bottom: panelRect.bottom + panelClearance,
                },
            ],
        ),
    );
    clearLargeCardAreas(placed, focus, focusCollisionScale, width, contentHeight);
    clearFocusVisualArea(placed, focus, focusCollisionScale, width, contentHeight);
    return {
        contentWidth: width,
        contentHeight,
        compact: false,
        focus,
        nodes: [focus, ...placed],
        sections: selectedPlaced.length > 0
            ? [{ relation: activeRelation, y: readingStart - 42 }]
            : [],
    };
};

export const buildExploreLayout = (
    scene: ExploreScene,
    viewportWidth: number,
    viewportHeight: number,
    activeRelation: ExploreRelation | null,
    focusCollisionScale = 1,
): ExploreLayout => {
    const width = Math.max(320, viewportWidth);
    const compact = width < 820;
    const layoutScene = sceneWithinRenderBudget(scene, width, activeRelation);
    if (compact) {
        return buildCompactExploreLayout(layoutScene, width, viewportHeight, activeRelation);
    }
    if (activeRelation) {
        return buildDesktopRelationLayout(
            layoutScene,
            width,
            viewportHeight,
            activeRelation,
            focusCollisionScale,
        );
    }
    const baseHeight = Math.max(520, viewportHeight);
    const focusDimensions = nodeDimensions(layoutScene.focus, true, compact);
    const focusPoint = {
        x: width * 0.5,
        y: 84 + focusDimensions.height / 2,
    };
    const focus: MutablePlacedNode = {
        node: layoutScene.focus,
        x: focusPoint.x,
        y: focusPoint.y,
        width: focusDimensions.width,
        height: focusDimensions.height,
        scale: 1,
        locked: true,
        peripheral: false,
        targetX: focusPoint.x,
        targetY: focusPoint.y,
    };
    const remaining = layoutScene.nodes.filter((node) => node.key !== layoutScene.focus.key);
    const normalNodes = remaining.filter((node) => node.relation !== "setlist");
    const placed: MutablePlacedNode[] = [];
    const relations = [...new Set(normalNodes.map((node) => node.relation))];
    for (const relation of relations) {
        placed.push(
            ...placeCluster(
                layoutScene,
                relation,
                normalNodes.filter((node) => node.relation === relation),
                width,
                baseHeight,
                compact,
                focusPoint,
            ),
        );
    }
    clearFocusVisualArea(placed, focus, focusCollisionScale, width, baseHeight);

    let contentHeight = baseHeight;
    contentHeight = Math.max(
        contentHeight,
        arrangePeripheralNodes(
            placed,
            width,
            baseHeight,
            focus,
            baseHeight,
        ),
    );
    clearLargeCardAreas(placed, focus, focusCollisionScale, width, contentHeight);
    clearFocusVisualArea(placed, focus, focusCollisionScale, width, contentHeight);
    return {
        contentWidth: width,
        contentHeight,
        compact: false,
        focus,
        nodes: [focus, ...placed],
        sections: [],
    };
};

const mobileMapRelationOrder: ExploreRelation[] = [
    "subjects",
    "songs",
    "performances",
    "events",
    "artists",
    "albums",
    "creators",
    "venues",
    "alumni",
    "history",
    "setlist",
];

const mobileMapNodeOrder = (
    left: ExploreNode,
    right: ExploreNode,
    groupFocused: boolean,
): number => {
    const groupPersonPriority = groupFocused
        ? Number(right.kind === "person") - Number(left.kind === "person")
        : 0;
    if (groupPersonPriority !== 0) return groupPersonPriority;
    return left.relation === "setlist" && right.relation === "setlist"
        ? (left.order ?? Number.MAX_SAFE_INTEGER) -
              (right.order ?? Number.MAX_SAFE_INTEGER) ||
          left.label.localeCompare(right.label, "ja")
        : Number(Boolean(right.ref)) - Number(Boolean(left.ref)) ||
          Number(Boolean(right.primary)) - Number(Boolean(left.primary)) ||
          compareNodePriority(left, right);
};

const selectMobileMapNodes = (scene: ExploreScene, limit: number): ExploreNode[] => {
    const groupFocused = scene.focus.kind === "group";
    const candidates = scene.nodes
        .filter((node) => node.key !== scene.focus.key)
        .sort((left, right) => mobileMapNodeOrder(left, right, groupFocused));
    if (candidates.length <= limit) return candidates;

    const buckets = new Map<ExploreRelation, ExploreNode[]>();
    candidates.forEach((node) => {
        const bucket = buckets.get(node.relation) ?? [];
        bucket.push(node);
        buckets.set(node.relation, bucket);
    });
    const selected: ExploreNode[] = [];
    const selectedKeys = new Set<string>();
    const add = (node: ExploreNode | undefined) => {
        if (!node || selected.length >= limit || selectedKeys.has(node.key)) return;
        selected.push(node);
        selectedKeys.add(node.key);
    };
    const relationOrder = mobileMapRelationOrder.filter((relation) => buckets.has(relation));
    const floor = Math.max(3, Math.min(12, Math.floor(limit / Math.max(1, relationOrder.length * 2))));
    if (groupFocused) {
        candidates.filter((node) => node.kind === "person").forEach(add);
    }
    relationOrder.forEach((relation) => buckets.get(relation)?.slice(0, floor).forEach(add));
    candidates.forEach(add);
    return selected;
};

const mobileCardSelection = (
    scene: ExploreScene,
    nodes: ExploreNode[],
    limit: number,
): Set<string> => {
    const buckets = new Map<ExploreRelation, ExploreNode[]>();
    nodes.forEach((node) => {
        const bucket = buckets.get(node.relation) ?? [];
        bucket.push(node);
        buckets.set(node.relation, bucket);
    });
    const selected = new Set<string>();
    const add = (node: ExploreNode) => {
        if (selected.size < limit) selected.add(node.key);
    };
    if (scene.focus.kind === "group") {
        nodes
            .filter((node) => node.kind === "person")
            .slice(0, limit)
            .forEach(add);
    }
    const relations = mobileMapRelationOrder.filter((relation) => buckets.has(relation));
    const floor = Math.max(2, Math.min(6, Math.floor(limit / Math.max(1, relations.length))));
    relations.forEach((relation) => {
        buckets.get(relation)?.slice(0, floor).forEach(add);
    });
    nodes.forEach(add);
    return selected;
};

const groupFocusMemberMinimum = (
    node: ExploreNode,
    card: boolean,
): { width: number; height: number } | null => {
    if (node.kind !== "person") return null;
    if (!card) {
        return node.cohort === "og"
            ? { width: 72, height: 42 }
            : { width: 67, height: 38 };
    }
    return node.cohort === "og"
        ? { width: 168, height: 94 }
        : { width: 152, height: 82 };
};

const angleDistance = (left: number, right: number): number => {
    const turn = Math.PI * 2;
    const distance = Math.abs(((left - right + Math.PI) % turn + turn) % turn - Math.PI);
    return distance;
};

/**
 * A landscape-phone map is intentionally not the desktop map scaled down.
 * The focus uses its real compact-card height and related objects are packed in
 * readable relation clusters around it. The rest remain small cards, not dots,
 * so their labels can progressively appear as the user pinches in.
 */
export const buildMobileExploreLayout = (
    scene: ExploreScene,
    canvasWidth: number,
    canvasHeight: number,
    options: { nodeLimit?: number; cardLimit?: number; earthFocus?: boolean } = {},
): ExploreLayout => {
    const width = Math.max(1400, canvasWidth);
    const height = Math.max(880, canvasHeight);
    let contentHeight = height;
    const focusPoint = { x: width / 2, y: height / 2 };
    const focus: MutablePlacedNode = {
        node: scene.focus,
        x: focusPoint.x,
        y: focusPoint.y,
        width: 430,
        height: 210,
        scale: 1,
        locked: true,
        peripheral: false,
        targetX: focusPoint.x,
        targetY: focusPoint.y,
    };
    const earthFocus = options.earthFocus ?? scene.focus.key === "signal:hello-project";
    const nodeLimit = Math.max(1, options.nodeLimit ?? 220);
    const requestedCardLimit = Math.max(1, Math.min(nodeLimit, options.cardLimit ?? 44));
    const nodes = selectMobileMapNodes(scene, nodeLimit);
    const groupMemberCount = scene.focus.kind === "group"
        ? nodes.filter((node) => node.kind === "person").length
        : 0;
    const cardLimit = Math.min(
        nodeLimit,
        Math.max(requestedCardLimit, Math.min(64, groupMemberCount)),
    );
    const cardKeys = mobileCardSelection(scene, nodes, cardLimit);
    const relationOrder = mobileMapRelationOrder.filter((relation) =>
        relation !== "setlist" && nodes.some((node) => node.relation === relation),
    );
    const relationAngles = new Map(
        relationOrder.map((relation, index) => [
            relation,
            -Math.PI / 2 + (Math.PI * 2 * index) / Math.max(1, relationOrder.length),
        ]),
    );
    const grid: Array<{ x: number; y: number }> = [];
    for (let y = 62; y <= height - 54; y += 28) {
        for (let x = 46; x <= width - 46; x += 34) grid.push({ x, y });
    }
    const occupied: PlacementRect[] = [
        earthFocus
            ? {
                  left: focusPoint.x - focus.width / 2,
                  right: focusPoint.x + focus.width / 2,
                  top: focusPoint.y - focus.width / 2,
                  bottom: focusPoint.y + focus.width / 2,
              }
            : placedNodeRect(focus),
    ];
    if (scene.focus.kind === "song") {
        occupied.push({
            left: focusPoint.x + 246,
            right: focusPoint.x + 438,
            top: focusPoint.y - 208,
            bottom: focusPoint.y + 56,
        });
    }
    const occupiedIndex = createPlacementIndex(occupied);
    const placed: MutablePlacedNode[] = [];
    const overflowNodes: ExploreNode[] = [];
    const orderedSetlistNodes = nodes
        .filter((node) => node.relation === "setlist")
        .sort(
            (left, right) =>
                (left.order ?? Number.MAX_SAFE_INTEGER) -
                    (right.order ?? Number.MAX_SAFE_INTEGER) ||
                left.label.localeCompare(right.label, "ja"),
        );
    const setlistNodeKeys = new Set(orderedSetlistNodes.map((node) => node.key));

    if (orderedSetlistNodes.length > 0) {
        const horizontalGap = 10;
        const verticalGap = 9;
        const sideMargin = 50;
        const focusLeft = focusPoint.x - focus.width / 2;
        const setlistRight = focusLeft - 24;
        const availableWidth = Math.max(240, setlistRight - sideMargin);
        const columns = orderedSetlistNodes.length > 26 && availableWidth >= 500 ? 2 : 1;
        const rows = Math.ceil(orderedSetlistNodes.length / columns);
        const cardWidth = Math.min(
            286,
            (availableWidth - horizontalGap * (columns - 1)) / columns,
        );
        const cardHeight = 56;
        const top = 68;
        const gridWidth = columns * cardWidth + (columns - 1) * horizontalGap;
        const left = setlistRight - gridWidth;
        const gridBottom = top + rows * cardHeight + Math.max(0, rows - 1) * verticalGap;
        contentHeight = Math.max(contentHeight, gridBottom + 64);

        orderedSetlistNodes.forEach((node, index) => {
            // Keep the setlist beside the detail card and read it vertically.
            // Very long setlists use at most two columns instead of spilling
            // underneath the focus card on a landscape canvas.
            const column = Math.floor(index / rows);
            const row = index % rows;
            const mutable: MutablePlacedNode = {
                node,
                x: left + cardWidth / 2 + column * (cardWidth + horizontalGap),
                y: top + cardHeight / 2 + row * (cardHeight + verticalGap),
                width: cardWidth,
                height: cardHeight,
                scale: 1,
                locked: true,
                peripheral: false,
                targetX: left + cardWidth / 2 + column * (cardWidth + horizontalGap),
                targetY: top + cardHeight / 2 + row * (cardHeight + verticalGap),
            };
            placed.push(mutable);
            const occupiedRect = placedNodeRect(mutable);
            occupied.push(occupiedRect);
            occupiedIndex.add(occupiedRect);
        });
    }

    nodes.forEach((node) => {
        if (setlistNodeKeys.has(node.key)) return;
        const card = cardKeys.has(node.key);
        const tier = exploreNodeVisualTier(node);
        const base = nodeDimensions(node, false, false, card);
        let size = card
            ? {
                  width: Math.min(226, Math.max(tier >= 7 ? 168 : tier >= 4 ? 116 : 86, base.width)),
                  height: Math.min(116, Math.max(tier >= 7 ? 84 : tier >= 4 ? 58 : 44, base.height)),
              }
            : {
                  width: tier >= 6 ? 72 : tier >= 5 ? 67 : tier >= 4 ? 54 : 44,
                  height: tier >= 6 ? 42 : tier >= 5 ? 38 : tier >= 4 ? 31 : 26,
              };
        if (scene.focus.kind === "group") {
            const memberMinimum = groupFocusMemberMinimum(node, card);
            if (memberMinimum) {
                size = {
                    width: Math.max(size.width, memberMinimum.width),
                    height: Math.max(size.height, memberMinimum.height),
                };
            } else if (
                card &&
                (node.kind === "song" || node.kind === "event" || node.kind === "stage")
            ) {
                size = {
                    width: Math.min(size.width, 148),
                    height: Math.min(size.height, 78),
                };
            }
        }
        const relationAngle = relationAngles.get(node.relation) ?? 0;
        const jitter = (hashKey(`${node.key}:mobile-angle`) - 0.5) * (card ? 0.62 : 1.05);
        const preferredAngle = relationAngle + jitter;
        const preferredRadius = card
            ? 292 + (1 - exploreNodeStrength(node)) * 230
            : 500 + (1 - exploreNodeStrength(node)) * 260;
        const choosePosition = (clearance: number) => {
            let selected: { x: number; y: number } | undefined;
            let selectedScore = Number.POSITIVE_INFINITY;
            for (const candidate of grid) {
                const rect: PlacementRect = {
                    left: candidate.x - size.width / 2,
                    right: candidate.x + size.width / 2 + 5,
                    top: candidate.y - size.height / 2,
                    bottom: candidate.y + size.height / 2 + 5,
                };
                if (occupiedIndex.overlaps(rect, clearance)) continue;
                const dx = candidate.x - focusPoint.x;
                const dy = candidate.y - focusPoint.y;
                const radius = Math.hypot(dx, dy);
                const angle = Math.atan2(dy, dx);
                const score =
                    Math.abs(radius - preferredRadius) * 1.25 +
                    angleDistance(angle, preferredAngle) * preferredRadius;
                if (score >= selectedScore) continue;
                selected = candidate;
                selectedScore = score;
            }
            return selected;
        };

        let position = choosePosition(card ? 12 : 4);
        if (!position && card) {
            const memberFallback = scene.focus.kind === "group" && node.kind === "person"
                ? node.cohort === "og"
                    ? { width: 128, height: 70 }
                    : { width: 116, height: 64 }
                : null;
            size = memberFallback ?? {
                width: tier >= 5 ? 72 : 54,
                height: tier >= 5 ? 42 : 31,
            };
            position = choosePosition(4);
        }
        if (!position) {
            size = { width: 44, height: 26 };
            position = choosePosition(2);
        }
        if (!position) {
            size = { width: 34, height: 20 };
            position = choosePosition(1);
        }
        if (!position) {
            size = { width: 26, height: 16 };
            position = choosePosition(0);
        }
        if (!position) {
            overflowNodes.push(node);
            return;
        }
        const mutable: MutablePlacedNode = {
            node,
            x: position.x,
            y: position.y,
            width: size.width,
            height: size.height,
            scale: 1,
            locked: true,
            peripheral: false,
            targetX: position.x,
            targetY: position.y,
        };
        placed.push(mutable);
        const occupiedRect = placedNodeRect(mutable);
        occupied.push(occupiedRect);
        occupiedIndex.add(occupiedRect);
    });

    // Keep the requested scene density even after the readable-card grid fills up.
    // Dots are deliberately compact and do not add card rendering cost at the
    // opening zoom level, while still making the complete relationship field visible.
    if (overflowNodes.length > 0) {
        const sourcePositions = new Map<string, { x: number; y: number }>([
            [focus.node.key, { x: focus.x, y: focus.y }],
            ...placed.map((node) => [node.node.key, { x: node.x, y: node.y }] as const),
        ]);
        placed.push(
            ...placeNodesAsDots(overflowNodes, width, height, occupied, sourcePositions),
        );
    }

    return {
        contentWidth: width,
        contentHeight,
        compact: false,
        focus,
        nodes: [focus, ...placed],
        sections: [],
    };
};
