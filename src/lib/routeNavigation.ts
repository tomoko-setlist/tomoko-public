import { buildRouteKey, type AppRoute } from "./appRoute";
import { defaultRouteLabel, ROUTE_REGISTRY } from "./routeRegistry";

export type SearchRoute = Extract<
    AppRoute,
    | { name: "home" }
    | { name: "song-search" }
    | { name: "song-ranking" }
    | { name: "calendar" }
    | { name: "explore" }
    | { name: "member-search" }
    | { name: "articles" }
    | { name: "contact" }
    | { name: "releases" }
>;

export type DetailRoute = Exclude<
    AppRoute,
    | { name: "home" }
    | { name: "about" }
    | { name: "contact" }
    | { name: "articles" }
    | { name: "releases" }
    | { name: "song-search" }
    | { name: "song-ranking" }
    | { name: "calendar" }
    | { name: "explore" }
    | { name: "member-search" }
    | { name: "admin" }
>;

export function isDetailRoute(route: AppRoute): route is DetailRoute {
    return ROUTE_REGISTRY[route.name].navigation === "detail";
}

export function isSearchRoute(route: AppRoute): route is SearchRoute {
    return ROUTE_REGISTRY[route.name].navigation === "search";
}

export function getLatestSearchRoute(
    history: AppRoute[],
    fallback: SearchRoute = { name: "home" },
): SearchRoute {
    for (let index = history.length - 1; index >= 0; index -= 1) {
        const route = history[index];
        if (isSearchRoute(route)) {
            return route;
        }
    }
    return fallback;
}

export type BreadcrumbRoute = {
    route: AppRoute;
    current: boolean;
    fromHistory: boolean;
};

export function buildBreadcrumbRoutes(
    history: AppRoute[],
    current: AppRoute,
): BreadcrumbRoute[] {
    if (!isDetailRoute(current)) {
        return [];
    }
    const detailTrail = buildRouteTrail(history, current);
    const breadcrumbItems = detailTrail.filter((item) => !item.current);
    const currentBreadcrumbItem =
        detailTrail.find((item) => item.current) ?? null;
    const latestSearchRoute =
        current.name === "article" ? { name: "articles" as const } : getLatestSearchRoute(history);
    return [
        { route: latestSearchRoute, current: false, fromHistory: false },
        ...breadcrumbItems.map((item) => ({
            route: item.route,
            current: false,
            fromHistory: true,
        })),
        ...(currentBreadcrumbItem
            ? [
                  {
                      route: currentBreadcrumbItem.route,
                      current: true,
                      fromHistory: false,
                  },
              ]
            : []),
    ];
}

export function routeLabel(
    route: AppRoute,
    routeTitles: Record<string, string>,
): string {
    const resolved = routeTitles[buildRouteKey(route)];
    if (resolved) {
        return resolved;
    }
    return defaultRouteLabel(route);
}

export function buildRouteTrail(
    history: AppRoute[],
    current: AppRoute,
): Array<{ route: AppRoute; current: boolean }> {
    if (!isDetailRoute(current)) {
        return [];
    }
    const routeSequence = [...history, current];
    const contiguousDetailTrail: AppRoute[] = [];
    for (let index = routeSequence.length - 1; index >= 0; index -= 1) {
        const route = routeSequence[index];
        if (!isDetailRoute(route)) {
            break;
        }
        contiguousDetailTrail.push(route);
    }
    contiguousDetailTrail.reverse();
    const uniqueFromTail: AppRoute[] = [];
    const seen = new Set<string>();
    for (let index = contiguousDetailTrail.length - 1; index >= 0; index -= 1) {
        const route = contiguousDetailTrail[index];
        const key = buildRouteKey(route);
        if (seen.has(key)) {
            continue;
        }
        seen.add(key);
        uniqueFromTail.push(route);
    }
    const ordered = uniqueFromTail.reverse().slice(-3);
    return ordered.map((route, index) => ({
        route,
        current: index === ordered.length - 1,
    }));
}
