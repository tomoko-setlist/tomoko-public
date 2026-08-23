import type { AppRoute } from "./appRoute";
import type { DbLoadTarget } from "./setlistSearchDb/types";

export type RouteName = AppRoute["name"];
export type RouteParameter = "none" | "id" | "slug";
export type RouteNavigationRole = "search" | "detail" | "standalone";

export type RouteDefinition = {
    /** URL segment without the leading slash. */
    path: string;
    parameter: RouteParameter;
    label: string;
    navigation: RouteNavigationRole;
    dbLoadTarget: DbLoadTarget;
    ogType: "website" | "article";
    description?: string;
    titleSuffix?: string;
};

export const ROUTE_REGISTRY = {
    home: {
        path: "",
        parameter: "none",
        label: "セトリ検索",
        navigation: "search",
        dbLoadTarget: "core",
        ogType: "website",
    },
    about: {
        path: "about",
        parameter: "none",
        label: "ToMoKoって？",
        navigation: "standalone",
        dbLoadTarget: "none",
        ogType: "website",
        description: "ToMoKoについて、著作情報と免責事項をまとめています。",
    },
    contact: {
        path: "contact",
        parameter: "none",
        label: "お問い合わせ",
        navigation: "search",
        dbLoadTarget: "none",
        ogType: "website",
        description: "ToMoKoへのお問い合わせ、データ誤り、不足情報、要望をお送りいただけます。",
    },
    articles: {
        path: "articles",
        parameter: "none",
        label: "記事",
        navigation: "search",
        dbLoadTarget: "none",
        ogType: "website",
        description: "ToMoKoからのお知らせ、運営の話、読み物をまとめています。",
    },
    releases: {
        path: "releases",
        parameter: "none",
        label: "更新情報",
        navigation: "search",
        dbLoadTarget: "none",
        ogType: "website",
        description: "ToMoKoの登録データ、お知らせ、更新履歴を確認できます。",
    },
    "song-search": {
        path: "song-search",
        parameter: "none",
        label: "楽曲検索",
        navigation: "search",
        dbLoadTarget: "detail",
        ogType: "website",
        description: "ハロプロの楽曲をタイトル・アーティスト・クレジットで検索できます。",
    },
    "song-ranking": {
        path: "song-ranking",
        parameter: "none",
        label: "歌唱回数ランキング",
        navigation: "search",
        dbLoadTarget: "detail",
        ogType: "website",
        description: "ハロプロ楽曲の歌唱回数ランキングを確認できます。",
    },
    calendar: {
        path: "calendar",
        parameter: "none",
        label: "カレンダー",
        navigation: "search",
        dbLoadTarget: "core",
        ogType: "website",
        description: "ハロプロのイベント開催日程をカレンダーで確認できます。",
    },
    explore: {
        path: "explore",
        parameter: "none",
        label: "関係マップ",
        navigation: "search",
        dbLoadTarget: "explore",
        ogType: "website",
        description: "人、グループ、楽曲、イベント、公演の関係を、視点を切り替えながら探索できます。",
    },
    admin: {
        path: "admin",
        parameter: "none",
        label: "管理画面",
        navigation: "standalone",
        dbLoadTarget: "none",
        ogType: "article",
        description: "管理者向け編集ページです。",
    },
    "member-search": {
        path: "member-search",
        parameter: "none",
        label: "メンバー検索",
        navigation: "search",
        dbLoadTarget: "full",
        ogType: "website",
        description: "ハロプロのメンバーをかな・所属状態・プロフィール情報で検索できます。",
    },
    article: {
        path: "articles",
        parameter: "slug",
        label: "記事",
        navigation: "detail",
        dbLoadTarget: "none",
        ogType: "article",
    },
    release: {
        path: "release",
        parameter: "id",
        label: "更新情報",
        navigation: "detail",
        dbLoadTarget: "none",
        ogType: "article",
    },
    event: {
        path: "event",
        parameter: "id",
        label: "イベント",
        navigation: "detail",
        dbLoadTarget: "detail",
        ogType: "article",
    },
    stage: {
        path: "stage",
        parameter: "id",
        label: "ステージ",
        navigation: "detail",
        dbLoadTarget: "detail",
        ogType: "article",
    },
    venue: {
        path: "venue",
        parameter: "id",
        label: "会場",
        navigation: "detail",
        dbLoadTarget: "detail",
        ogType: "article",
    },
    artist: {
        path: "artist",
        parameter: "id",
        label: "アーティスト",
        navigation: "detail",
        dbLoadTarget: "detail",
        ogType: "article",
    },
    member: {
        path: "member",
        parameter: "id",
        label: "メンバー",
        navigation: "detail",
        dbLoadTarget: "full",
        ogType: "article",
    },
    group: {
        path: "group",
        parameter: "id",
        label: "グループ",
        navigation: "detail",
        dbLoadTarget: "full",
        ogType: "article",
        titleSuffix: "グループ詳細",
    },
    creator: {
        path: "creator",
        parameter: "id",
        label: "クリエイター",
        navigation: "detail",
        dbLoadTarget: "detail",
        ogType: "article",
    },
    song: {
        path: "song",
        parameter: "id",
        label: "楽曲",
        navigation: "detail",
        dbLoadTarget: "detail",
        ogType: "article",
    },
    album: {
        path: "album",
        parameter: "id",
        label: "アルバム",
        navigation: "detail",
        dbLoadTarget: "detail",
        ogType: "article",
    },
} as const satisfies Record<RouteName, RouteDefinition>;

export const isRouteName = (value: string): value is RouteName =>
    Object.prototype.hasOwnProperty.call(ROUTE_REGISTRY, value);

export const defaultRouteLabel = (route: AppRoute): string => {
    const label = ROUTE_REGISTRY[route.name].label;
    return "id" in route ? `${label} #${route.id}` : label;
};
