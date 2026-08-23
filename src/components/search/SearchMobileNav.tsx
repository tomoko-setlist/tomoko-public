import {
    MenuIcon,
    OrbitIcon,
    XIcon,
} from "../ui";
import {
    getSearchNavItemConfig,
    getSearchNavSections,
    isSearchNavItemActive,
    type SearchNavActionMap,
    type SearchNavKey,
    type SearchNavState,
} from "./SearchNavContent";

type SearchMobileNavProps = {
    open: boolean;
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
    onOpen: () => void;
    onClose: () => void;
    onOpenHeaderExplore?: () => void;
    headerExploreLabel?: string;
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

export function SearchMobileNav({
    open,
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
    onOpen,
    onClose,
    onOpenHeaderExplore,
    headerExploreLabel = "関係マップを開く",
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
}: SearchMobileNavProps) {
    const openHeaderExplore = onOpenHeaderExplore ?? onOpenExplore;
    const unreadBadgeText =
        announcementUnreadCount > 99 ? "99+" : String(announcementUnreadCount);
    const navSections = getSearchNavSections(showAdmin);
    const hasNewItem = navSections.some((section) =>
        section.items.some((key) => getSearchNavItemConfig(key).isNew),
    );
    const hasHeaderNotification = hasNewItem || announcementUnreadCount > 0;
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
        <>
            <header className="fixed inset-x-0 top-0 z-40 border-b border-ui-subtle-border bg-ui-surface md:hidden">
                <div className="flex h-12 items-center justify-between px-3">
                    <button
                        type="button"
                        onClick={onOpen}
                        className="relative inline-flex h-9 w-9 items-center justify-center text-ui-secondary hover:bg-ui-subtle"
                        aria-label="メニューを開く"
                        title="メニューを開く"
                    >
                        <MenuIcon className="h-5 w-5" />
                        {hasHeaderNotification ? (
                            <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-rose-500 ring-1 ring-white" />
                        ) : null}
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            onOpenHome();
                            onClose();
                        }}
                        className="inline-flex items-center gap-2"
                        title="トップへ戻る"
                        aria-label="トップへ戻る"
                    >
                        <img
                            src="/Tomoko_logo.png"
                            alt="ToMoKo"
                            className="h-16 w-auto"
                        />
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            openHeaderExplore();
                            onClose();
                        }}
                        className="inline-flex h-9 w-9 items-center justify-center text-ui-secondary hover:bg-ui-subtle focus:outline-none focus:ring-2 focus:ring-rose-300"
                        aria-label={headerExploreLabel}
                        title={headerExploreLabel}
                    >
                        <OrbitIcon className="h-5 w-5" />
                    </button>
                </div>
            </header>

            <div
                className={`fixed inset-0 z-50 bg-black/30 transition-opacity md:hidden ${open ? "opacity-100" : "pointer-events-none opacity-0"}`}
                onClick={onClose}
            />

            <aside
                className={`fixed inset-y-0 left-0 z-50 w-80 max-w-[calc(100vw-24px)] transform border-r border-ui-subtle-border bg-ui-surface transition-transform md:hidden ${
                    open ? "translate-x-0" : "-translate-x-full"
                }`}
            >
                <div className="flex h-full min-h-0 flex-col">
                    <div className="flex h-12 items-center justify-between border-b border-ui-subtle-border px-3">
                        <span className="text-sm font-bold text-ui-secondary">メニュー</span>
                        <button
                            type="button"
                            onClick={onClose}
                            className="inline-flex h-9 w-9 items-center justify-center text-ui-secondary hover:bg-ui-subtle"
                            aria-label="メニューを閉じる"
                            title="メニューを閉じる"
                        >
                            <XIcon className="h-5 w-5" />
                        </button>
                    </div>

                    <nav className="min-h-0 flex-1 overflow-y-auto px-3 py-3" aria-label="メインメニュー">
                        <div className="space-y-4">
                            {navSections.map((section) => (
                                <section key={section.key}>
                                    <p className="mb-1 px-2 text-[10px] font-bold text-ui-disabled">
                                        {section.title}
                                    </p>
                                    <div className="space-y-1">
                                        {section.items.map((itemKey) => (
                                            <MobileNavButton
                                                key={itemKey}
                                                itemKey={itemKey}
                                                active={isSearchNavItemActive(
                                                    itemKey,
                                                    navState,
                                                )}
                                                announcementUnreadCount={
                                                    announcementUnreadCount
                                                }
                                                unreadBadgeText={unreadBadgeText}
                                                onClick={() => {
                                                    navActions[itemKey]();
                                                    onClose();
                                                }}
                                            />
                                        ))}
                                    </div>
                                </section>
                            ))}
                        </div>
                    </nav>
                </div>
            </aside>
        </>
    );
}

function MobileNavButton({
    itemKey,
    active,
    announcementUnreadCount,
    unreadBadgeText,
    onClick,
}: {
    itemKey: SearchNavKey;
    active: boolean;
    announcementUnreadCount: number;
    unreadBadgeText: string;
    onClick: () => void;
}) {
    const item = getSearchNavItemConfig(itemKey);
    const showBadge = item.hasAnnouncementBadge && announcementUnreadCount > 0;
    const buttonClass = active
        ? "-mx-3 w-[calc(100%+1.5rem)] bg-ui-subtle pl-5 pr-2 text-ui-primary before:absolute before:inset-y-0 before:left-0 before:w-1 before:bg-red-600"
        : "w-full px-2 text-ui-secondary hover:bg-ui-subtle hover:text-ui-primary";
    const iconClass = active
        ? "h-4 w-4 shrink-0 text-red-600"
        : "h-4 w-4 shrink-0";
    const content = (
        <>
            <span className="relative inline-flex">
                {item.renderIcon(iconClass)}
                {showBadge ? (
                    <span
                        aria-label="未確認お知らせ件数"
                        className="absolute -right-2 -top-2 inline-flex min-h-4 min-w-4 items-center justify-center bg-red-600 px-1 text-[9px] font-bold leading-none text-white"
                    >
                        {unreadBadgeText}
                    </span>
                ) : null}
            </span>
            <span>
                {item.label}
                {item.isNew ? (
                    <span className="ml-1.5 inline-flex h-4 items-center bg-rose-500 px-1 text-[9px] font-black leading-none text-white">
                        NEW
                    </span>
                ) : null}
            </span>
        </>
    );
    const className = `relative flex h-10 items-center gap-3 text-sm font-medium ${buttonClass}`;

    if (item.href) {
        return (
            <a
                href={item.href}
                target="_blank"
                rel="noreferrer"
                className={className}
                onClick={onClick}
            >
                {content}
            </a>
        );
    }

    return (
        <button
            type="button"
            className={className}
            onClick={onClick}
        >
            {content}
        </button>
    );
}
