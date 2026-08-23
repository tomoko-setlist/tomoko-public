import { useRef, useState } from "react";

import {
    getSearchNavItemConfig,
    getSearchNavSections,
    isSearchNavItemActive,
    type SearchNavActionMap,
    type SearchNavKey,
    type SearchNavState,
} from "./SearchNavContent";

type SearchSidebarProps = {
    isSongSearch: boolean;
    isSongRanking: boolean;
    isCalendar?: boolean;
    isMemberSearch: boolean;
    isAbout: boolean;
    isArticles?: boolean;
    isContact: boolean;
    isReleases: boolean;
    isAdmin: boolean;
    announcementUnreadCount?: number;
    showAdmin?: boolean;
    onOpenHome: () => void;
    onOpenExplore: () => void;
    onOpenSongSearch: () => void;
    onOpenSongRanking: () => void;
    onOpenCalendar?: () => void;
    onOpenMemberSearch: () => void;
    onOpenArticles: () => void;
    onOpenAbout: () => void;
    onOpenContact: () => void;
    onOpenReleases: () => void;
    onOpenAdmin: () => void;
};

export function SearchSidebar({
    isSongSearch,
    isSongRanking,
    isCalendar = false,
    isMemberSearch,
    isAbout,
    isArticles = false,
    isContact,
    isReleases,
    isAdmin,
    announcementUnreadCount = 0,
    showAdmin = true,
    onOpenHome,
    onOpenExplore,
    onOpenSongSearch,
    onOpenSongRanking,
    onOpenCalendar,
    onOpenMemberSearch,
    onOpenArticles,
    onOpenAbout,
    onOpenContact,
    onOpenReleases,
    onOpenAdmin,
}: SearchSidebarProps) {
    const [expanded, setExpanded] = useState(false);
    const collapsed = !expanded;
    const unreadBadgeText =
        announcementUnreadCount > 99 ? "99+" : String(announcementUnreadCount);
    const navSections = getSearchNavSections(showAdmin);
    const navState: SearchNavState = {
        isSongSearch,
        isSongRanking,
        isCalendar,
        isMemberSearch,
        isAbout,
        isArticles,
        isContact,
        isReleases,
        isAdmin,
    };
    const navActions: SearchNavActionMap = {
        home: onOpenHome,
        explore: onOpenExplore,
        song: onOpenSongSearch,
        ranking: onOpenSongRanking,
        calendar: onOpenCalendar ?? (() => undefined),
        member: onOpenMemberSearch,
        articles: onOpenArticles,
        about: onOpenAbout,
        contact: onOpenContact,
        releases: onOpenReleases,
        coffee: () => undefined,
        admin: onOpenAdmin,
    };

    return (
        <aside
            className={`z-40 hidden border-r-2 border-ui-strong bg-ui-surface text-ui-secondary transition-[width,box-shadow] duration-300 ease-out md:fixed md:bottom-0 md:top-12 md:flex md:flex-col ${
                expanded
                    ? "md:w-[220px] shadow-[3px_0_0_0_rgba(31,41,55,0.8)]"
                    : "md:w-16 2xl:w-[220px] 2xl:shadow-[3px_0_0_0_rgba(31,41,55,0.8)]"
            }`}
            onMouseEnter={() => setExpanded(true)}
            onMouseLeave={() => setExpanded(false)}
            onFocusCapture={() => setExpanded(true)}
            onBlurCapture={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) {
                    setExpanded(false);
                }
            }}
        >
            <div className="flex min-h-0 flex-1 flex-col py-2">
                <nav className="min-h-0 flex-1 overflow-y-auto px-2" aria-label="メインメニュー">
                    <div className="space-y-4">
                        {navSections.map((section) => (
                            <section key={section.key}>
                                <p
                                    className={`mb-1 overflow-hidden px-2 text-[10px] font-bold text-ui-disabled transition-opacity duration-200 ${
                                        collapsed
                                            ? "h-0 opacity-0 2xl:h-auto 2xl:opacity-100"
                                            : "h-auto opacity-100"
                                    }`}
                                >
                                    {section.title}
                                </p>
                                <div className="space-y-1">
                                    {section.items.map((itemKey) => (
                                        <SidebarNavButton
                                            key={itemKey}
                                            itemKey={itemKey}
                                            active={isSearchNavItemActive(itemKey, navState)}
                                            collapsed={collapsed}
                                            announcementUnreadCount={announcementUnreadCount}
                                            unreadBadgeText={unreadBadgeText}
                                            onClick={navActions[itemKey]}
                                        />
                                    ))}
                                </div>
                            </section>
                        ))}
                    </div>
                </nav>
            </div>
        </aside>
    );
}

function SidebarNavButton({
    itemKey,
    active,
    collapsed,
    announcementUnreadCount,
    unreadBadgeText,
    onClick,
}: {
    itemKey: SearchNavKey;
    active: boolean;
    collapsed: boolean;
    announcementUnreadCount: number;
    unreadBadgeText: string;
    onClick: () => void;
}) {
    const handledMouseReleaseRef = useRef(false);
    const item = getSearchNavItemConfig(itemKey);
    const showBadge = item.hasAnnouncementBadge && announcementUnreadCount > 0;
    const buttonClass = active
        ? "text-red-700"
        : "text-ui-secondary hover:bg-ui-subtle hover:text-ui-primary";
    const iconClass = active
        ? itemKey === "explore"
            ? "text-red-600"
            : "border-red-600 bg-red-600 text-white"
        : "border-transparent text-current";
    const iconShellClass = itemKey === "explore"
        ? "relative inline-flex h-8 w-8 shrink-0 items-center justify-center transition-colors duration-150"
        : "relative inline-flex h-8 w-8 shrink-0 items-center justify-center border-2 transition-colors duration-150";
    const content = (
        <>
            <span className={`${iconShellClass} ${iconClass}`}>
                {item.renderIcon("h-4 w-4 shrink-0")}
                {showBadge ? (
                    <span
                        aria-label="未確認お知らせ件数"
                        className="absolute -right-2 -top-2 inline-flex min-h-4 min-w-4 items-center justify-center bg-red-600 px-1 text-[9px] font-bold leading-none text-white"
                    >
                        {unreadBadgeText}
                    </span>
                ) : null}
                {item.isNew && collapsed ? (
                    <span className="absolute -right-1 -top-1 inline-flex h-3 min-w-3 items-center justify-center bg-rose-500 px-0.5 text-[7px] font-black leading-none text-white">
                        N
                    </span>
                ) : null}
            </span>
            <span
                className={`overflow-hidden whitespace-nowrap text-left transition-[opacity,width] duration-200 ${
                    collapsed
                        ? "w-0 opacity-0 2xl:w-auto 2xl:opacity-100"
                        : "w-auto opacity-100"
                }`}
            >
                {item.label}
                {item.isNew ? (
                    <span className="ml-1.5 inline-flex h-4 items-center bg-rose-500 px-1 text-[9px] font-black leading-none text-white">
                        NEW
                    </span>
                ) : null}
            </span>
        </>
    );
    const className = `relative flex h-10 w-full items-center rounded-none text-sm font-medium transition-colors duration-150 ${buttonClass} ${
        collapsed
            ? "justify-center px-0 2xl:justify-start 2xl:gap-3 2xl:px-2"
            : "justify-start gap-3 px-2"
    }`;

    if (item.href) {
        return (
            <a
                href={item.href}
                target="_blank"
                rel="noreferrer"
                className={className}
                title={item.label}
                aria-label={collapsed ? item.label : undefined}
            >
                {content}
            </a>
        );
    }

    return (
        <button
            type="button"
            onMouseUp={(event) => {
                if (event.button !== 0) return;
                // The sidebar expands on hover. In Chrome that layout transition can
                // cancel the following click even though the user released over the
                // same button, so commit mouse navigation on release.
                handledMouseReleaseRef.current = true;
                onClick();
            }}
            onClick={(event) => {
                if (event.detail > 0 && handledMouseReleaseRef.current) {
                    handledMouseReleaseRef.current = false;
                    return;
                }
                handledMouseReleaseRef.current = false;
                onClick();
            }}
            className={className}
            title={item.label}
            aria-label={collapsed ? item.label : undefined}
        >
            {content}
        </button>
    );
}
