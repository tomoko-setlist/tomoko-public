import { buildPathRoute, buildRouteKey, type AppRoute } from "./appRoute";
import { defaultRouteLabel, ROUTE_REGISTRY, type RouteDefinition } from "./routeRegistry";
import { getArticleBySlug } from "../content/articles";

const DEFAULT_SITE_NAME = "ToMoKo";
const DEFAULT_HOME_TITLE = "ToMoKo - ハロプロセトリ検索システム";
const DEFAULT_DESCRIPTION =
    "統一され、網羅的で、高度な検索システム。ハロプロのセットリスト・楽曲・イベントを横断的に検索できます。";
const DEFAULT_OG_IMAGE_PATH = "/Tomoko_logo.png";

const normalizeOrigin = (origin: string): string => origin.replace(/\/+$/, "");

const resolveRouteLabel = (
    route: AppRoute,
    routeTitles: Record<string, string>,
): string => {
    const dynamic = routeTitles[buildRouteKey(route)];
    if (dynamic) return dynamic;

    if (route.name === "article") {
        return getArticleBySlug(route.slug)?.title ?? "記事";
    }
    return defaultRouteLabel(route);
};

const resolveRouteDescription = (
    route: AppRoute,
    routeLabel: string,
): string => {
    if (route.name === "home") return DEFAULT_DESCRIPTION;
    if (route.name === "article") {
        return getArticleBySlug(route.slug)?.summary ?? `${routeLabel} の記事ページです。`;
    }
    const configured = (ROUTE_REGISTRY[route.name] as RouteDefinition).description;
    if (configured) return configured;
    if (route.name === "group") return `${routeLabel} のグループ詳細ページです。`;
    return `${routeLabel} の詳細ページです。`;
};

export type PageMeta = {
    title: string;
    description: string;
    canonicalUrl: string;
    robots: string;
    ogType: "website" | "article";
    imageUrl: string;
};

const buildTitleLabel = (route: AppRoute, routeLabel: string): string => {
    const suffix = (ROUTE_REGISTRY[route.name] as RouteDefinition).titleSuffix;
    return suffix ? `${routeLabel} ${suffix}` : routeLabel;
};

export const buildPageMeta = ({
    route,
    routeTitles,
    origin,
}: {
    route: AppRoute;
    routeTitles: Record<string, string>;
    origin: string;
}): PageMeta => {
    const safeOrigin = normalizeOrigin(origin);
    const routeLabel = resolveRouteLabel(route, routeTitles);
    const description = resolveRouteDescription(route, routeLabel);
    const canonicalUrl = `${safeOrigin}${buildPathRoute(route)}`;
    const isAdmin = route.name === "admin";
    const titleLabel = buildTitleLabel(route, routeLabel);
    const title =
        route.name === "home"
            ? DEFAULT_HOME_TITLE
            : `${titleLabel} | ${DEFAULT_SITE_NAME}`;
    const articleImagePath =
        route.name === "article"
            ? getArticleBySlug(route.slug)?.shareImagePath
            : undefined;

    return {
        title,
        description,
        canonicalUrl,
        robots: isAdmin ? "noindex,nofollow,noarchive" : "index,follow",
        imageUrl: `${safeOrigin}${articleImagePath ?? DEFAULT_OG_IMAGE_PATH}`,
        ogType: ROUTE_REGISTRY[route.name].ogType,
    };
};
