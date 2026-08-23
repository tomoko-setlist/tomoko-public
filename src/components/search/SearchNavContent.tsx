import {
    BarChartHorizontalIcon,
    BellIcon,
    CalendarIcon,
    CoffeeIcon,
    EditIcon,
    MailIcon,
    MusicIcon,
    OrbitIcon,
    SetlistIcon,
    SettingsIcon,
    UserIcon,
} from "../ui";


import type { JSX } from "react";

export type SearchNavKey =
    | "home"
    | "explore"
    | "song"
    | "ranking"
    | "calendar"
    | "member"
    | "articles"
    | "releases"
    | "contact"
    | "about"
    | "coffee"
    | "admin";

export type SearchNavState = {
    isSongSearch: boolean;
    isSongRanking: boolean;
    isCalendar?: boolean;
    isMemberSearch: boolean;
    isAbout: boolean;
    isArticles?: boolean;
    isReleases: boolean;
    isContact: boolean;
    isAdmin: boolean;
};

export type SearchNavSection = {
    key: "primary" | "tools" | "support" | "about-site" | "system";
    title: string;
    items: SearchNavKey[];
};

export type SearchNavItemConfig = {
    key: SearchNavKey;
    label: string;
    description: string;
    renderIcon: (className: string) => JSX.Element;
    hasAnnouncementBadge?: boolean;
    isNew?: boolean;
    href?: string;
};

export type SearchNavActionMap = Record<SearchNavKey, () => void>;

const ABOUT_ICON_STYLE = {
    WebkitMaskImage: "url('/icon.svg')",
    WebkitMaskRepeat: "no-repeat",
    WebkitMaskPosition: "center",
    WebkitMaskSize: "contain",
    maskImage: "url('/icon.svg')",
    maskRepeat: "no-repeat",
    maskPosition: "center",
    maskSize: "contain",
} as const;

const SEARCH_NAV_ITEM_CONFIG: Record<SearchNavKey, SearchNavItemConfig> = {
    home: {
        key: "home",
        label: "セトリ検索",
        description: "",
        renderIcon: (className) => <SetlistIcon className={className} />,
    },
    explore: {
        key: "explore",
        label: "関係マップ",
        description: "",
        renderIcon: (className) => <OrbitIcon className={className} />,
    },
    song: {
        key: "song",
        label: "楽曲検索",
        description: "",
        renderIcon: (className) => <MusicIcon className={className} />,
    },
    ranking: {
        key: "ranking",
        label: "歌唱回数ランキング",
        description: "",
        renderIcon: (className) => <BarChartHorizontalIcon className={className} />,
    },
    calendar: {
        key: "calendar",
        label: "カレンダー",
        description: "イベント開催日程",
        renderIcon: (className) => <CalendarIcon className={className} />,
    },
    member: {
        key: "member",
        label: "メンバー検索",
        description: "",
        renderIcon: (className) => <UserIcon className={className} />,
    },
    articles: {
        key: "articles",
        label: "記事",
        description: "",
        renderIcon: (className) => <EditIcon className={className} />,
    },
    releases: {
        key: "releases",
        label: "更新情報",
        description: "お知らせ・データ登録状況",
        renderIcon: (className) => <BellIcon className={className} />,
        hasAnnouncementBadge: true,
    },
    contact: {
        key: "contact",
        label: "お問い合わせ",
        description: "ご意見・ご連絡",
        renderIcon: (className) => <MailIcon className={className} />,
    },
    about: {
        key: "about",
        label: "ToMoKoって？",
        description: "ToMoKoについて",
        renderIcon: (className) => (
            <span
                className={`${className} shrink-0 bg-current`}
                aria-hidden="true"
                style={ABOUT_ICON_STYLE}
            />
        ),
    },
    coffee: {
        key: "coffee",
        label: "投げ銭",
        description: "Buy Me a Coffee",
        renderIcon: (className) => <CoffeeIcon className={className} />,
        href: "https://buymeacoffee.com/hp.setlist",
    },
    admin: {
        key: "admin",
        label: "管理画面",
        description: "",
        renderIcon: (className) => <SettingsIcon className={className} />,
    },
};

const BASE_SEARCH_NAV_SECTIONS: SearchNavSection[] = [
    {
        key: "primary",
        title: "検索",
        items: ["home", "song", "member", "ranking"],
    },
    {
        key: "tools",
        title: "ビュー",
        items: ["explore", "calendar"],
    },
    {
        key: "support",
        title: "情報",
        items: ["releases", "articles"],
    },
    {
        key: "about-site",
        title: "その他",
        items: ["about", "contact", "coffee"],
    },
    {
        key: "system",
        title: "管理",
        items: ["admin"],
    },
];

export function getSearchNavSections(
    showAdmin: boolean,
): SearchNavSection[] {
    return showAdmin
        ? BASE_SEARCH_NAV_SECTIONS
        : BASE_SEARCH_NAV_SECTIONS.filter((section) => section.key !== "system");
}

export function getSearchNavItemConfig(key: SearchNavKey): SearchNavItemConfig {
    return SEARCH_NAV_ITEM_CONFIG[key];
}

export function isSearchNavItemActive(
    key: SearchNavKey,
    state: SearchNavState,
): boolean {
    switch (key) {
        case "home":
            return (
                !state.isSongSearch &&
                !state.isSongRanking &&
                !state.isCalendar &&
                !state.isMemberSearch &&
                !state.isAdmin &&
                !state.isAbout &&
                !state.isArticles &&
                !state.isContact &&
                !state.isReleases
            );
        case "explore":
            return false;
        case "song":
            return state.isSongSearch && !state.isSongRanking && !state.isMemberSearch && !state.isAdmin;
        case "ranking":
            return state.isSongRanking && !state.isMemberSearch && !state.isAdmin;
        case "calendar":
            return Boolean(state.isCalendar);
        case "member":
            return state.isMemberSearch && !state.isAdmin;
        case "articles":
            return Boolean(state.isArticles);
        case "releases":
            return state.isReleases;
        case "contact":
            return state.isContact;
        case "about":
            return state.isAbout;
        case "coffee":
            return false;
        case "admin":
            return state.isAdmin;
        default:
            return false;
    }
}
