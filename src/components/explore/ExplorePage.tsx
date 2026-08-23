import {
    useCallback,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
    type PointerEvent as ReactPointerEvent,
    type WheelEvent as ReactWheelEvent,
} from "react";

import { ExploreNodeView } from "./ExploreCanvasNodes";
import {
    cardFeatureDomains,
    filterExploreSceneForFeature,
    type ExploreFeature,
    type ExploreFeatureDomain,
    type ExploreFeatureFacetKey,
    type ExploreFeatureFilters,
    type ExploreFeatureViewKey,
} from "./exploreCardActions";
import {
    loadExploreOverviewScene,
    loadExploreScene,
} from "./exploreData";
import { detectExploreSmartphone } from "./exploreDevice";
import {
    eventTagOptionsForScene,
    exploreRelationUsesEventTags,
    filterExploreSceneByEventTags,
} from "./exploreEventTagFilter";
import {
    applyExploreViewportLens,
    buildExploreLayout,
    buildMobileExploreLayout,
    cullExplorePlacedNodesForViewport,
    mobileCompactFocusMinimumDimensions,
} from "./exploreLayout";
import {
    exploreRefKey,
    exploreSceneRequestKey,
    readExploreRefFromSearch,
    serializeExploreRef,
} from "./exploreModel";
import {
    DetailCardActions,
    DetailCardFacts,
    DetailCardFeatureDomains,
    ExploreActiveFeaturePanel,
    LandscapeExploreSideMenu,
    MobileFeatureToolbar,
    MobileExploreView,
} from "./ExplorePanels";
import { ExplorePerformanceMediaObjects } from "./ExplorePerformanceMediaObjects";
import { ExploreSongMediaDialog } from "./ExploreSongMediaDialog";
import { MobileSongMediaObjects } from "./MobileSongMediaObjects";
import { useExploreViewport } from "./useExploreViewport";
import { PlanetSpaceIcon } from "../ui";

import type { FocusCardControls } from "./exploreControls";
import type {
    ExploreEntityRef,
    ExploreNode,
    ExploreRelation,
    ExploreScene,
} from "./exploreTypes";
import type { DbState } from "../../hooks/useSetlistSearchDb";
import type { SetlistSearchDb } from "../../lib/setlistSearchDb/types";

import "./explore.css";

export { ExploreNodeView } from "./ExploreCanvasNodes";

type ExplorePageProps = {
    db: SetlistSearchDb | null;
    dbState: DbState;
    onExit: () => void;
    onOpenDetail: (ref: ExploreEntityRef) => void;
    onRestartDb: () => void | Promise<void>;
    onRecoverDb: () => void | Promise<void>;
};

type ExploreCanvasTransform = {
    x: number;
    y: number;
    scale: number;
};

type ExploreCanvasPoint = {
    x: number;
    y: number;
};

type ExploreCanvasGesture = {
    kind: "pan" | "pinch";
    transform: ExploreCanvasTransform;
    point: ExploreCanvasPoint;
    distance: number;
};

type ExploreTheme = "paper" | "cosmos";

const EXPLORE_THEME_STORAGE_KEY = "tomoko-explore-theme-v1";
const EXPLORE_SCENE_CACHE_LIMIT = 6;
const EXPLORE_SCENE_NODE_CACHE_LIMIT = 8_000;
const EXPLORE_SCENE_LOAD_TIMEOUT_MS = 30_000;
const exploreSceneCaches = new WeakMap<SetlistSearchDb, Map<string, ExploreScene>>();

const sceneCacheForDb = (db: SetlistSearchDb): Map<string, ExploreScene> => {
    const cached = exploreSceneCaches.get(db);
    if (cached) return cached;
    const created = new Map<string, ExploreScene>();
    exploreSceneCaches.set(db, created);
    return created;
};

const readExploreTheme = (): ExploreTheme => {
    if (typeof window === "undefined") return "paper";
    try {
        return window.localStorage.getItem(EXPLORE_THEME_STORAGE_KEY) === "cosmos"
            ? "cosmos"
            : "paper";
    } catch {
        return "paper";
    }
};

const clampNumber = (value: number, minimum: number, maximum: number): number =>
    Math.min(maximum, Math.max(minimum, value));

class ExploreSceneLoadTimeoutError extends Error {
    constructor() {
        super("読み込みに時間がかかりすぎています。データを再初期化してください。");
        this.name = "ExploreSceneLoadTimeoutError";
    }
}

const withExploreLoadTimeout = async <Value,>(promise: Promise<Value>): Promise<Value> => {
    let timer: number | null = null;
    const timeout = new Promise<never>((_resolve, reject) => {
        timer = window.setTimeout(() => {
            reject(new ExploreSceneLoadTimeoutError());
        }, EXPLORE_SCENE_LOAD_TIMEOUT_MS);
    });
    try {
        return await Promise.race([promise, timeout]);
    } finally {
        if (timer !== null) window.clearTimeout(timer);
    }
};
const MOBILE_INITIAL_SCALE = 0.35;
const DESKTOP_INITIAL_SCALE = 0.62;
const MOBILE_CANVAS_WIDTH = 1720;
const MOBILE_CANVAS_HEIGHT = 980;
const MOBILE_SPATIAL_NODE_LIMIT = 220;
const MOBILE_SPATIAL_CARD_LIMIT = 44;
const DESKTOP_SPATIAL_DENSITY_RATIO = 0.68;
const DESKTOP_SPATIAL_NODE_LIMIT_MIN = 280;
const DESKTOP_SPATIAL_NODE_LIMIT_MAX = 450;

const canvasPointBetween = (
    left: ExploreCanvasPoint,
    right: ExploreCanvasPoint,
): ExploreCanvasPoint => ({
    x: (left.x + right.x) / 2,
    y: (left.y + right.y) / 2,
});

const canvasPointDistance = (
    left: ExploreCanvasPoint,
    right: ExploreCanvasPoint,
): number => Math.hypot(right.x - left.x, right.y - left.y);

const canvasGestureFromPointers = (
    pointers: Map<number, ExploreCanvasPoint>,
    transform: ExploreCanvasTransform,
): ExploreCanvasGesture | null => {
    const points = [...pointers.values()];
    if (points.length === 0) return null;
    if (points.length === 1) {
        return {
            kind: "pan",
            transform,
            point: points[0],
            distance: 0,
        };
    }
    return {
        kind: "pinch",
        transform,
        point: canvasPointBetween(points[0], points[1]),
        distance: Math.max(1, canvasPointDistance(points[0], points[1])),
    };
};

const relationTitles: Record<ExploreRelation, string> = {
    focus: "現在の中心",
    subjects: "人物・グループ",
    alumni: "人物・グループ",
    artists: "アーティスト名義",
    albums: "収録作品",
    songs: "楽曲",
    events: "イベント",
    performances: "公演",
    creators: "作家",
    venues: "会場",
    setlist: "セットリスト",
    history: "直前に見たもの",
};

const withHistoryNodes = (scene: ExploreScene, trail: ExploreNode[]): ExploreScene => {
    const seen = new Set(scene.nodes.map((node) => node.key));
    const history = trail
        .slice(-3)
        .reverse()
        .filter((node) => !seen.has(node.key))
        .map<ExploreNode>((node) => ({
            ...node,
            kicker: "直前に見ていたもの",
            meta: "さっき見ていた視点",
            relation: "history",
            weight: 0.78,
            strength: 0.22,
            magnitude: 0.2,
        }));
    return { ...scene, nodes: [...scene.nodes, ...history] };
};

const buildExploreUrl = (ref: ExploreEntityRef): string =>
    `/explore?focus=${encodeURIComponent(serializeExploreRef(ref))}`;

export function ExplorePage({ db, dbState, onExit, onOpenDetail, onRestartDb, onRecoverDb }: ExplorePageProps) {
    const viewportRef = useRef<HTMLDivElement>(null);
    const scrollRef = useRef<HTMLDivElement>(null);
    const canvasWorldRef = useRef<HTMLDivElement>(null);
    const screenNodeLayerRef = useRef<HTMLDivElement>(null);
    const loadSequenceRef = useRef(0);
    const automaticDbRecoveryCountRef = useRef(0);
    const settlingTimerRef = useRef<number | null>(null);
    const sceneCacheRef = useRef(new Map<string, ExploreScene>());
    const initialRef = useMemo(
        () =>
            typeof window === "undefined"
                ? null
                : readExploreRefFromSearch(window.location.search),
        [],
    );
    const [focusRef, setFocusRef] = useState<ExploreEntityRef | null>(initialRef);
    const [scene, setScene] = useState<ExploreScene | null>(null);
    const [loadedSceneRequestKey, setLoadedSceneRequestKey] = useState<string | null>(null);
    const [trail, setTrail] = useState<ExploreNode[]>([]);
    const [activeDomainKey, setActiveDomainKey] = useState("all");
    const [activeFeatureKey, setActiveFeatureKey] = useState("network");
    const [activeFeatureView, setActiveFeatureView] =
        useState<ExploreFeatureViewKey>("network");
    const [activeFeatureFilters, setActiveFeatureFilters] =
        useState<ExploreFeatureFilters>({});
    const [selectedEventTags, setSelectedEventTags] = useState<string[]>([]);
    const [setlistFocusKey, setSetlistFocusKey] = useState<string | null>(null);
    const [landscapeMenuOpen, setLandscapeMenuOpen] = useState(false);
    const [theme, setTheme] = useState<ExploreTheme>(readExploreTheme);
    const [mediaSong, setMediaSong] = useState<{
        id: number;
        name: string;
        mode: "listen" | "watch";
    } | null>(null);
    const [floatingMediaAvailability, setFloatingMediaAvailability] = useState({
        key: "",
        available: false,
    });
    const [loading, setLoading] = useState(true);
    const [settling, setSettling] = useState(false);
    const [error, setError] = useState("");
    const viewport = useExploreViewport(viewportRef);
    const smartphone = useMemo(() => detectExploreSmartphone(), []);
    const portrait =
        typeof window !== "undefined" && typeof window.matchMedia === "function"
            ? window.matchMedia("(orientation: portrait)").matches
            : viewport.height >= viewport.width;
    const mobile = smartphone && portrait;
    const landscapeMobile = smartphone && !portrait;
    const spatialCanvas = !mobile;
    const desktopSpatialCanvas = spatialCanvas && !smartphone;
    const spatialInitialScale = landscapeMobile
        ? MOBILE_INITIAL_SCALE
        : DESKTOP_INITIAL_SCALE;
    const layoutViewportWidth = landscapeMobile
        ? MOBILE_CANVAS_WIDTH
        : Math.max(
              MOBILE_CANVAS_WIDTH,
              Math.round(viewport.width / DESKTOP_INITIAL_SCALE),
          );
    const layoutViewportHeight = landscapeMobile
        ? MOBILE_CANVAS_HEIGHT
        : Math.max(
              MOBILE_CANVAS_HEIGHT,
              Math.round(Math.max(520, viewport.height - 54) / DESKTOP_INITIAL_SCALE),
          );
    const spatialCanvasArea = layoutViewportWidth * layoutViewportHeight;
    const mobileCanvasArea = MOBILE_CANVAS_WIDTH * MOBILE_CANVAS_HEIGHT;
    const spatialNodeLimit = landscapeMobile
        ? MOBILE_SPATIAL_NODE_LIMIT
        : clampNumber(
              Math.round(
                  MOBILE_SPATIAL_NODE_LIMIT *
                      DESKTOP_SPATIAL_DENSITY_RATIO *
                      spatialCanvasArea /
                      mobileCanvasArea,
              ),
              DESKTOP_SPATIAL_NODE_LIMIT_MIN,
              DESKTOP_SPATIAL_NODE_LIMIT_MAX,
          );
    const spatialCardLimit = landscapeMobile
        ? MOBILE_SPATIAL_CARD_LIMIT
        : clampNumber(Math.round(spatialNodeLimit * 0.18), 50, 80);
    const [canvasTransform, setCanvasTransform] = useState<ExploreCanvasTransform>({
        x: 0,
        y: 0,
        scale: 1,
    });
    const canvasTransformRef = useRef(canvasTransform);
    const pendingCanvasTransformRef = useRef<ExploreCanvasTransform | null>(null);
    const canvasTransformFrameRef = useRef<number | null>(null);
    const renderedCanvasTransformRef = useRef(canvasTransform);
    const canvasPointersRef = useRef(new Map<number, ExploreCanvasPoint>());
    const canvasPointerCaptureTargetsRef = useRef(new Map<number, Element>());
    const canvasGestureRef = useRef<ExploreCanvasGesture | null>(null);
    const canvasGestureIdleTimerRef = useRef<number | null>(null);
    const suppressCanvasClickRef = useRef(false);

    const resetCanvasInteraction = useCallback(() => {
        const captures = [...canvasPointerCaptureTargetsRef.current.entries()];
        canvasPointerCaptureTargetsRef.current.clear();
        canvasPointersRef.current.clear();
        canvasGestureRef.current = null;
        suppressCanvasClickRef.current = false;

        for (const [pointerId, target] of captures) {
            try {
                if (target.hasPointerCapture(pointerId)) {
                    target.releasePointerCapture(pointerId);
                }
            } catch {
                // A detached mobile-browser target may have released itself already.
            }
        }

        if (canvasTransformFrameRef.current !== null) {
            window.cancelAnimationFrame(canvasTransformFrameRef.current);
            canvasTransformFrameRef.current = null;
        }
        pendingCanvasTransformRef.current = null;
        if (canvasGestureIdleTimerRef.current !== null) {
            window.clearTimeout(canvasGestureIdleTimerRef.current);
            canvasGestureIdleTimerRef.current = null;
        }
        if (screenNodeLayerRef.current) {
            screenNodeLayerRef.current.style.transform = "";
            screenNodeLayerRef.current.style.transformOrigin = "";
        }
        if (scrollRef.current) {
            delete scrollRef.current.dataset.canvasGesture;
        }
    }, []);

    const toggleTheme = useCallback(() => {
        setTheme((current) => {
            const next = current === "cosmos" ? "paper" : "cosmos";
            try {
                window.localStorage.setItem(EXPLORE_THEME_STORAGE_KEY, next);
            } catch {
                // The theme still works for this session when storage is unavailable.
            }
            return next;
        });
    }, []);

    const handleFloatingMediaAvailability = useCallback(
        (key: string, available: boolean) => {
            setFloatingMediaAvailability({ key, available });
        },
        [],
    );

    useEffect(() => {
        document.body.dataset.exploreTheme = theme;
        return () => {
            if (document.body.dataset.exploreTheme === theme) {
                delete document.body.dataset.exploreTheme;
            }
        };
    }, [theme]);

    useEffect(() => {
        const sequence = loadSequenceRef.current + 1;
        loadSequenceRef.current = sequence;
        if (!db) return;
        sceneCacheRef.current = sceneCacheForDb(db);
        const load = async () => {
            resetCanvasInteraction();
            const preserveSetlist = Boolean(
                focusRef && setlistFocusKey === exploreRefKey(focusRef),
            );
            setLoading(true);
            setError("");
            setActiveDomainKey(preserveSetlist ? "performance" : "all");
            setActiveFeatureKey(preserveSetlist ? "setlist" : "network");
            setActiveFeatureView(preserveSetlist ? "setlist" : "network");
            setActiveFeatureFilters({});
            setSelectedEventTags([]);
            setLandscapeMenuOpen(false);
            setMediaSong(null);
            try {
                const cacheKey = exploreSceneRequestKey(focusRef);
                let nextScene = sceneCacheRef.current.get(cacheKey);
                if (!nextScene) {
                    // Downloading an on-demand tier can legitimately take longer on mobile.
                    // Only time out the scene query itself so a slow download is never
                    // mistaken for a broken DB and restarted from zero.
                    await (focusRef ? db.whenDetailReady : db.whenExploreReady);
                    if (loadSequenceRef.current !== sequence) return;
                    nextScene = await withExploreLoadTimeout(
                        focusRef
                            ? loadExploreScene(db, focusRef)
                            : loadExploreOverviewScene(db),
                    );
                    sceneCacheRef.current.set(cacheKey, nextScene);
                    let cachedNodeCount = [...sceneCacheRef.current.values()].reduce(
                        (total, cachedScene) => total + cachedScene.nodes.length,
                        0,
                    );
                    while (
                        sceneCacheRef.current.size > 2 &&
                        (sceneCacheRef.current.size > EXPLORE_SCENE_CACHE_LIMIT ||
                            cachedNodeCount > EXPLORE_SCENE_NODE_CACHE_LIMIT)
                    ) {
                        const oldestKey = sceneCacheRef.current.keys().next().value;
                        if (!oldestKey) break;
                        const oldestScene = sceneCacheRef.current.get(oldestKey);
                        sceneCacheRef.current.delete(oldestKey);
                        cachedNodeCount -= oldestScene?.nodes.length ?? 0;
                    }
                } else {
                    sceneCacheRef.current.delete(cacheKey);
                    sceneCacheRef.current.set(cacheKey, nextScene);
                }
                if (loadSequenceRef.current !== sequence) return;
                setScene(nextScene);
                setLoadedSceneRequestKey(cacheKey);
                automaticDbRecoveryCountRef.current = 0;
                setLoading(false);
                setSettling(true);
                if (settlingTimerRef.current !== null) {
                    window.clearTimeout(settlingTimerRef.current);
                }
                settlingTimerRef.current = window.setTimeout(() => {
                    setSettling(false);
                    settlingTimerRef.current = null;
                }, 980);
                scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
            } catch (reason) {
                if (loadSequenceRef.current !== sequence) return;
                if (
                    reason instanceof ExploreSceneLoadTimeoutError &&
                    automaticDbRecoveryCountRef.current < 1
                ) {
                    automaticDbRecoveryCountRef.current += 1;
                    setError("");
                    setLoading(true);
                    try {
                        await onRestartDb();
                    } catch (restartReason) {
                        setLoading(false);
                        setError(
                            restartReason instanceof Error
                                ? restartReason.message
                                : String(restartReason),
                        );
                    }
                    return;
                }
                setLoading(false);
                setError(reason instanceof Error ? reason.message : String(reason));
            }
        };
        void load();
        return () => {
            if (loadSequenceRef.current === sequence) {
                loadSequenceRef.current += 1;
            }
        };
    }, [db, focusRef, onRestartDb, resetCanvasInteraction, setlistFocusKey]);

    useEffect(() => {
        if (!db || focusRef || loading || scene?.mode !== "overview") return;
        // The overview stays compact, then warms the ordinary search tables only
        // after it is visible so returning to search does not begin another load.
        void db.ensureSearchReady?.()
            .catch(() => {
                // A later search-route load still retries the same tier normally.
            });
    }, [db, focusRef, loading, scene?.mode]);

    useEffect(
        () => () => {
            if (settlingTimerRef.current !== null) {
                window.clearTimeout(settlingTimerRef.current);
            }
        },
        [],
    );

    useEffect(() => {
        const handlePopState = () => {
            const next = readExploreRefFromSearch(window.location.search);
            resetCanvasInteraction();
            setLoading(true);
            setTrail((current) => current.slice(0, -1));
            setFocusRef(next);
        };
        window.addEventListener("popstate", handlePopState);
        return () => window.removeEventListener("popstate", handlePopState);
    }, [resetCanvasInteraction]);

    const moveFocus = useCallback(
        (next: ExploreEntityRef, options?: { preserveSetlist?: boolean }) => {
            if (!scene || (focusRef && exploreRefKey(next) === exploreRefKey(focusRef))) return;
            setSetlistFocusKey(options?.preserveSetlist ? exploreRefKey(next) : null);
            setLoading(true);
            setTrail((current) => [...current, scene.focus].slice(-8));
            window.history.pushState(
                { exploreFocus: serializeExploreRef(next) },
                "",
                buildExploreUrl(next),
            );
            setFocusRef(next);
        },
        [focusRef, scene],
    );

    const handleBack = useCallback(() => {
        if (trail.length > 0) {
            window.history.back();
            return;
        }
        onExit();
    }, [onExit, trail.length]);

    const returnToPreviousViewpoint = useCallback(() => {
        if (trail.length === 0) return;
        window.history.back();
    }, [trail.length]);

    useEffect(() => {
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape") handleBack();
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [handleBack]);

    const requestedSceneKey = exploreSceneRequestKey(focusRef);
    const visibleScene = useMemo(
        () =>
            scene && loadedSceneRequestKey === requestedSceneKey
                ? withHistoryNodes(scene, trail)
                : null,
        [loadedSceneRequestKey, requestedSceneKey, scene, trail],
    );
    const featureDomains = useMemo(
        () => (visibleScene ? cardFeatureDomains(visibleScene) : []),
        [visibleScene],
    );
    const activeDomain =
        featureDomains.find((domain) => domain.key === activeDomainKey) ??
        featureDomains[0] ??
        null;
    const activeFeature =
        activeDomain?.features.find((feature) => feature.key === activeFeatureKey) ??
        activeDomain?.features[0] ??
        null;
    const activeRelation = activeFeature?.relation ?? null;
    const eventTagOptions = useMemo(
        () => (visibleScene ? eventTagOptionsForScene(visibleScene) : []),
        [visibleScene],
    );
    const panelScene = useMemo(() => {
        if (!visibleScene) return null;
        return selectedEventTags.length > 0
            ? filterExploreSceneByEventTags(visibleScene, selectedEventTags)
            : visibleScene;
    }, [selectedEventTags, visibleScene]);
    const layoutScene = useMemo(() => {
        if (!panelScene) return null;
        if (spatialCanvas) return panelScene;
        const actionFiltered = activeFeature?.relation
            ? filterExploreSceneForFeature(
                  panelScene,
                  activeFeature,
                  activeFeatureFilters,
              )
            : panelScene;
        return actionFiltered;
    }, [
        activeFeature,
        activeFeatureFilters,
        spatialCanvas,
        panelScene,
    ]);
    const canvasLayoutSceneSource = spatialCanvas ? visibleScene : layoutScene;
    const canvasLayoutScene = useMemo(() => {
        if (!canvasLayoutSceneSource) return null;
        const nodes = canvasLayoutSceneSource.nodes.filter(
            (node) => node.key === canvasLayoutSceneSource.focus.key || Boolean(node.ref),
        );
        return nodes.length === canvasLayoutSceneSource.nodes.length
            ? canvasLayoutSceneSource
            : { ...canvasLayoutSceneSource, nodes };
    }, [canvasLayoutSceneSource]);
    const canvasActiveRelation = spatialCanvas ? null : activeRelation;
    const layout = useMemo(
        () => {
            if (!canvasLayoutScene || mobile) return null;
            if (spatialCanvas) {
                return buildMobileExploreLayout(
                    canvasLayoutScene,
                    layoutViewportWidth,
                    layoutViewportHeight,
                    {
                        nodeLimit: spatialNodeLimit,
                        cardLimit: spatialCardLimit,
                        earthFocus: theme === "cosmos",
                    },
                );
            }
            return buildExploreLayout(
                canvasLayoutScene,
                layoutViewportWidth,
                layoutViewportHeight,
                canvasActiveRelation,
                canvasLayoutScene.focus.key === "signal:hello-project" ? 1.16 : 1,
            );
        },
        [
            canvasActiveRelation,
            canvasLayoutScene,
            layoutViewportHeight,
            layoutViewportWidth,
            mobile,
            spatialCanvas,
            spatialCardLimit,
            spatialNodeLimit,
            theme,
        ],
    );

    const canvasScaleBounds = useMemo(() => {
        if (!layout) return { fit: 1, minimum: 0.25, maximum: 2.4 };
        const availableWidth = Math.max(1, viewport.width - 20);
        const availableHeight = Math.max(1, viewport.height - 74);
        const fitContentWidth = spatialCanvas
            ? layoutViewportWidth
            : layout.contentWidth;
        const fitContentHeight = spatialCanvas
            ? layoutViewportHeight
            : layout.contentHeight;
        const fit = Math.min(
            1,
            availableWidth / fitContentWidth,
            availableHeight / fitContentHeight,
        );
        return {
            fit,
            minimum: Math.max(0.12, fit * 0.82),
            maximum: spatialCanvas ? 6.5 : Math.max(2.4, fit * 5),
        };
    }, [
        layout,
        layoutViewportHeight,
        layoutViewportWidth,
        spatialCanvas,
        viewport.height,
        viewport.width,
    ]);

    const constrainCanvasTransform = useCallback(
        (next: ExploreCanvasTransform): ExploreCanvasTransform => {
            if (!layout) return next;
            const scale = clampNumber(
                next.scale,
                canvasScaleBounds.minimum,
                canvasScaleBounds.maximum,
            );
            const scaledWidth = layout.contentWidth * scale;
            const scaledHeight = layout.contentHeight * scale;
            const horizontalMargin = 64;
            const topMargin = 64;
            const bottomMargin = 56;
            const horizontalEdge = viewport.width - scaledWidth - horizontalMargin;
            const verticalEdge = viewport.height - scaledHeight - bottomMargin;
            return {
                scale,
                x: clampNumber(
                    next.x,
                    Math.min(horizontalEdge, horizontalMargin),
                    Math.max(horizontalEdge, horizontalMargin),
                ),
                y: clampNumber(
                    next.y,
                    Math.min(verticalEdge, topMargin + 56),
                    Math.max(verticalEdge, topMargin + 56),
                ),
            };
        },
        [canvasScaleBounds.maximum, canvasScaleBounds.minimum, layout, viewport.height, viewport.width],
    );

    const paintCanvasTransform = useCallback((next: ExploreCanvasTransform) => {
        if (!canvasWorldRef.current) return;
        canvasWorldRef.current.style.transform =
            `translate3d(${next.x}px, ${next.y}px, 0) scale(${next.scale})`;
    }, []);

    const scheduleCanvasTransformRender = useCallback(() => {
        if (canvasTransformFrameRef.current !== null) return;
        canvasTransformFrameRef.current = window.requestAnimationFrame(() => {
            canvasTransformFrameRef.current = null;
            const pending = pendingCanvasTransformRef.current;
            pendingCanvasTransformRef.current = null;
            if (pending) setCanvasTransform(pending);
        });
    }, []);

    const commitCanvasTransform = useCallback((next: ExploreCanvasTransform) => {
        canvasTransformRef.current = next;
        pendingCanvasTransformRef.current = next;
        paintCanvasTransform(next);
        scheduleCanvasTransformRender();
    }, [paintCanvasTransform, scheduleCanvasTransformRender]);

    const previewCanvasTransform = useCallback((next: ExploreCanvasTransform) => {
        canvasTransformRef.current = next;
        pendingCanvasTransformRef.current = next;
        paintCanvasTransform(next);
        const rendered = renderedCanvasTransformRef.current;
        if (screenNodeLayerRef.current) {
            const scaleRatio = next.scale / Math.max(0.001, rendered.scale);
            screenNodeLayerRef.current.style.transform =
                `translate3d(${next.x - rendered.x * scaleRatio}px, ${next.y - rendered.y * scaleRatio}px, 0) scale(${scaleRatio})`;
            screenNodeLayerRef.current.style.transformOrigin = "0 0";
        }
    }, [paintCanvasTransform]);

    const flushCanvasTransform = useCallback(() => {
        if (pendingCanvasTransformRef.current) scheduleCanvasTransformRender();
    }, [scheduleCanvasTransformRender]);

    const cancelCanvasGestureIdle = useCallback(() => {
        if (canvasGestureIdleTimerRef.current === null) return;
        window.clearTimeout(canvasGestureIdleTimerRef.current);
        canvasGestureIdleTimerRef.current = null;
    }, []);

    const finishCanvasGestureAfterRender = useCallback(() => {
        cancelCanvasGestureIdle();
        canvasGestureIdleTimerRef.current = window.setTimeout(() => {
            canvasGestureIdleTimerRef.current = null;
            if (canvasPointersRef.current.size > 0) return;
            if (scrollRef.current) delete scrollRef.current.dataset.canvasGesture;
            // A pinch marks the synthetic click emitted by that gesture as unsafe.
            // Clear the guard once it has had time to arrive; otherwise every later
            // tap on a media card is blocked by the scroll container's click capture.
            suppressCanvasClickRef.current = false;
        }, 140);
    }, [cancelCanvasGestureIdle]);

    useLayoutEffect(() => {
        renderedCanvasTransformRef.current = canvasTransform;
        if (screenNodeLayerRef.current) {
            screenNodeLayerRef.current.style.transform = "";
            screenNodeLayerRef.current.style.transformOrigin = "";
        }
    }, [canvasTransform]);

    useEffect(() => () => resetCanvasInteraction(), [resetCanvasInteraction]);

    const fitCanvas = useCallback(() => {
        if (!layout) return;
        const scale = spatialCanvas
            ? Math.max(spatialInitialScale, canvasScaleBounds.fit)
            : canvasScaleBounds.fit;
        const availableTop = 64;
        const availableHeight = viewport.height - availableTop;
        const fitContentWidth = spatialCanvas
            ? layoutViewportWidth
            : layout.contentWidth;
        const fitContentHeight = spatialCanvas
            ? layoutViewportHeight
            : layout.contentHeight;
        const centeredY = availableTop + (availableHeight - fitContentHeight * scale) / 2;
        const focusTop = centeredY + scale * (layout.focus.y - layout.focus.height / 2);
        commitCanvasTransform({
            scale,
            x: (viewport.width - fitContentWidth * scale) / 2,
            y: centeredY + (spatialCanvas ? Math.max(0, availableTop - focusTop) : 0),
        });
    }, [
        canvasScaleBounds.fit,
        commitCanvasTransform,
        layout,
        layoutViewportHeight,
        layoutViewportWidth,
        spatialCanvas,
        spatialInitialScale,
        viewport.height,
        viewport.width,
    ]);

    useEffect(() => {
        resetCanvasInteraction();
        if (!spatialCanvas || !layout) return;
        const frame = window.requestAnimationFrame(fitCanvas);
        return () => window.cancelAnimationFrame(frame);
    }, [fitCanvas, layout, resetCanvasInteraction, spatialCanvas]);

    const handleCanvasPointerDown = useCallback(
        (event: ReactPointerEvent<HTMLDivElement>) => {
            if (!spatialCanvas) return;
            cancelCanvasGestureIdle();
            event.currentTarget.dataset.canvasGesture = "true";
            if (canvasPointersRef.current.size === 0) {
                suppressCanvasClickRef.current = false;
            }
            canvasPointersRef.current.set(event.pointerId, {
                x: event.clientX,
                y: event.clientY,
            });
            if (canvasPointersRef.current.size >= 2) {
                // A two-finger gesture can synthesize more than one click on mobile,
                // even when neither finger moved far enough to enter the move branch.
                suppressCanvasClickRef.current = true;
                // Cards can be culled or replaced while semantic zoom is rendering.
                // Once a pinch begins, move every active pointer onto the stable canvas.
                // A single tap must stay uncaptured so Chrome can dispatch its click to
                // the card that was actually pressed.
                canvasPointersRef.current.forEach((_point, pointerId) => {
                    if (canvasPointerCaptureTargetsRef.current.has(pointerId)) return;
                    try {
                        event.currentTarget.setPointerCapture(pointerId);
                        canvasPointerCaptureTargetsRef.current.set(
                            pointerId,
                            event.currentTarget,
                        );
                    } catch {
                        // Continue with bubbling events if the browser declines capture.
                    }
                });
            }
            canvasGestureRef.current = canvasGestureFromPointers(
                canvasPointersRef.current,
                canvasTransformRef.current,
            );
        },
        [cancelCanvasGestureIdle, spatialCanvas],
    );

    const handleCanvasPointerMove = useCallback(
        (event: ReactPointerEvent<HTMLDivElement>) => {
            if (!spatialCanvas || !canvasPointersRef.current.has(event.pointerId)) return;
            canvasPointersRef.current.set(event.pointerId, {
                x: event.clientX,
                y: event.clientY,
            });
            const gesture = canvasGestureRef.current;
            const points = [...canvasPointersRef.current.values()];
            if (!gesture || points.length === 0) return;

            if (gesture.kind === "pan" && points.length === 1) {
                const dx = points[0].x - gesture.point.x;
                const dy = points[0].y - gesture.point.y;
                if (Math.hypot(dx, dy) > 10) {
                    suppressCanvasClickRef.current = true;
                    if (event.cancelable) event.preventDefault();
                    if (!canvasPointerCaptureTargetsRef.current.has(event.pointerId)) {
                        try {
                            event.currentTarget.setPointerCapture(event.pointerId);
                            canvasPointerCaptureTargetsRef.current.set(
                                event.pointerId,
                                event.currentTarget,
                            );
                        } catch {
                            // Mobile browsers can reject late capture while still delivering moves.
                        }
                    }
                }
                const next = constrainCanvasTransform({
                    ...gesture.transform,
                    x: gesture.transform.x + dx,
                    y: gesture.transform.y + dy,
                });
                previewCanvasTransform(next);
                return;
            }

            if (points.length >= 2) {
                suppressCanvasClickRef.current = true;
                if (event.cancelable) event.preventDefault();
                if (!canvasPointerCaptureTargetsRef.current.has(event.pointerId)) {
                    try {
                        event.currentTarget.setPointerCapture(event.pointerId);
                        canvasPointerCaptureTargetsRef.current.set(
                            event.pointerId,
                            event.currentTarget,
                        );
                    } catch {
                        // Keep the gesture alive even if the browser declines pointer capture.
                    }
                }
                const midpoint = canvasPointBetween(points[0], points[1]);
                const distance = Math.max(1, canvasPointDistance(points[0], points[1]));
                const scale = clampNumber(
                    gesture.transform.scale * (distance / gesture.distance),
                    canvasScaleBounds.minimum,
                    canvasScaleBounds.maximum,
                );
                const worldX = (gesture.point.x - gesture.transform.x) / gesture.transform.scale;
                const worldY = (gesture.point.y - gesture.transform.y) / gesture.transform.scale;
                const next = constrainCanvasTransform({
                    scale,
                    x: midpoint.x - worldX * scale,
                    y: midpoint.y - worldY * scale,
                });
                // Keep card coordinates and semantic sizes on one render path.
                // This is already coalesced to one React update per animation frame;
                // applying the screen-layer preview as well would double-transform it.
                commitCanvasTransform(next);
            }
        },
        [
            canvasScaleBounds.maximum,
            canvasScaleBounds.minimum,
            commitCanvasTransform,
            constrainCanvasTransform,
            previewCanvasTransform,
            spatialCanvas,
        ],
    );

    const finishCanvasPointer = useCallback(
        (event: ReactPointerEvent<HTMLDivElement>) => {
            const captureTarget = canvasPointerCaptureTargetsRef.current.get(event.pointerId);
            if (event.type === "lostpointercapture") {
                // Reused pointer ids can receive a delayed loss event from the previous
                // gesture on mobile browsers. Never let it cancel the new gesture.
                if (
                    !captureTarget ||
                    event.target !== captureTarget ||
                    captureTarget.hasPointerCapture(event.pointerId)
                ) return;
            } else if (
                !canvasPointersRef.current.has(event.pointerId) &&
                !captureTarget
            ) {
                return;
            }
            canvasPointersRef.current.delete(event.pointerId);
            canvasPointerCaptureTargetsRef.current.delete(event.pointerId);
            canvasGestureRef.current = canvasGestureFromPointers(
                canvasPointersRef.current,
                canvasTransformRef.current,
            );
            if (
                event.type !== "lostpointercapture" &&
                captureTarget?.hasPointerCapture(event.pointerId)
            ) {
                try {
                    captureTarget.releasePointerCapture(event.pointerId);
                } catch {
                    // The browser may release automatically before pointerup bubbles here.
                }
            }
            if (canvasPointersRef.current.size === 0) {
                flushCanvasTransform();
                finishCanvasGestureAfterRender();
            }
        },
        [finishCanvasGestureAfterRender, flushCanvasTransform],
    );

    const handleCanvasWheel = useCallback(
        (event: ReactWheelEvent<HTMLDivElement>) => {
            if (!spatialCanvas || !layout) return;
            event.preventDefault();
            event.currentTarget.dataset.canvasGesture = "true";
            finishCanvasGestureAfterRender();
            const transform = canvasTransformRef.current;
            const scale = clampNumber(
                transform.scale * Math.exp(-event.deltaY * 0.0025),
                canvasScaleBounds.minimum,
                canvasScaleBounds.maximum,
            );
            if (Math.abs(scale - transform.scale) < 0.001) return;
            const worldX = (event.clientX - transform.x) / transform.scale;
            const worldY = (event.clientY - transform.y) / transform.scale;
            commitCanvasTransform(
                constrainCanvasTransform({
                    scale,
                    x: event.clientX - worldX * scale,
                    y: event.clientY - worldY * scale,
                }),
            );
        },
        [
            canvasScaleBounds.maximum,
            canvasScaleBounds.minimum,
            commitCanvasTransform,
            constrainCanvasTransform,
            finishCanvasGestureAfterRender,
            layout,
            spatialCanvas,
        ],
    );

    const setCanvasScale = useCallback(
        (requestedScale: number) => {
            if (!desktopSpatialCanvas || !layout) return;
            const transform = canvasTransformRef.current;
            const scale = clampNumber(
                requestedScale,
                canvasScaleBounds.minimum,
                canvasScaleBounds.maximum,
            );
            if (Math.abs(scale - transform.scale) < 0.001) return;
            const centerX = viewport.width / 2;
            const centerY = (48 + viewport.height) / 2;
            const worldX = (centerX - transform.x) / transform.scale;
            const worldY = (centerY - transform.y) / transform.scale;
            commitCanvasTransform(
                constrainCanvasTransform({
                    scale,
                    x: centerX - worldX * scale,
                    y: centerY - worldY * scale,
                }),
            );
        },
        [
            canvasScaleBounds.maximum,
            canvasScaleBounds.minimum,
            commitCanvasTransform,
            constrainCanvasTransform,
            desktopSpatialCanvas,
            layout,
            viewport.height,
            viewport.width,
        ],
    );

    const setCanvasScaleFromSlider = useCallback(
        (value: number) => {
            const minimum = canvasScaleBounds.minimum;
            const maximum = canvasScaleBounds.maximum;
            const scale = minimum * Math.pow(maximum / minimum, value / 100);
            setCanvasScale(scale);
        },
        [canvasScaleBounds.maximum, canvasScaleBounds.minimum, setCanvasScale],
    );

    const nudgeCanvas = useCallback(
        (x: number, y: number) => {
            if (!desktopSpatialCanvas || !layout) return;
            const transform = canvasTransformRef.current;
            commitCanvasTransform(
                constrainCanvasTransform({
                    ...transform,
                    x: transform.x + x,
                    y: transform.y + y,
                }),
            );
        },
        [commitCanvasTransform, constrainCanvasTransform, desktopSpatialCanvas, layout],
    );

    const selectDomain = useCallback((domain: ExploreFeatureDomain) => {
        const feature = domain.features[0];
        if (!feature) return;
        setActiveDomainKey(domain.key);
        setActiveFeatureKey(feature.key);
        setActiveFeatureView(feature.views[0]?.key ?? "list");
        setActiveFeatureFilters({});
        setSelectedEventTags([]);
    }, []);

    const selectFeature = useCallback((feature: ExploreFeature) => {
        setActiveFeatureKey(feature.key);
        setActiveFeatureView(feature.views[0]?.key ?? "list");
        setActiveFeatureFilters({});
        if (!exploreRelationUsesEventTags(feature.relation)) {
            setSelectedEventTags([]);
        }
    }, []);

    const selectFeatureFilter = useCallback(
        (key: ExploreFeatureFacetKey, value: string | number | null) => {
            setActiveFeatureFilters((current) => {
                const next = { ...current };
                if (value === null) {
                    delete next[key];
                    return next;
                }
                if (key === "kind" && (value === "person" || value === "group")) {
                    next.kind = value;
                } else if (
                    key === "cohort" &&
                    (value === "current" || value === "og" || value === "trainee")
                ) {
                    next.cohort = value;
                } else if (
                    key === "creatorRole" &&
                    (value === "lyricist" || value === "composer" || value === "arranger")
                ) {
                    next.creatorRole = value;
                } else if (key === "albumCategory" && typeof value === "number") {
                    next.albumCategory = value;
                } else if (
                    key === "songRelationship" &&
                    (value === "performed" || value === "released")
                ) {
                    next.songRelationship = value;
                } else if (
                    key === "releaseScope" &&
                    (value === "direct" || value === "group")
                ) {
                    next.releaseScope = value;
                }
                return next;
            });
        },
        [],
    );

    const toggleEventTag = useCallback((tag: string) => {
        setSelectedEventTags((current) =>
            current.includes(tag)
                ? current.filter((item) => item !== tag)
                : [...current, tag],
        );
    }, []);

    const showAllRelations = useCallback(() => {
        setActiveDomainKey("all");
        setActiveFeatureKey("network");
        setActiveFeatureView("network");
        setActiveFeatureFilters({});
        setSelectedEventTags([]);
    }, []);

    const returnToOverview = useCallback(() => {
        setActiveDomainKey("all");
        setActiveFeatureKey("network");
        setActiveFeatureView("network");
        setActiveFeatureFilters({});
        setSelectedEventTags([]);
        if (!focusRef && scene?.mode === "overview") return;
        window.history.pushState({ exploreFocus: null }, "", "/explore");
        setLoading(true);
        setTrail([]);
        setFocusRef(null);
    }, [focusRef, scene?.mode]);

    useEffect(() => {
        scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    }, [activeFeatureKey, activeFeatureView, activeRelation]);

    const retryFromDefault = useCallback(() => {
        setError("");
        setLoading(true);
        window.history.replaceState({ exploreFocus: null }, "", "/explore");
        setTrail([]);
        setFocusRef(null);
        void Promise.resolve(onRecoverDb()).catch((reason: unknown) => {
            setLoading(false);
            setError(reason instanceof Error ? reason.message : String(reason));
        });
    }, [onRecoverDb]);

    const progress =
        dbState.progressTotalFiles && dbState.progressLoadedFiles !== undefined
            ? Math.round((dbState.progressLoadedFiles / dbState.progressTotalFiles) * 100)
            : null;
    const mode = visibleScene?.mode ?? "overview";
    const focusControls: FocusCardControls | null = visibleScene
        ? {
              hasDetail: Boolean(visibleScene.focus.ref),
              hasSetlist: visibleScene.relations.some(
                  (relation) => relation.relation === "setlist",
              ),
              hasSongMedia: visibleScene.focus.ref?.kind === "song",
              setlistActive: activeRelation === "setlist",
              onBack: handleBack,
              canReturnToPreviousViewpoint: trail.length > 0,
              onPreviousViewpoint: returnToPreviousViewpoint,
              onDetail: () => {
                  if (visibleScene.focus.ref) onOpenDetail(visibleScene.focus.ref);
              },
              onSetlist: () => {
                  if (activeFeature?.relation === "setlist") {
                      showAllRelations();
                      return;
                  }
                  const performanceDomain = featureDomains.find(
                      (domain) => domain.key === "performance",
                  );
                  const setlistFeature = performanceDomain?.features.find(
                      (feature) => feature.relation === "setlist",
                  );
                  if (!performanceDomain || !setlistFeature) return;
                  setActiveDomainKey(performanceDomain.key);
                  setActiveFeatureKey(setlistFeature.key);
                  setActiveFeatureView("setlist");
                  setActiveFeatureFilters({});
                  setSelectedEventTags([]);
              },
              onListen: () => {
                  if (visibleScene.focus.ref?.kind === "song") {
                      setMediaSong({
                          id: visibleScene.focus.ref.id,
                          name: visibleScene.focus.label,
                          mode: "listen",
                      });
                  }
              },
              onWatch: () => {
                  if (visibleScene.focus.ref?.kind === "song") {
                      setMediaSong({
                          id: visibleScene.focus.ref.id,
                          name: visibleScene.focus.label,
                          mode: "watch",
                      });
                  }
              },
              parentEventRef: visibleScene.parentEventRef ?? null,
              onParentEvent: visibleScene.parentEventRef
                  ? () => moveFocus(visibleScene.parentEventRef!)
                  : undefined,
              performanceChoices: visibleScene.performanceChoices ?? [],
              selectedPerformanceId: visibleScene.selectedPerformanceId ?? null,
              onPerformance: (stageId) =>
                  moveFocus(
                      { kind: "stage", id: stageId },
                      { preserveSetlist: true },
                  ),
              featureDomains,
              activeDomainKey: activeDomain?.key ?? "all",
              activeFeatureKey: activeFeature?.key ?? "network",
              activeFeatureView,
              activeFeatureFilters,
              onDomain: selectDomain,
              onFeature: selectFeature,
              onFeatureView: setActiveFeatureView,
              onFeatureFilter: selectFeatureFilter,
              onClosePanel: showAllRelations,
              overviewActive: visibleScene.mode === "overview",
              onOverview: returnToOverview,
          }
        : null;
    const structuredFeature = activeFeature?.relation ? activeFeature : null;
    const compactLandscapeFocus = spatialCanvas && canvasTransform.scale < 1.65;
    const floatingMediaFocusKey = visibleScene?.focus.ref && (
        visibleScene.focus.ref.kind === "song" ||
        visibleScene.focus.ref.kind === "event" ||
        visibleScene.focus.ref.kind === "stage"
    )
        ? exploreRefKey(visibleScene.focus.ref)
        : null;
    const focusHasFloatingMedia = Boolean(
        floatingMediaFocusKey &&
        floatingMediaAvailability.key === floatingMediaFocusKey &&
        floatingMediaAvailability.available,
    );
    const displayLayout = useMemo(
        () => {
            if (!layout || !spatialCanvas) return layout;
            const scale = Math.max(0.1, canvasTransform.scale);
            return applyExploreViewportLens(layout, scale, {
                x: (viewport.width / 2 - canvasTransform.x) / scale,
                y: ((46 + viewport.height) / 2 - canvasTransform.y) / scale,
            });
        },
        [
            canvasTransform.scale,
            canvasTransform.x,
            canvasTransform.y,
            layout,
            spatialCanvas,
            viewport.height,
            viewport.width,
        ],
    );
    const mobileMediaGeometry = useMemo(() => {
        if (!spatialCanvas || !displayLayout) return null;
        const scale = canvasTransform.scale;
        const focusX = canvasTransform.x + displayLayout.focus.x * scale;
        const focusY = canvasTransform.y + displayLayout.focus.y * scale;
        if (!compactLandscapeFocus) {
            return {
                x: canvasTransform.x + (displayLayout.focus.x + 340) * scale,
                y: canvasTransform.y + (displayLayout.focus.y - 80) * scale,
                width: 168,
                height: 106,
                gap: 12,
            };
        }
        const mediaProgress = clampNumber(
            (scale - canvasScaleBounds.minimum) /
                Math.max(0.01, spatialInitialScale - canvasScaleBounds.minimum),
            0,
            1,
        );
        const width = 80 + 88 * mediaProgress;
        const height = 48 + 58 * mediaProgress;
        const gap = 6 + 6 * mediaProgress;
        const naturalFocusWidth = scale <= 1
            ? displayLayout.focus.width * scale
            : Math.min(620, displayLayout.focus.width + (scale - 1) * 150);
        const compactMinimum = mobileCompactFocusMinimumDimensions();
        const focusWidth = Math.max(compactMinimum.width, naturalFocusWidth);
        return {
            x: focusX + focusWidth / 2 + width / 2 + 12,
            y: focusY,
            width,
            height,
            gap,
        };
    }, [
        canvasScaleBounds.minimum,
        canvasTransform.scale,
        canvasTransform.x,
        canvasTransform.y,
        compactLandscapeFocus,
        displayLayout,
        spatialCanvas,
        spatialInitialScale,
    ]);
    const mobileMediaWorldGeometry = useMemo(() => {
        if (!mobileMediaGeometry || !spatialCanvas) return mobileMediaGeometry;
        const scale = Math.max(0.1, canvasTransform.scale);
        return {
            x: (mobileMediaGeometry.x - canvasTransform.x) / scale,
            y: (mobileMediaGeometry.y - canvasTransform.y) / scale,
            width: mobileMediaGeometry.width / scale,
            height: mobileMediaGeometry.height / scale,
            gap: mobileMediaGeometry.gap / scale,
        };
    }, [
        canvasTransform.scale,
        canvasTransform.x,
        canvasTransform.y,
        mobileMediaGeometry,
        spatialCanvas,
    ]);
    const mobileOccludedNodeKeys = useMemo(() => {
        const occluded = new Set<string>();
        if (!displayLayout || !compactLandscapeFocus) {
            return occluded;
        }
        const scale = canvasTransform.scale;
        const focusCenterX = canvasTransform.x + displayLayout.focus.x * scale;
        const focusCenterY = canvasTransform.y + displayLayout.focus.y * scale;
        const compactMinimum = mobileCompactFocusMinimumDimensions();
        const focusWidth = Math.max(compactMinimum.width, displayLayout.focus.width * scale);
        const focusHeight = Math.max(compactMinimum.height, displayLayout.focus.height * scale);
        const obstacles = [{
            left: focusCenterX - focusWidth / 2 - 6,
            right: focusCenterX + focusWidth / 2 + 6,
            top: focusCenterY - focusHeight / 2 - 6,
            bottom: focusCenterY + focusHeight / 2 + 6,
        }];
        if (
            mobileMediaGeometry &&
            focusHasFloatingMedia
        ) {
            const mediaHeight = mobileMediaGeometry.height * 2 + mobileMediaGeometry.gap;
            obstacles.push({
                left: mobileMediaGeometry.x - mobileMediaGeometry.width / 2 - 6,
                right: mobileMediaGeometry.x + mobileMediaGeometry.width / 2 + 6,
                top: mobileMediaGeometry.y - mediaHeight / 2 - 6,
                bottom: mobileMediaGeometry.y + mediaHeight / 2 + 6,
            });
        }
        displayLayout.nodes.forEach((placed) => {
            if (placed.node.key === displayLayout.focus.node.key) return;
            const centerX = canvasTransform.x + placed.x * scale;
            const centerY = canvasTransform.y + placed.y * scale;
            const halfWidth = (placed.width * scale) / 2;
            const halfHeight = (placed.height * scale) / 2;
            if (obstacles.some((obstacle) =>
                centerX - halfWidth < obstacle.right &&
                centerX + halfWidth > obstacle.left &&
                centerY - halfHeight < obstacle.bottom &&
                centerY + halfHeight > obstacle.top
            )) {
                occluded.add(placed.node.key);
            }
        });
        return occluded;
    }, [
        canvasTransform.scale,
        canvasTransform.x,
        canvasTransform.y,
        compactLandscapeFocus,
        displayLayout,
        focusHasFloatingMedia,
        mobileMediaGeometry,
    ]);
    const desktopZoomSliderValue = clampNumber(
        Math.round(
            100 *
                Math.log(canvasTransform.scale / canvasScaleBounds.minimum) /
                Math.log(canvasScaleBounds.maximum / canvasScaleBounds.minimum),
        ),
        0,
        100,
    );
    const renderedCanvasNodes = useMemo(() => {
        if (!displayLayout) return [];
        if (!spatialCanvas) return displayLayout.nodes;
        return cullExplorePlacedNodesForViewport(
            displayLayout.nodes,
            displayLayout.focus.node.key,
            canvasTransform,
            viewport.width,
            viewport.height,
        );
    }, [canvasTransform, displayLayout, spatialCanvas, viewport.height, viewport.width]);
    const canvasNodeViews = visibleScene && displayLayout && focusControls
        ? renderedCanvasNodes
              .filter((placed) => !mobileOccludedNodeKeys.has(placed.node.key))
              .map((placed) => (
                  <ExploreNodeView
                      key={placed.node.key}
                      placed={placed}
                      focus={placed.node.key === visibleScene.focus.key}
                      metrics={
                          placed.node.key === visibleScene.focus.key
                              ? visibleScene.metrics
                              : undefined
                      }
                      compactFocus={compactLandscapeFocus}
                      groupFocus={visibleScene.focus.kind === "group"}
                      displayScale={spatialCanvas ? canvasTransform.scale : 1}
                      canvasTransform={spatialCanvas ? canvasTransform : undefined}
                      dimmed={
                          canvasActiveRelation !== null &&
                          placed.node.relation !== "focus" &&
                          placed.node.relation !== canvasActiveRelation
                      }
                      focusExtras={
                          placed.node.key === visibleScene.focus.key ? (
                              <>
                                  {focusControls.hasSongMedia && !spatialCanvas ? (
                                      <div className="explore-card-media-actions" aria-label="楽曲の再生">
                                          <button type="button" onClick={focusControls.onListen} aria-label="楽曲を聴く"><span aria-hidden="true">♪</span><small>聴く</small></button>
                                          <button type="button" onClick={focusControls.onWatch} aria-label="映像を観る"><span aria-hidden="true">▶</span><small>観る</small></button>
                                      </div>
                                  ) : null}
                                  {!spatialCanvas ? <DetailCardFeatureDomains controls={focusControls} /> : null}
                                  {!compactLandscapeFocus && visibleScene.cardFacts?.length ? <DetailCardFacts facts={visibleScene.cardFacts} onFocus={moveFocus} /> : null}
                                  {!spatialCanvas ? <DetailCardActions controls={focusControls} compact={compactLandscapeFocus} /> : null}
                              </>
                          ) : undefined
                      }
                      onFocus={moveFocus}
                  />
              ))
        : null;

    return (
        <div
            ref={viewportRef}
            className="explore-root"
            data-mode={mode}
            data-relation={activeRelation ?? "all"}
            data-domain={activeDomain?.key ?? "all"}
            data-feature-view={activeFeatureView}
            data-structured-feature={structuredFeature ? "true" : "false"}
            data-loading={loading ? "true" : "false"}
            data-settling={settling ? "true" : "false"}
            data-device="smartphone"
            data-smartphone={smartphone ? "true" : "false"}
            data-experience={spatialCanvas ? "spatial" : "directory"}
            data-canvas-zoom={spatialCanvas && canvasTransform.scale >= 2.4 ? "high" : "normal"}
            data-theme={theme}
        >
            <div className="explore-grain" aria-hidden="true" />

            <div className="explore-rotate-notice" role="status">
                <span className="explore-rotate-phone" aria-hidden="true">
                    <i />
                </span>
                <div>
                    <strong>スマートフォンを横向きにしてね</strong>
                </div>
            </div>

            <header className="explore-masthead">
                <button type="button" className="explore-brand" onClick={onExit}>
                    <span>ToMoKo</span>
                    <small>関係マップ</small>
                </button>
                <div className="explore-trace" aria-live="polite">
                    <strong>{visibleScene?.focus.label ?? "関係マップを読み込み中"}</strong>
                    <output aria-label="現在の拡大率">
                        <svg aria-hidden="true" viewBox="0 0 20 20">
                            <circle cx="8.5" cy="8.5" r="5.5" />
                            <path d="m12.5 12.5 4 4M8.5 5.5v6M5.5 8.5h6" />
                        </svg>
                        {Math.round((spatialCanvas ? canvasTransform.scale : 1) * 100)}%
                    </output>
                </div>
                <div className="explore-header-actions">
                    <button
                        type="button"
                        className="explore-theme-toggle"
                        aria-label={theme === "cosmos" ? "紙面テーマに戻す" : "宇宙テーマに切り替える"}
                        aria-pressed={theme === "cosmos"}
                        title={theme === "cosmos" ? "紙面テーマに戻す" : "宇宙テーマに切り替える"}
                        onClick={toggleTheme}
                    >
                        <PlanetSpaceIcon className="explore-theme-planet" />
                        <span className="explore-theme-label">
                            {theme === "cosmos" ? "紙面" : "宇宙"}
                        </span>
                    </button>
                    {visibleScene?.focus.ref ? (
                        <button
                            type="button"
                            className="explore-detail-link"
                            onClick={() => onOpenDetail(visibleScene.focus.ref!)}
                        >
                            詳細画面
                        </button>
                    ) : null}
                    <button type="button" className="explore-exit" onClick={onExit}>
                        検索に戻る
                    </button>
                </div>
            </header>

            <div
                ref={scrollRef}
                className={
                    mobile
                        ? "explore-mobile-scroll"
                        : `explore-scroll${spatialCanvas ? " is-pan-zoom" : ""}`
                }
                onPointerDown={handleCanvasPointerDown}
                onPointerMove={handleCanvasPointerMove}
                onPointerUp={finishCanvasPointer}
                onPointerCancel={finishCanvasPointer}
                onLostPointerCapture={finishCanvasPointer}
                onWheel={handleCanvasWheel}
                onClickCapture={(event) => {
                    if (!suppressCanvasClickRef.current) return;
                    if (event.detail === 0) return;
                    event.preventDefault();
                    event.stopPropagation();
                }}
            >
                {mobile ? (
                    visibleScene && focusControls ? (
                        <MobileExploreView
                            scene={panelScene ?? visibleScene}
                            activeRelation={activeRelation}
                            controls={focusControls}
                            eventTagOptions={eventTagOptions}
                            selectedEventTags={selectedEventTags}
                            onEventTagToggle={toggleEventTag}
                            onEventTagsClear={() => setSelectedEventTags([])}
                            onFocus={moveFocus}
                        />
                    ) : null
                ) : (
                    <div
                        className="explore-space"
                        style={{
                            width: `${layout?.contentWidth ?? viewport.width}px`,
                            height: `${layout?.contentHeight ?? viewport.height}px`,
                        }}
                        onClick={(event) => {
                            const target = event.target;
                            if (!(target instanceof Element)) return;
                            if (
                                target.closest(
                                    ".explore-node-wrap, .explore-structured-table",
                                )
                            ) return;
                            showAllRelations();
                        }}
                    >
                    {visibleScene && displayLayout && focusControls ? (
                        <div
                            ref={canvasWorldRef}
                            className="explore-world-layer"
                            style={{
                                width: `${displayLayout.contentWidth}px`,
                                height: `${displayLayout.contentHeight}px`,
                                ...(spatialCanvas
                                    ? {
                                          transform: `translate3d(${canvasTransform.x}px, ${canvasTransform.y}px, 0) scale(${canvasTransform.scale})`,
                                      }
                                    : {}),
                            }}
                        >
                                {displayLayout.sections.map((section) => (
                                    <div
                                        key={section.relation}
                                        className="explore-section-heading"
                                        style={{ top: `${section.y}px` }}
                                    >
                                        <span>{relationTitles[section.relation]}</span>
                                        <i aria-hidden="true" />
                                    </div>
                                ))}
                            {!spatialCanvas ? canvasNodeViews : null}
                            {spatialCanvas && mobileMediaWorldGeometry && db && focusControls?.hasSongMedia && visibleScene.focus.ref?.kind === "song" ? (
                                <MobileSongMediaObjects
                                    db={db}
                                    songId={visibleScene.focus.ref.id}
                                    x={mobileMediaWorldGeometry.x}
                                    y={mobileMediaWorldGeometry.y}
                                    width={mobileMediaWorldGeometry.width}
                                    height={mobileMediaWorldGeometry.height}
                                    gap={mobileMediaWorldGeometry.gap}
                                    onListen={focusControls.onListen}
                                    onWatch={focusControls.onWatch}
                                    onAvailabilityChange={handleFloatingMediaAvailability}
                                />
                            ) : null}
                            {spatialCanvas && mobileMediaWorldGeometry && db && (
                                visibleScene.focus.ref?.kind === "event" ||
                                visibleScene.focus.ref?.kind === "stage"
                            ) ? (
                                <ExplorePerformanceMediaObjects
                                    db={db}
                                    focus={{
                                        kind: visibleScene.focus.ref.kind,
                                        id: visibleScene.focus.ref.id,
                                        name: visibleScene.focus.label,
                                    }}
                                    x={mobileMediaWorldGeometry.x}
                                    y={mobileMediaWorldGeometry.y}
                                    width={mobileMediaWorldGeometry.width}
                                    height={mobileMediaWorldGeometry.height}
                                    gap={mobileMediaWorldGeometry.gap}
                                    onAvailabilityChange={handleFloatingMediaAvailability}
                                />
                            ) : null}
                        </div>
                    ) : null}
                    {spatialCanvas && canvasNodeViews ? (
                        <div ref={screenNodeLayerRef} className="explore-screen-node-layer">
                            {canvasNodeViews}
                        </div>
                    ) : null}
                    </div>
                )}
            </div>

            {desktopSpatialCanvas && structuredFeature && visibleScene ? (
                <>
                    <button
                        type="button"
                        className="explore-desktop-feature-scrim"
                        onClick={() => {
                            setLandscapeMenuOpen(false);
                            showAllRelations();
                        }}
                        aria-label="表の外側を閉じる"
                    />
                    <div className="explore-desktop-feature-layer">
                        <ExploreActiveFeaturePanel
                            scene={panelScene ?? visibleScene}
                            feature={structuredFeature}
                            view={activeFeatureView}
                            controls={focusControls!}
                            onFocus={moveFocus}
                            eventTagOptions={eventTagOptions}
                            selectedEventTags={selectedEventTags}
                            onEventTagToggle={toggleEventTag}
                            onEventTagsClear={() => setSelectedEventTags([])}
                            desktop
                            onOpenFilters={() => setLandscapeMenuOpen(true)}
                        />
                    </div>
                </>
            ) : null}

            {landscapeMobile && structuredFeature && visibleScene ? (
                <div className="explore-mobile-feature-layer">
                    <MobileFeatureToolbar
                        controls={focusControls!}
                        onOpenFilters={() => setLandscapeMenuOpen(true)}
                        filterCount={
                            Object.values(activeFeatureFilters).filter(
                                (value) => value != null,
                            ).length + selectedEventTags.length
                        }
                        onBack={() => {
                            showAllRelations();
                            setLandscapeMenuOpen(false);
                        }}
                    />
                    <ExploreActiveFeaturePanel
                        scene={panelScene ?? visibleScene}
                        feature={structuredFeature}
                        view={activeFeatureView}
                        controls={focusControls!}
                        onFocus={moveFocus}
                        eventTagOptions={eventTagOptions}
                        selectedEventTags={selectedEventTags}
                        onEventTagToggle={toggleEventTag}
                        onEventTagsClear={() => setSelectedEventTags([])}
                        mobile
                        onOpenFilters={() => setLandscapeMenuOpen(true)}
                    />
                </div>
            ) : null}

            {spatialCanvas && layout ? (
                <>
                    {landscapeMobile && !structuredFeature ? (
                        <p key="canvas-hint" className="explore-canvas-hint">
                            ピンチで拡大 · ドラッグで移動
                        </p>
                    ) : null}
                    {desktopSpatialCanvas ? (
                        <div
                            className="explore-canvas-controls explore-desktop-canvas-controls"
                            aria-label="表示位置と拡大率を操作"
                        >
                            <div className="explore-desktop-pan-pad" aria-label="表示位置を移動">
                                <button type="button" className="is-up" onClick={() => nudgeCanvas(0, 104)} aria-label="上へ移動" title="上へ移動">↑</button>
                                <button type="button" className="is-left" onClick={() => nudgeCanvas(124, 0)} aria-label="左へ移動" title="左へ移動">←</button>
                                <span aria-hidden="true" />
                                <button type="button" className="is-right" onClick={() => nudgeCanvas(-124, 0)} aria-label="右へ移動" title="右へ移動">→</button>
                                <button type="button" className="is-down" onClick={() => nudgeCanvas(0, -104)} aria-label="下へ移動" title="下へ移動">↓</button>
                            </div>
                            <label className="explore-desktop-zoom-slider">
                                <span>拡大率</span>
                                <div>
                                    <small aria-hidden="true">−</small>
                                    <input
                                        type="range"
                                        min="0"
                                        max="100"
                                        step="1"
                                        value={desktopZoomSliderValue}
                                        aria-label="拡大率"
                                        aria-valuetext={`${Math.round(canvasTransform.scale * 100)}%`}
                                        onChange={(event) => setCanvasScaleFromSlider(Number(event.currentTarget.value))}
                                    />
                                    <small aria-hidden="true">＋</small>
                                </div>
                                <output>{Math.round(canvasTransform.scale * 100)}%</output>
                            </label>
                        </div>
                    ) : null}
                    <LandscapeExploreSideMenu
                        key="landscape-side-menu"
                        scene={panelScene ?? visibleScene!}
                        feature={activeFeature}
                        controls={focusControls!}
                        eventTagOptions={eventTagOptions}
                        selectedEventTags={selectedEventTags}
                        onEventTagToggle={toggleEventTag}
                        onEventTagsClear={() => setSelectedEventTags([])}
                        open={landscapeMenuOpen}
                        onOpenChange={setLandscapeMenuOpen}
                    />
                </>
            ) : null}

            <div className="explore-loading" role="status" aria-live="polite">
                <span className="explore-loading-mark" aria-hidden="true" />
                <p>{scene ? "視点を組み替えています" : "関係マップをひらいています"}</p>
                {progress !== null && !scene ? <small>{progress}%</small> : null}
            </div>

            {error || dbState.status === "error" ? (
                <div className="explore-error" role="alert">
                    <span>関係マップを読み込めませんでした</span>
                    <p>{error || dbState.error}</p>
                    <button type="button" onClick={retryFromDefault}>
                        入口へ戻す
                    </button>
                </div>
            ) : null}

            {db && mediaSong ? (
                <ExploreSongMediaDialog
                    db={db}
                    songId={mediaSong.id}
                    songName={mediaSong.name}
                    mode={mediaSong.mode}
                    mobile={spatialCanvas}
                    onClose={() => setMediaSong(null)}
                />
            ) : null}
        </div>
    );
}
