import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";

import { DetailRouteContent, InitialSyncOverlay } from "./components/app";
import {
    SearchDesktopHeader,
    SearchMobileNav,
    SearchSidebar,
} from "./components/search";
import { SetlistSearchPage } from "./components/setlistSearch";
import { ExternalLinkIcon, GithubIcon, TwitterIcon } from "./components/ui";
import { useAnnouncementState } from "./hooks/useAnnouncementState";
import { useAppRoute } from "./hooks/useAppRoute";
import { usePageMeta } from "./hooks/usePageMeta";
import {
    isDbExploreUsable,
    isDbSearchUsable,
    isDbStatusUsable,
    useSetlistSearchDb,
} from "./hooks/useSetlistSearchDb";
import { buildRouteKey } from "./lib/appRoute";
import { STORAGE_FLAG_ON } from "./lib/constants/stateFlags";
import { getDbLoadTarget } from "./lib/dbLoadTarget";
import { getInitialDetailDataForRoute } from "./lib/initialDetailData";
import { privateFeatureRegistry } from "./lib/privateFeatureRegistry";
import {
    buildBreadcrumbRoutes,
    getLatestSearchRoute,
    routeLabel,
    type BreadcrumbRoute,
} from "./lib/routeNavigation";

import type { ExploreEntityRef } from "./components/explore/exploreData";
import type { AppRoute } from "./lib/appRoute";

const ExplorePage = lazy(() =>
    import("./components/explore/ExplorePage").then((module) => ({ default: module.ExplorePage })),
);
const CalendarPage = lazy(() =>
    import("./components/calendar/CalendarPage").then((module) => ({ default: module.CalendarPage })),
);

const INITIAL_OVERLAY_SEEN_KEY = "tomoko-duc-initial-overlay-seen-v1";
const GITHUB_URL = "https://github.com/tomoko-setlist/tomoko-public";
const TWITTER_URL = "https://x.com/hello_setlistDB";
const BUY_ME_A_COFFEE_URL = "https://buymeacoffee.com/hp.setlist";
let hasSeenInitialOverlayRuntime: boolean | null = null;

const exploreRefForRoute = (route: AppRoute): ExploreEntityRef | null => {
    if (route.name === "member") return { kind: "person", id: route.id };
    if (
        route.name === "group" ||
        route.name === "artist" ||
        route.name === "album" ||
        route.name === "song" ||
        route.name === "event" ||
        route.name === "stage" ||
        route.name === "creator" ||
        route.name === "venue"
    ) {
        return { kind: route.name, id: route.id };
    }
    return null;
};

const readInitialOverlaySeen = (): boolean => {
    if (hasSeenInitialOverlayRuntime !== null) {
        return hasSeenInitialOverlayRuntime;
    }
    if (typeof window === "undefined") {
        hasSeenInitialOverlayRuntime = false;
        return false;
    }
    try {
        hasSeenInitialOverlayRuntime =
            window.localStorage.getItem(INITIAL_OVERLAY_SEEN_KEY) === STORAGE_FLAG_ON;
        return hasSeenInitialOverlayRuntime;
    } catch {
        hasSeenInitialOverlayRuntime = false;
        return false;
    }
};

function App() {
    const adminEnabled = privateFeatureRegistry.admin.isEnabled();
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
    const [routeTitles, setRouteTitles] = useState<Record<string, string>>({});
    const hasSeenInitialOverlay = readInitialOverlaySeen();
    const { route, history, navigate, replace, navigateToHistoryRoute } = useAppRoute();
    const isAdminRoute = route.name === "admin";
    const effectiveRoute: AppRoute = useMemo(
        () => (!adminEnabled && isAdminRoute ? { name: "home" } : route),
        [adminEnabled, isAdminRoute, route],
    );
    const dbLoadTarget = getDbLoadTarget(effectiveRoute);
    const { db, dbState, restartDb, refreshDb } = useSetlistSearchDb({ loadTarget: dbLoadTarget });
    const dbForDetailRoute =
        dbLoadTarget === "none"
            ? null
            : dbLoadTarget === "search"
              ? isDbSearchUsable(dbState.status)
                  ? db
                  : null
              : dbLoadTarget === "core"
                ? isDbStatusUsable(dbState.status)
                    ? db
                    : null
                : dbLoadTarget === "explore"
                  ? isDbExploreUsable(dbState.status)
                      ? db
                      : null
                  : dbLoadTarget === "detail"
                    // The search route keeps a shared DB instance alive. Its
                    // events and songs tables are already sufficient for a
                    // detail header, so do not hide the whole route while the
                    // remaining detail tables are being materialized.
                    ? db
                    : dbState.status === "ready"
                      ? db
                      : null;
    const initialDetailData = useMemo(
        () => getInitialDetailDataForRoute(effectiveRoute),
        [effectiveRoute],
    );
    const effectiveRouteTitles = useMemo(() => {
        if (!initialDetailData) return routeTitles;
        const routeKey = buildRouteKey(effectiveRoute);
        if (routeTitles[routeKey]) return routeTitles;
        return {
            ...routeTitles,
            [routeKey]: initialDetailData.title,
        };
    }, [effectiveRoute, initialDetailData, routeTitles]);
    const effectiveIsAdmin = adminEnabled && isAdminRoute;
    const isExploreStandalone = effectiveRoute.name === "explore";
    const showInitialLoading =
        dbState.status === "loading" &&
        db === null &&
        !hasSeenInitialOverlay &&
        !isExploreStandalone;
    const { announcementUnreadCount } = useAnnouncementState({
        route: effectiveRoute,
    });
    const navigatePublic = useCallback(async (next: AppRoute) => {
        if (next.name !== "stage" || !db?.getStageRouteTarget) {
            navigate(next);
            return;
        }
        try {
            const target = await db.getStageRouteTarget(next.id);
            if (target?.stageCount === 1) {
                navigate({ name: "event", id: target.eventId });
                window.history.replaceState(null, "", `/event/${target.eventId}#setlist`);
                window.requestAnimationFrame(() => {
                    document.getElementById("setlist")?.scrollIntoView();
                });
                return;
            }
        } catch {
            // Falling back to the stage route preserves navigation during a partial DB load.
        }
        navigate(next);
    }, [db, navigate]);
    const navigatePublicVoid = useCallback((next: AppRoute) => {
        void navigatePublic(next);
    }, [navigatePublic]);
    usePageMeta({ route: effectiveRoute, routeTitles: effectiveRouteTitles });
    useEffect(() => {
        if (!import.meta.hot) return;
        const handleParquetUpdate = () => {
            void refreshDb();
        };
        import.meta.hot.on("tomoko:parquet-updated", handleParquetUpdate);
        return () => {
            import.meta.hot?.off("tomoko:parquet-updated", handleParquetUpdate);
        };
    }, [refreshDb]);
    const headerTitle = routeLabel(effectiveRoute, effectiveRouteTitles);
    const headerBreadcrumbs = buildBreadcrumbRoutes(history, effectiveRoute);
    const detailExploreRef = exploreRefForRoute(effectiveRoute);
    const handleOpenRelationshipView = () => {
        const target = detailExploreRef
            ? `/explore?focus=${encodeURIComponent(`${detailExploreRef.kind}:${detailExploreRef.id}`)}`
            : "/explore";
        navigate({ name: "explore" });
        window.history.replaceState(
            detailExploreRef ? { exploreFocus: `${detailExploreRef.kind}:${detailExploreRef.id}` } : null,
            "",
            target,
        );
    };
    const navActions = {
        onOpenHome: () => navigate({ name: "home" }),
        onOpenExplore: handleOpenRelationshipView,
        onOpenCalendar: () => navigate({ name: "calendar" }),
        onOpenSongSearch: () => navigate({ name: "song-search" }),
        onOpenSongRanking: () => navigate({ name: "song-ranking" }),
        onOpenMemberSearch: () => navigate({ name: "member-search" }),
        onOpenArticles: () => navigate({ name: "articles" }),
        onOpenAbout: () => navigate({ name: "about" }),
        onOpenContact: () => navigate({ name: "contact" }),
        onOpenReleases: () => navigate({ name: "releases" }),
        onOpenAdmin: () => navigate({ name: "admin" }),
    };
    const handleNavigateBreadcrumb = (item: BreadcrumbRoute) => {
        const latestSearchRoute = getLatestSearchRoute(history);
        if (item.current) return;
        if (item.fromHistory) {
            navigateToHistoryRoute(item.route, { name: latestSearchRoute.name });
            return;
        }
        navigate(item.route);
    };
    const handleOpenExploreDetail = (ref: ExploreEntityRef) => {
        if (ref.kind === "person") {
            void navigatePublic({ name: "member", id: ref.id });
            return;
        }
        if (ref.kind === "group") {
            void navigatePublic({ name: "group", id: ref.id });
            return;
        }
        if (ref.kind === "artist") {
            void navigatePublic({ name: "artist", id: ref.id });
            return;
        }
        if (ref.kind === "album") {
            void navigatePublic({ name: "album", id: ref.id });
            return;
        }
        if (ref.kind === "song") {
            void navigatePublic({ name: "song", id: ref.id });
            return;
        }
        if (ref.kind === "event") {
            void navigatePublic({ name: "event", id: ref.id });
            return;
        }
        if (ref.kind === "creator") {
            void navigatePublic({ name: "creator", id: ref.id });
            return;
        }
        if (ref.kind === "venue") {
            void navigatePublic({ name: "venue", id: ref.id });
            return;
        }
        void navigatePublic({ name: "stage", id: ref.id });
    };
    useEffect(() => {
        if (!adminEnabled && isAdminRoute) {
            navigate({ name: "home" });
        }
    }, [adminEnabled, isAdminRoute, navigate]);

    useEffect(() => {
        if (
            (!isDbStatusUsable(dbState.status) &&
                !isDbSearchUsable(dbState.status) &&
                !isDbExploreUsable(dbState.status)) ||
            hasSeenInitialOverlayRuntime
        ) {
            return;
        }
        hasSeenInitialOverlayRuntime = true;
        if (typeof window === "undefined") {
            return;
        }
        try {
            window.localStorage.setItem(INITIAL_OVERLAY_SEEN_KEY, STORAGE_FLAG_ON);
        } catch {
            // ignore storage errors
        }
    }, [dbState.status]);

    return (
        <div className={isExploreStandalone ? "min-h-screen bg-black" : "app-ui min-h-screen pt-12"}>
            {!isExploreStandalone ? (
                <>
                    <SearchMobileNav
                        open={mobileMenuOpen}
                        isSongSearch={effectiveRoute.name === "song-search"}
                        isSongRanking={effectiveRoute.name === "song-ranking"}
                        isMemberSearch={effectiveRoute.name === "member-search"}
                        isCalendar={effectiveRoute.name === "calendar"}
                        isAbout={effectiveRoute.name === "about"}
                        isArticles={effectiveRoute.name === "articles" || effectiveRoute.name === "article"}
                        isContact={effectiveRoute.name === "contact"}
                        isReleases={effectiveRoute.name === "releases"}
                        isAdmin={effectiveIsAdmin}
                        announcementUnreadCount={announcementUnreadCount}
                        showAdmin={adminEnabled}
                        onOpen={() => setMobileMenuOpen(true)}
                        onClose={() => setMobileMenuOpen(false)}
                        onOpenHeaderExplore={handleOpenRelationshipView}
                        headerExploreLabel={
                            detailExploreRef
                                ? "この対象を関係マップで見る"
                                : "関係マップを開く"
                        }
                        {...navActions}
                    />
                    <SearchDesktopHeader
                        onOpenHome={navActions.onOpenHome}
                        title={headerTitle}
                        breadcrumbs={headerBreadcrumbs}
                        routeTitles={effectiveRouteTitles}
                        onNavigateBreadcrumb={handleNavigateBreadcrumb}
                    />

                    <SearchSidebar
                        isSongSearch={effectiveRoute.name === "song-search"}
                        isSongRanking={effectiveRoute.name === "song-ranking"}
                        isMemberSearch={effectiveRoute.name === "member-search"}
                        isCalendar={effectiveRoute.name === "calendar"}
                        isAbout={effectiveRoute.name === "about"}
                        isArticles={effectiveRoute.name === "articles" || effectiveRoute.name === "article"}
                        isContact={effectiveRoute.name === "contact"}
                        isReleases={effectiveRoute.name === "releases"}
                        isAdmin={effectiveIsAdmin}
                        announcementUnreadCount={announcementUnreadCount}
                        showAdmin={adminEnabled}
                        {...navActions}
                    />
                </>
            ) : null}

            <main
                className={
                    isExploreStandalone
                        ? "p-0"
                        : "px-4 pb-4 pt-2 md:ml-16 md:px-6 md:pb-6 md:pt-3 2xl:ml-[220px]"
                }
            >
                <div
                    className={
                        isExploreStandalone
                            ? "w-full"
                            : "w-full max-w-none"
                    }
                >
                    {effectiveRoute.name === "explore" ? (
                        <Suspense fallback={null}>
                            <ExplorePage
                                db={dbForDetailRoute}
                                dbState={dbState}
                                onExit={() => navigate({ name: "home" })}
                                onOpenDetail={handleOpenExploreDetail}
                                onRestartDb={restartDb}
                                onRecoverDb={() => refreshDb()}
                            />
                        </Suspense>
                    ) : effectiveRoute.name === "home" ? (
                        <SetlistSearchPage
                            db={db}
                            dbState={dbState}
                            navigate={navigatePublicVoid}
                        />
                    ) : effectiveRoute.name === "calendar" ? (
                        <Suspense fallback={null}>
                            <CalendarPage
                                db={isDbStatusUsable(dbState.status) ? db : null}
                                navigate={navigatePublicVoid}
                            />
                        </Suspense>
                    ) : (
                        <DetailRouteContent
                            route={effectiveRoute}
                            history={history}
                            routeTitles={effectiveRouteTitles}
                            setRouteTitles={setRouteTitles}
                            db={dbForDetailRoute}
                            navigate={navigatePublicVoid}
                            replace={replace}
                            navigateToHistoryRoute={navigateToHistoryRoute}
                        />
                    )}
                </div>
            </main>
            {effectiveRoute.name === "contact" ||
            effectiveRoute.name === "articles" ||
            effectiveRoute.name === "article" ||
            effectiveRoute.name === "about" ||
            effectiveRoute.name === "releases" ? (
                <AppFooter />
            ) : null}
            <InitialSyncOverlay
                show={showInitialLoading}
                progressTotal={dbState.progressTotalFiles ?? 0}
                progressLoaded={dbState.progressLoadedFiles ?? 0}
                progressFileName={dbState.progressFileName ?? ""}
                progressTotalBytes={dbState.progressTotalBytes}
                progressLoadedBytes={dbState.progressLoadedBytes}
            />
        </div>
    );
}

function AppFooter() {
    return (
        <footer className="px-4 pb-4 md:ml-16 md:px-6 md:pb-6 2xl:ml-[220px]">
            <div className="grid gap-3 text-xs text-ui-secondary md:grid-cols-2 xl:grid-cols-3">
                <section className="border-2 border-ui-strong bg-ui-surface px-3 py-3 shadow-[3px_3px_0px_0px_rgba(31,41,55,0.8)]">
                    <a
                        href={GITHUB_URL}
                        target="_blank"
                        rel="noreferrer"
                        className="group flex min-w-0 items-start gap-2 text-ui-secondary hover:text-ui-primary"
                    >
                        <GithubIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span className="min-w-0">
                            <span className="flex min-w-0 items-center gap-1.5 font-semibold text-ui-link group-hover:underline">
                                <span className="truncate">tomoko-setlist/tomoko-public</span>
                                <ExternalLinkIcon className="h-3 w-3 shrink-0" />
                            </span>
                            <span className="mt-0.5 block text-[11px] leading-4 text-ui-muted-text">
                                リポジトリ・開発状況
                            </span>
                        </span>
                    </a>
                </section>
                <section className="border-2 border-ui-strong bg-ui-surface px-3 py-3 shadow-[3px_3px_0px_0px_rgba(31,41,55,0.8)]">
                    <a
                        href={TWITTER_URL}
                        target="_blank"
                        rel="noreferrer"
                        className="group flex min-w-0 items-start gap-2 text-ui-secondary hover:text-ui-primary"
                    >
                        <TwitterIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span className="min-w-0">
                            <span className="flex min-w-0 items-center gap-1.5 font-semibold text-ui-link group-hover:underline">
                                <span className="truncate">Twitter @hello_setlistDB</span>
                                <ExternalLinkIcon className="h-3 w-3 shrink-0" />
                            </span>
                            <span className="mt-0.5 block text-[11px] leading-4 text-ui-muted-text">
                                更新情報・お知らせ
                            </span>
                        </span>
                    </a>
                </section>
                <section className="border-2 border-ui-strong bg-ui-surface px-3 py-3 shadow-[3px_3px_0px_0px_rgba(31,41,55,0.8)]">
                    <a
                        href={BUY_ME_A_COFFEE_URL}
                        target="_blank"
                        rel="noreferrer"
                        aria-label="Buy Me a CoffeeでToMoKoへ投げ銭"
                        className="group flex min-w-0 items-start gap-2 text-ui-secondary hover:text-ui-primary"
                    >
                        <img
                            src="/buy-me-a-coffee-logo.svg"
                            alt=""
                            className="mt-0.5 h-7 w-5 shrink-0 object-contain"
                        />
                        <span className="min-w-0">
                            <span className="flex min-w-0 items-center gap-1.5 font-semibold text-ui-link group-hover:underline">
                                <span className="truncate">Buy Me a Coffee</span>
                                <ExternalLinkIcon className="h-3 w-3 shrink-0" />
                            </span>
                            <span className="mt-0.5 block text-[11px] leading-4 text-ui-muted-text">
                                ToMoKoへ投げ銭
                            </span>
                        </span>
                    </a>
                </section>
            </div>
        </footer>
    );
}

export default App;
