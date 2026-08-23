import { lazy, Suspense, useState } from "react";

import { normalizePageSize } from "../../lib/constants/searchDefaults";
import { formatDateYmd } from "../../lib/uiFormat";
import { SearchPagination } from "../search/SearchPagination";
import { SearchResultsHeaderControls } from "../search/SearchResultsHeaderControls";
import { SearchSortableHeader } from "../search/SearchSortableHeader";
import {
    LoadingMessage,
    MusicIcon,
    normalizeTextSizeLevel,
    PlayIcon,
    type TextSizeLevel,
} from "../ui";

import type { SetlistSearchDb, SongSearchResponse } from "../../lib/setlistSearchDb/types";

const SongSearchMediaDialog = lazy(() =>
    import("./SongSearchMediaDialog").then((module) => ({
        default: module.SongSearchMediaDialog,
    })),
);

type SongSortBy =
    | "song"
    | "artist"
    | "lyricist"
    | "composer"
    | "arranger"
    | "versionKind"
    | "duration"
    | "releaseDate"
    | "date";

type SongResultViewMode = "table" | "card";

type SongMediaTarget = {
    songId: number;
    songName: string;
    mode: "listen" | "watch";
};

type SongSearchResultsSectionProps = {
    db: SetlistSearchDb | null;
    resultUnit: "song" | "version";
    result: SongSearchResponse;
    sortBy: SongSortBy;
    sortOrder: "asc" | "desc";
    viewMode: SongResultViewMode;
    setViewMode: (mode: SongResultViewMode) => void;
    handleSort: (sortBy: SongSortBy, sortOrder: "asc" | "desc") => void;
    handleSortChange: (sortBy: SongSortBy) => void;
    loading: boolean;
    error: string;
    dateRangeError: string;
    onOpenSong: (songId: number) => void;
    onOpenArtist: (artistId: number) => void;
    onOpenAlbum: (albumId: number) => void;
    onOpenCreator?: (creatorId: number) => void;
    page: number;
    pageSize: number;
    pageInput: string;
    setPageInput: (value: string) => void;
    setPage: (value: number) => void;
    setPageSize: (value: number) => void;
    setShowAdvanced: (value: boolean) => void;
};

export function SongSearchResultsSection({
    db,
    resultUnit,
    result,
    sortBy,
    sortOrder,
    viewMode,
    setViewMode,
    handleSort,
    handleSortChange,
    loading,
    error,
    dateRangeError,
    onOpenSong,
    onOpenArtist,
    onOpenAlbum,
    onOpenCreator,
    page,
    pageSize,
    pageInput,
    setPageInput,
    setPage,
    setPageSize,
    setShowAdvanced,
}: SongSearchResultsSectionProps) {
    const [mediaTarget, setMediaTarget] = useState<SongMediaTarget | null>(null);
    const [textSize, setTextSize] = useState<TextSizeLevel>(() => {
        try {
            return normalizeTextSizeLevel(
                sessionStorage.getItem("tomoko-song-search-text-size") ?? "small",
            );
        } catch {
            return "small";
        }
    });
    const sortOptions: Array<{ value: SongSortBy; label: string }> = [
        { value: "song", label: resultUnit === "version" ? "バージョン名" : "楽曲名" },
        { value: "artist", label: "アーティスト" },
        { value: "lyricist", label: "作詞" },
        { value: "composer", label: "作曲" },
        { value: "arranger", label: "編曲" },
        ...(resultUnit === "version"
            ? ([
                  { value: "versionKind", label: "バージョンカテゴリ" },
                  { value: "duration", label: "収録時間" },
              ] satisfies Array<{ value: SongSortBy; label: string }>)
            : []),
        { value: "releaseDate", label: "発売日" },
        { value: "date", label: "最終歌唱日" },
    ];

    const renderAlbumLinks = (row: SongSearchResponse["rows"][number]) => {
        const entries = Array.isArray(row.albumEntries) ? row.albumEntries : [];
        if (entries.length > 0) {
            return entries.map((entry, index) => (
                <span key={`${row.songId}-album-${entry.albumId}-${index}`}>
                    {index > 0 ? " / " : ""}
                    <button
                        type="button"
                        className="text-left text-ui-link hover:underline"
                        onClick={() => onOpenAlbum(entry.albumId)}
                    >
                        {entry.albumName}
                    </button>
                </span>
            ));
        }
        if (row.albumNames && row.firstAlbumId) {
            return (
                <button
                    type="button"
                    className="text-left text-ui-link hover:underline"
                    onClick={() => onOpenAlbum(row.firstAlbumId!)}
                >
                    {row.albumNames}
                </button>
            );
        }
        return row.albumNames || "-";
    };

    const renderCreatorValue = (
        name: string | null,
        id: number | null | undefined,
    ) => {
        if (id !== null && id !== undefined && name && onOpenCreator) {
            return (
                <button
                    type="button"
                    className="text-left text-ui-link hover:underline"
                    onClick={() => onOpenCreator(id)}
                >
                    {name}
                </button>
            );
        }
        return name || "-";
    };
    const handleTextSizeChange = (next: TextSizeLevel) => {
        setTextSize(next);
        try {
            sessionStorage.setItem("tomoko-song-search-text-size", next);
        } catch {
            // no-op
        }
    };
    const textSizeClass: Record<TextSizeLevel, string> = {
        tiny: "text-[10px]",
        compact: "text-[11px]",
        small: "text-xs",
        standard: "text-sm",
        large: "text-base",
        xlarge: "text-lg",
    };
    const songTitleClass: Record<TextSizeLevel, string> = {
        tiny: "text-xs",
        compact: "text-sm",
        small: "text-[15px]",
        standard: "text-[17px]",
        large: "text-lg",
        xlarge: "text-xl",
    };
    const artistTextClass: Record<TextSizeLevel, string> = {
        tiny: "text-[10px]",
        compact: "text-[11px]",
        small: "text-xs",
        standard: "text-[12px]",
        large: "text-sm",
        xlarge: "text-base",
    };

    return (
        <>
        <section className="ui-panel p-3 md:p-4">
            <SearchResultsHeaderControls
                total={result.total}
                unitLabel={resultUnit === "version" ? "バージョン" : "楽曲"}
                sortBy={sortBy}
                sortOrder={sortOrder}
                sortOptions={sortOptions}
                viewMode={viewMode}
                onSortByChange={(nextSortBy) =>
                    handleSort(nextSortBy as SongSortBy, sortOrder)
                }
                onSortOrderChange={(nextSortOrder) =>
                    handleSort(sortBy, nextSortOrder)
                }
                onViewModeChange={setViewMode}
                showDesktopSortWhenCard={true}
                tableDensity={textSize}
                onTableDensityChange={handleTextSizeChange}
            />

            {loading ? (
                <div className="mb-3">
                    <LoadingMessage label="検索中…" size="sm" />
                </div>
            ) : null}

            {dateRangeError ? (
                <p className="mb-3 text-sm text-red-600">{dateRangeError}</p>
            ) : null}
            {error ? <p className="text-sm text-red-600">{error}</p> : null}

            {!error ? (
                <div>
                    <div
                        className={`${
                            viewMode === "table"
                                ? "divide-y divide-ui-default border-y border-ui-default md:hidden"
                                : "divide-y divide-ui-default border-y border-ui-default md:grid md:grid-cols-2 md:gap-3 md:divide-y-0 md:border-y-0"
                        } ${textSizeClass[textSize]}`}
                    >
                        {result.rows.map((row) => (
                            <article
                                key={row.songVersionId ?? row.songId}
                                className="space-y-1.5 rounded-none bg-ui-surface px-0 pb-0 pt-2 md:rounded-none md:!border md:!border-ui-default md:bg-ui-surface md:px-3 md:pb-0 md:pt-3"
                            >
                                <div className="flex items-start justify-between gap-1.5">
                                    <div className="min-w-0 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                                        <button
                                            type="button"
                                            onClick={() => onOpenSong(row.songId)}
                                            className={`text-left font-bold leading-tight text-ui-link underline-offset-2 hover:underline ${songTitleClass[textSize]}`}
                                        >
                                            {resultUnit === "version" ? row.versionName || row.songName : row.songName}
                                        </button>
                                        {resultUnit === "version" && row.versionName !== row.songName ? (
                                            <span className="text-xs text-ui-muted-text">原曲: {row.songName}</span>
                                        ) : null}
                                        <span className="text-xs text-ui-disabled">/</span>
                                        <button
                                            type="button"
                                            onClick={() => onOpenArtist(row.artistId)}
                                            className={`text-left font-semibold text-ui-link hover:underline ${artistTextClass[textSize]}`}
                                        >
                                            {row.artistName}
                                        </button>
                                    </div>
                                    {row.hasVideo || row.hasStreaming ? (
                                        <div className="flex shrink-0 items-center gap-1.5">
                                            {row.hasVideo ? (
                                                <button
                                                    type="button"
                                                    disabled={!db}
                                                    onClick={() => setMediaTarget({
                                                        songId: row.songId,
                                                        songName: row.songName,
                                                        mode: "watch",
                                                    })}
                                                    className="inline-flex h-6 w-6 items-center justify-center border border-red-700 bg-red-600 text-white shadow-[1px_1px_0_rgba(127,29,29,0.5)] hover:bg-red-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700 disabled:cursor-not-allowed disabled:opacity-40"
                                                    aria-label={`${row.songName}の動画を開く`}
                                                    title="公式MV・ライブ映像を開く"
                                                >
                                                    <PlayIcon className="h-3.5 w-3.5" />
                                                </button>
                                            ) : null}
                                            {row.hasStreaming ? (
                                                <button
                                                    type="button"
                                                    disabled={!db}
                                                    onClick={() => setMediaTarget({
                                                        songId: row.songId,
                                                        songName: row.songName,
                                                        mode: "listen",
                                                    })}
                                                    className="inline-flex h-6 w-6 items-center justify-center border border-ui-strong bg-ui-surface text-ui-secondary shadow-[1px_1px_0_rgba(31,41,55,0.55)] hover:bg-ui-subtle focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gray-800 disabled:cursor-not-allowed disabled:opacity-40"
                                                    aria-label={`${row.songName}のサブスクを開く`}
                                                    title="音楽配信サービスを開く"
                                                >
                                                    <MusicIcon className="h-3.5 w-3.5" />
                                                </button>
                                            ) : null}
                                        </div>
                                    ) : null}
                                </div>

                                <div className="space-y-1 leading-4 text-ui-secondary">
                                    <div className="flex flex-wrap items-start gap-x-3 gap-y-0.5">
                                        <span className="inline-flex items-center gap-1">
                                            <span className="font-semibold text-ui-secondary">作詞</span>
                                            {renderCreatorValue(row.lyricistName, row.lyricistId)}
                                        </span>
                                        <span className="inline-flex items-center gap-1">
                                            <span className="font-semibold text-ui-secondary">作曲</span>
                                            {renderCreatorValue(row.composerName, row.composerId)}
                                        </span>
                                        <span className="inline-flex items-center gap-1">
                                            <span className="font-semibold text-ui-secondary">編曲</span>
                                            {renderCreatorValue(row.arrangerName, row.arrangerId)}
                                        </span>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-dashed border-ui-default bg-ui-muted px-2 py-1">
                                        <span className="whitespace-nowrap">
                                            <span className="mr-1 font-semibold text-ui-secondary">発売日</span>
                                            {formatDateYmd(row.releaseDate)}
                                        </span>
                                        <span className="whitespace-nowrap">
                                            <span className="mr-1 font-semibold text-ui-secondary">最終歌唱日</span>
                                            {formatDateYmd(row.lastPerformedDate)}
                                        </span>
                                        <span className="min-w-0">
                                            <span className="mr-1 font-semibold text-ui-secondary">アルバム</span>
                                            {renderAlbumLinks(row)}
                                        </span>
                                    </div>
                                </div>
                            </article>
                        ))}
                    </div>

                    <div
                        className={`${viewMode === "table" ? "hidden overflow-x-auto md:block" : "hidden"}`}
                    >
                        <table className={`w-full ${textSizeClass[textSize]}`}>
                            <thead className="border-b border-ui-subtle-border bg-red-600 text-xs text-white">
                                <tr>
                                    <th className="px-3 py-2 text-left text-xs font-semibold tracking-wider text-white whitespace-nowrap">
                                        メディア
                                    </th>
                                    <SearchSortableHeader
                                        label={resultUnit === "version" ? "バージョン名" : "楽曲名"}
                                        sortable
                                        active={sortBy === "song"}
                                        sortOrder={sortOrder}
                                        onSort={() => handleSortChange("song")}
                                        thClassName="px-2 py-2 text-left text-xs font-semibold tracking-wider text-white whitespace-nowrap"
                                        buttonClassName="inline-flex items-center gap-1"
                                        activeIconClassName="text-white"
                                        inactiveIconClassName="text-white/70"
                                    />
                                    <SearchSortableHeader
                                        label="アーティスト"
                                        sortable
                                        active={sortBy === "artist"}
                                        sortOrder={sortOrder}
                                        onSort={() => handleSortChange("artist")}
                                        thClassName="px-2 py-2 text-left text-xs font-semibold tracking-wider text-white whitespace-nowrap"
                                        buttonClassName="inline-flex items-center gap-1"
                                        activeIconClassName="text-white"
                                        inactiveIconClassName="text-white/70"
                                    />
                                    <SearchSortableHeader
                                        label="作詞"
                                        sortable
                                        active={sortBy === "lyricist"}
                                        sortOrder={sortOrder}
                                        onSort={() => handleSortChange("lyricist")}
                                        thClassName="px-2 py-2 text-left text-xs font-semibold tracking-wider text-white whitespace-nowrap"
                                        buttonClassName="inline-flex items-center gap-1"
                                        activeIconClassName="text-white"
                                        inactiveIconClassName="text-white/70"
                                    />
                                    <SearchSortableHeader
                                        label="作曲"
                                        sortable
                                        active={sortBy === "composer"}
                                        sortOrder={sortOrder}
                                        onSort={() => handleSortChange("composer")}
                                        thClassName="px-2 py-2 text-left text-xs font-semibold tracking-wider text-white whitespace-nowrap"
                                        buttonClassName="inline-flex items-center gap-1"
                                        activeIconClassName="text-white"
                                        inactiveIconClassName="text-white/70"
                                    />
                                    <SearchSortableHeader
                                        label="編曲"
                                        sortable
                                        active={sortBy === "arranger"}
                                        sortOrder={sortOrder}
                                        onSort={() => handleSortChange("arranger")}
                                        thClassName="px-2 py-2 text-left text-xs font-semibold tracking-wider text-white whitespace-nowrap"
                                        buttonClassName="inline-flex items-center gap-1"
                                        activeIconClassName="text-white"
                                        inactiveIconClassName="text-white/70"
                                    />
                                    <th className="px-2 py-2 text-left whitespace-nowrap">アルバム</th>
                                    <SearchSortableHeader
                                        label="発売日"
                                        sortable
                                        active={sortBy === "releaseDate"}
                                        sortOrder={sortOrder}
                                        onSort={() => handleSortChange("releaseDate")}
                                        thClassName="px-2 py-2 text-left text-xs font-semibold tracking-wider text-white whitespace-nowrap"
                                        buttonClassName="inline-flex items-center gap-1"
                                        activeIconClassName="text-white"
                                        inactiveIconClassName="text-white/70"
                                    />
                                    <SearchSortableHeader
                                        label="最終歌唱日"
                                        sortable
                                        active={sortBy === "date"}
                                        sortOrder={sortOrder}
                                        onSort={() => handleSortChange("date")}
                                        thClassName="px-2 py-2 text-left text-xs font-semibold tracking-wider text-white whitespace-nowrap"
                                        buttonClassName="inline-flex items-center gap-1"
                                        activeIconClassName="text-white"
                                        inactiveIconClassName="text-white/70"
                                    />
                                </tr>
                            </thead>
                            <tbody>
                                {result.rows.map((row, index) => (
                                    <tr
                                        key={row.songVersionId ?? row.songId}
                                        className={`border-b border-ui-subtle-border ${index % 2 === 0 ? "bg-ui-surface" : "bg-ui-muted"} hover:bg-ui-subtle`}
                                    >
                                        <td className="px-3 py-2.5">
                                            {row.hasVideo || row.hasStreaming ? (
                                                <div className="flex flex-nowrap items-center gap-1.5">
                                                    {row.hasVideo ? (
                                                        <button
                                                            type="button"
                                                            disabled={!db}
                                                            onClick={() => setMediaTarget({
                                                                songId: row.songId,
                                                                songName: row.songName,
                                                                mode: "watch",
                                                            })}
                                                            className="inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center bg-red-600 text-white shadow-[1px_1px_0_rgba(127,29,29,0.5)] hover:bg-red-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-red-700 disabled:cursor-not-allowed disabled:opacity-40"
                                                            aria-label={`${row.songName}の動画をテーブルから開く`}
                                                            title="公式MV・ライブ映像を開く"
                                                        >
                                                            <PlayIcon className="h-3 w-3" />
                                                        </button>
                                                    ) : null}
                                                    {row.hasStreaming ? (
                                                        <button
                                                            type="button"
                                                            disabled={!db}
                                                            onClick={() => setMediaTarget({
                                                                songId: row.songId,
                                                                songName: row.songName,
                                                                mode: "listen",
                                                            })}
                                                            className="inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center border border-ui-strong bg-ui-surface text-ui-secondary shadow-[1px_1px_0_rgba(31,41,55,0.55)] hover:bg-ui-subtle focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-gray-800 disabled:cursor-not-allowed disabled:opacity-40"
                                                            aria-label={`${row.songName}のサブスクをテーブルから開く`}
                                                            title="音楽配信サービスを開く"
                                                        >
                                                            <MusicIcon className="h-3 w-3" />
                                                        </button>
                                                    ) : null}
                                                </div>
                                            ) : null}
                                        </td>
                                        <td className="px-2 py-2.5">
                                            <button
                                                type="button"
                                                onClick={() => onOpenSong(row.songId)}
                                                className="text-left text-ui-link hover:underline"
                                            >
                                                {resultUnit === "version" ? row.versionName || row.songName : row.songName}
                                            </button>
                                            {resultUnit === "version" && row.versionName !== row.songName ? (
                                                <div className="mt-0.5 text-[10px] text-ui-muted-text">原曲: {row.songName}</div>
                                            ) : null}
                                        </td>
                                        <td className="px-2 py-2.5">
                                            <button
                                                type="button"
                                                onClick={() => onOpenArtist(row.artistId)}
                                                className="text-left text-ui-link hover:underline"
                                            >
                                                {row.artistName}
                                            </button>
                                        </td>
                                        <td className="px-2 py-2.5">
                                            {row.lyricistId !== null &&
                                            row.lyricistId !== undefined &&
                                            row.lyricistName &&
                                            onOpenCreator ? (
                                                <button
                                                    type="button"
                                                    className="text-left text-ui-link hover:underline"
                                                    onClick={() => {
                                                        if (
                                                            row.lyricistId === null ||
                                                            row.lyricistId === undefined
                                                        ) {
                                                            return;
                                                        }
                                                        onOpenCreator(row.lyricistId);
                                                    }}
                                                >
                                                    {row.lyricistName}
                                                </button>
                                            ) : (
                                                row.lyricistName || "-"
                                            )}
                                        </td>
                                        <td className="px-2 py-2.5">
                                            {row.composerId !== null &&
                                            row.composerId !== undefined &&
                                            row.composerName &&
                                            onOpenCreator ? (
                                                <button
                                                    type="button"
                                                    className="text-left text-ui-link hover:underline"
                                                    onClick={() => {
                                                        if (
                                                            row.composerId === null ||
                                                            row.composerId === undefined
                                                        ) {
                                                            return;
                                                        }
                                                        onOpenCreator(row.composerId);
                                                    }}
                                                >
                                                    {row.composerName}
                                                </button>
                                            ) : (
                                                row.composerName || "-"
                                            )}
                                        </td>
                                        <td className="px-2 py-2.5">
                                            {row.arrangerId !== null &&
                                            row.arrangerId !== undefined &&
                                            row.arrangerName &&
                                            onOpenCreator ? (
                                                <button
                                                    type="button"
                                                    className="text-left text-ui-link hover:underline"
                                                    onClick={() => {
                                                        if (
                                                            row.arrangerId === null ||
                                                            row.arrangerId === undefined
                                                        ) {
                                                            return;
                                                        }
                                                        onOpenCreator(row.arrangerId);
                                                    }}
                                                >
                                                    {row.arrangerName}
                                                </button>
                                            ) : (
                                                row.arrangerName || "-"
                                            )}
                                        </td>
                                        <td className="px-2 py-2.5">
                                            {renderAlbumLinks(row)}
                                        </td>
                                        <td className="px-2 py-2.5">
                                            {formatDateYmd(row.releaseDate)}
                                        </td>
                                        <td className="px-2 py-2.5">
                                            {formatDateYmd(row.lastPerformedDate)}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            ) : null}

            {!loading && !error && result.rows.length === 0 ? (
                <p className="mt-3 text-sm text-ui-muted-text">検索結果がありません。</p>
            ) : null}

            <SearchPagination
                page={page}
                totalPages={result.totalPages}
                pageSize={pageSize}
                pageInput={pageInput}
                setPageInput={setPageInput}
                onGoToPage={(nextPage) => {
                    const clamped = Math.min(Math.max(1, nextPage), result.totalPages);
                    setPage(clamped);
                    setPageInput(String(clamped));
                    setShowAdvanced(false);
                }}
                onPageSizeChange={(nextPageSize) => {
                    const normalized = normalizePageSize(nextPageSize);
                    const currentOffset = (page - 1) * pageSize;
                    const recalculatedPage = Math.floor(currentOffset / normalized) + 1;
                    const nextTotalPages = Math.max(
                        1,
                        Math.ceil((result.total || 0) / normalized),
                    );
                    const clampedPage = Math.min(recalculatedPage, nextTotalPages);
                    setPageSize(normalized);
                    setPage(clampedPage);
                    setPageInput(String(clampedPage));
                    setShowAdvanced(false);
                }}
                className="mt-4 overflow-x-auto"
            />
        </section>
        {db && mediaTarget ? (
            <Suspense
                fallback={(
                    <div className="fixed inset-0 z-[80] grid place-items-center bg-slate-950/55 p-4">
                        <div className="border-2 border-ui-strong bg-ui-surface p-5 shadow-xl">
                            <LoadingMessage label="映像・配信画面を準備中…" />
                        </div>
                    </div>
                )}
            >
                <SongSearchMediaDialog
                    key={`${mediaTarget.songId}-${mediaTarget.mode}`}
                    db={db}
                    songId={mediaTarget.songId}
                    songName={mediaTarget.songName}
                    mode={mediaTarget.mode}
                    onClose={() => setMediaTarget(null)}
                />
            </Suspense>
        ) : null}
        </>
    );
}
