import { memo, type CSSProperties, type ReactNode } from "react";

import {
    exploreSemanticZoomProgress,
    mobileCompactFocusMinimumDimensions,
    type ExplorePlacedNode,
} from "./exploreLayout";
import {
    exploreNodeStrength,
    exploreNodeVisualTier,
} from "./exploreModel";

import type { ExploreEntityRef, ExploreScene } from "./exploreTypes";

const semanticObjectColors: Record<ExplorePlacedNode["node"]["kind"], string> = {
    person: "#e95d91",
    group: "#d94872",
    artist: "#c94f78",
    song: "#f0b429",
    album: "#e98232",
    event: "#7868d8",
    stage: "#238f9b",
    venue: "#2b9e91",
    creator: "#3b82b4",
    entry: "#f0b429",
    signal: "#77746c",
};

const nodeAccentColor = (node: ExplorePlacedNode["node"]): string => {
    if (
        (node.kind === "person" || node.kind === "group") &&
        node.accent &&
        node.accent !== "transparent"
    ) {
        return node.accent;
    }
    return semanticObjectColors[node.kind];
};

const nodeLodForWidth = (width: number, focus: boolean): "full" | "compact" | "tiny" | "micro" => {
    if (focus || width > 150) return "full";
    if (width > 88) return "compact";
    if (width > 42) return "tiny";
    return "micro";
};

const maximumNodeDimensions = (
    node: ExplorePlacedNode["node"],
    focus: boolean,
    groupFocus: boolean,
): { width: number; height: number } => {
    if (focus) return { width: 620, height: 440 };
    if (groupFocus && node.kind === "person") {
        return node.cohort === "og"
            ? { width: 276, height: 150 }
            : { width: 242, height: 132 };
    }
    if (
        groupFocus &&
        (node.kind === "song" || node.kind === "event" || node.kind === "stage")
    ) {
        return { width: 196, height: 102 };
    }
    if (node.kind === "entry") return { width: 286, height: 66 };
    if (node.kind === "group") return { width: 276, height: 140 };
    if (node.kind === "person") return { width: 204, height: 112 };
    return { width: 242, height: 122 };
};

const semanticNodeDimensions = (
    placed: ExplorePlacedNode,
    displayScale: number,
    focus: boolean,
    compactFocus: boolean,
    groupFocus: boolean,
) => {
    const progress = exploreSemanticZoomProgress(displayScale);
    const lensStrength = placed.lensStrength ?? 0;
    const safeScale = Math.max(0.1, displayScale);
    const maximum = maximumNodeDimensions(placed.node, focus, groupFocus);
    if (focus) {
        const growth = safeScale <= 1 ? 0 : Math.max(progress, lensStrength);
        const naturalScreenWidth = safeScale <= 1
            ? placed.width * safeScale
            : placed.width + (Math.max(placed.width, maximum.width) - placed.width) * growth;
        const naturalScreenHeight = safeScale <= 1
            ? placed.height * safeScale
            : placed.height + (Math.max(placed.height, maximum.height) - placed.height) * growth;
        const compactMinimum = mobileCompactFocusMinimumDimensions();
        const screenWidth = compactFocus
            ? Math.max(compactMinimum.width, naturalScreenWidth)
            : naturalScreenWidth;
        const screenHeight = compactFocus
            ? Math.max(compactMinimum.height, naturalScreenHeight)
            : naturalScreenHeight;
        return {
            width: screenWidth / safeScale,
            height: screenHeight / safeScale,
            progress,
        };
    }
    const semanticGrowth = 1 + progress + lensStrength * 1.8;
    const screenWidth = Math.min(
        Math.max(placed.width, maximum.width),
        placed.width * safeScale * semanticGrowth,
    );
    const screenHeight = Math.min(
        Math.max(placed.height, maximum.height),
        placed.height * safeScale * semanticGrowth,
    );
    return {
        // Grow cards faster than the camera until they reach a readable maximum,
        // but calculate the cap in screen space. This restores semantic card
        // growth without the previous double-scaling that made neighbouring
        // objects swallow one another.
        width: screenWidth / safeScale,
        height: screenHeight / safeScale,
        progress,
    };
};

const nodeKindLabel = (node: ExplorePlacedNode["node"]): string => {
    if (node.kind === "person") {
        if (node.cohort === "current") return "人物 / 現役";
        if (node.cohort === "og") return "人物 / OG";
        if (node.cohort === "trainee") return "人物 / 研修生";
        return "人物";
    }
    if (node.kind === "group") return "グループ";
    if (node.kind === "artist") return "アーティスト";
    if (node.kind === "album") return "アルバム";
    if (node.kind === "song") return "楽曲";
    if (node.kind === "event") return "イベント";
    if (node.kind === "stage") return "公演";
    if (node.kind === "creator") return "作家";
    if (node.kind === "venue") return "会場";
    if (node.kind === "entry") return "曲順";
    return "関連情報";
};

type ExploreNodeViewProps = {
    placed: ExplorePlacedNode;
    focus: boolean;
    metrics?: ExploreScene["metrics"];
    compactFocus?: boolean;
    groupFocus?: boolean;
    displayScale?: number;
    canvasTransform?: { x: number; y: number; scale: number };
    worldTransformed?: boolean;
    dimmed: boolean;
    focusExtras?: ReactNode;
    onFocus: (ref: ExploreEntityRef) => void;
};

export const ExploreNodeView = memo(function ExploreNodeView({
    placed, focus, metrics, compactFocus = false, displayScale = 1, canvasTransform,
    worldTransformed = false, groupFocus = false, dimmed, focusExtras, onFocus,
}: ExploreNodeViewProps) {
    const { node } = placed;
    if (!focus && !node.ref) return null;
    const strength = exploreNodeStrength(node);
    const semanticDimensions = semanticNodeDimensions(
        placed,
        displayScale,
        focus,
        compactFocus,
        groupFocus,
    );
    const effectiveWidth = semanticDimensions.width * displayScale;
    const labelRevealed = semanticDimensions.progress >= 0.18;
    const fullyRevealed = semanticDimensions.progress >= 0.9;
    const displayLabel = node.label;
    const displayMeta = !focus && effectiveWidth < 220 ? node.meta.replaceAll("・", " / ") : node.meta;
    const setlistDetailRevealed = node.kind === "entry" && displayScale >= 1.15;
    const dot = Boolean(placed.dot && displayScale < 1.15);
    const geometricLod = nodeLodForWidth(effectiveWidth, focus);
    const lod = dot
        ? "dot"
        : fullyRevealed && !focus
          ? "full"
          : labelRevealed && (geometricLod === "micro" || geometricLod === "tiny")
            ? "compact"
            : geometricLod;
    const screenPositioned = Boolean(canvasTransform);
    const renderedWidth = screenPositioned
        ? semanticDimensions.width * displayScale
        : semanticDimensions.width;
    const renderedHeight = screenPositioned
        ? semanticDimensions.height * displayScale
        : semanticDimensions.height;
    const renderedX = canvasTransform
        ? canvasTransform.x + placed.x * canvasTransform.scale
        : placed.x;
    const renderedY = canvasTransform
        ? canvasTransform.y + placed.y * canvasTransform.scale
        : placed.y;
    const contentScale = screenPositioned
        ? 1
        : worldTransformed
          ? 1 / Math.max(0.1, displayScale)
          : 1 / Math.max(1, displayScale);
    const earthFocus = focus && node.key === "signal:hello-project";
    const focusDiameter = Math.max(renderedWidth, renderedHeight);
    const boxDepth = focus
        ? 6
        : placed.peripheral
          ? strength >= 0.78 ? 3 : 2
          : strength >= 0.78 ? 4 : 3;
    const style = {
        "--node-left": `${Math.round(renderedX - renderedWidth / 2)}px`,
        "--node-top": `${Math.round(renderedY - renderedHeight / 2)}px`,
        "--node-w": `${renderedWidth.toFixed(2)}px`,
        "--node-h": `${renderedHeight.toFixed(2)}px`,
        "--node-content-w": `${(renderedWidth / contentScale).toFixed(2)}px`,
        "--node-content-h": `${(renderedHeight / contentScale).toFixed(2)}px`,
        "--node-focus-left": `${Math.round(renderedX - focusDiameter / 2)}px`,
        "--node-focus-top": `${Math.round(renderedY - focusDiameter / 2)}px`,
        "--node-focus-size": `${focusDiameter.toFixed(2)}px`,
        "--node-focus-content-size": `${(focusDiameter / contentScale).toFixed(2)}px`,
        "--node-content-scale": String(contentScale),
        "--pullback-text-scale": String(Math.min(1, Math.max(0.55, displayScale / 0.78))),
        "--box-depth": `${(boxDepth * contentScale).toFixed(2)}px`,
        "--node-accent": nodeAccentColor(node),
    } as CSSProperties;
    const className = ["explore-node-wrap", focus ? "is-focus is-card" : "is-object", earthFocus ? "is-hello-project" : "", !focus && node.ref ? "is-focusable" : "", node.primary ? "is-primary" : "", placed.peripheral ? "is-peripheral" : "", dot ? "is-dot" : "", dimmed ? "is-dimmed" : ""].filter(Boolean).join(" ");
    return (
            <div className={className} data-kind={node.kind} data-relation={node.relation} data-cohort={node.cohort} data-member-color={(node.kind === "person" || node.kind === "group") && Boolean(node.accent) ? "true" : undefined} data-lod={lod} data-card-density={focus && compactFocus ? "compact" : "full"} data-semantic-zoom={semanticDimensions.progress > 0 ? "true" : "false"} data-pullback={displayScale < 1.15 ? "true" : "false"} data-deep-pullback={displayScale < 0.62 ? "true" : "false"} data-setlist-pullback={node.kind === "entry" && displayScale < 0.82 ? "true" : undefined} data-setlist-detail={setlistDetailRevealed ? "true" : undefined} data-screen-positioned={screenPositioned ? "true" : "false"} data-viewport-focus={(placed.lensStrength ?? 0) > 0 ? "true" : "false"} data-relevance={focus ? "focus" : strength >= 0.78 ? "strong" : strength < 0.45 ? "ambient" : "related"} data-size={exploreNodeVisualTier(node)} style={style} title={!focus ? node.label : undefined}>
            <div className="explore-node" aria-current={focus ? "true" : undefined} aria-label={focus ? `現在の中心: ${node.label}` : undefined}>
                {earthFocus ? <span className="explore-focus-earth" aria-hidden="true" /> : null}
                {node.kind === "entry" ? <span className="explore-node-order" aria-label={`${node.order ?? 0}曲目`}>{String(node.order ?? 0).padStart(2, "0")}</span> : null}
                <span className="explore-node-copy">
                    {focus && !earthFocus ? <small>{node.kicker}</small> : null}
                    {!focus ? <small className="explore-node-kind-label" aria-label={nodeKindLabel(node)} title={nodeKindLabel(node)}>{nodeKindLabel(node)}</small> : null}
                    <strong>{displayLabel}</strong><em>{displayMeta}</em>
                </span>
                {!focus && node.kind !== "entry" && node.statValue !== undefined && node.statLabel ? <span className="explore-node-degree" aria-label={`${node.statValue.toLocaleString("ja-JP")}${node.statLabel}`}><strong>{node.statValue.toLocaleString("ja-JP")}</strong><small>{node.statLabel}</small></span> : null}
                {focus && metrics?.length ? <span className="explore-card-metrics" aria-label="現在の対象の概要">{metrics.map((metric) => <span key={metric.label}><small>{metric.label}</small><strong>{metric.value}</strong>{metric.description ? <em>{metric.description}</em> : null}</span>)}</span> : null}
                {focusExtras}
                {!focus && node.ref ? <span className="explore-node-arrow" aria-hidden="true">開く</span> : null}
            </div>
            {node.ref && !focus ? <button type="button" className="explore-node-hit" onClick={() => onFocus(node.ref!)} aria-label={`${node.label}を中心に見る`} /> : null}
        </div>
    );
});
