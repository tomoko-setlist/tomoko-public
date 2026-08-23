import { useMemo, useState } from "react";

import { DetailPrefectureMap } from "./DetailPrefectureMap";
import { buildPrefectureHeatmapData } from "./prefectureHeatmapModel";
import { RelatedEventStatsLine } from "./RelatedEventStats";
import { summarizeRelatedEvents } from "./relatedEventStatsModel";
import { TagFilterChips } from "./TagFilterChips";
import { formatDateRangeYmd, formatDateYmd, parseTags } from "../../lib/uiFormat";
import { TextField } from "../ui";
import { EVENT_TAG_CHIP_CLASS } from "../ui/eventTagClass";

import type {
    PerformerStageAppearanceRow,
    RelatedEventRow,
} from "../../lib/setlistSearchDb/types";

const EVENTS_PER_PAGE = 20;

type ViewMode = "list" | "map";

const summarizePrefectures = (names: string[], maxVisible = 3): string => {
    if (names.length === 0) return "";
    if (names.length <= maxVisible) return names.join("・");
    return `${names.slice(0, maxVisible).join("・")} ほか${names.length - maxVisible}`;
};

type RelatedEventsSectionProps = {
    entityName: string;
    events: RelatedEventRow[];
    stages: PerformerStageAppearanceRow[];
    onOpenEvent: (eventId: number) => void;
    /** Member panel already has a section header; Group tab uses h2. */
    showTitle?: boolean;
};

export function RelatedEventsSection({
    entityName,
    events,
    stages,
    onOpenEvent,
    showTitle = true,
}: RelatedEventsSectionProps) {
    const [viewMode, setViewMode] = useState<ViewMode>("list");
    const [eventPage, setEventPage] = useState(1);
    const [eventQuery, setEventQuery] = useState("");
    const [selectedTags, setSelectedTags] = useState<string[]>([]);

    const tagOptions = useMemo(() => {
        const unique = new Set<string>();
        events.forEach((row) => {
            parseTags(row.eventTagsJson ?? "[]").forEach((tag) => unique.add(tag));
        });
        return Array.from(unique).sort((a, b) => a.localeCompare(b, "ja"));
    }, [events]);

    const prefecturesByEventId = useMemo(() => {
        const counts = new Map<number, Map<string, number>>();
        stages.forEach((stage) => {
            const prefectureName = stage.prefectureName?.trim();
            if (!prefectureName) return;
            const byPref = counts.get(stage.eventId) ?? new Map<string, number>();
            byPref.set(prefectureName, (byPref.get(prefectureName) ?? 0) + 1);
            counts.set(stage.eventId, byPref);
        });
        const result = new Map<number, string[]>();
        counts.forEach((byPref, eventId) => {
            result.set(
                eventId,
                [...byPref.entries()]
                    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ja"))
                    .map(([name]) => name),
            );
        });
        return result;
    }, [stages]);

    const filteredEvents = useMemo(() => {
        const query = eventQuery.trim().toLowerCase();
        return events.filter((row) => {
            if (selectedTags.length > 0) {
                const tags = parseTags(row.eventTagsJson ?? "[]");
                if (!selectedTags.some((tag) => tags.includes(tag))) return false;
            }
            if (query && !row.eventName.toLowerCase().includes(query)) {
                return false;
            }
            return true;
        });
    }, [eventQuery, events, selectedTags]);

    const filteredEventStats = useMemo(
        () => summarizeRelatedEvents(filteredEvents),
        [filteredEvents],
    );

    const prefectureHeatmap = useMemo(() => {
        const allowedEventIds = new Set(filteredEvents.map((event) => event.eventId));
        const hasFilter = selectedTags.length > 0 || eventQuery.trim().length > 0;
        const scopedStages = hasFilter
            ? stages.filter((stage) => allowedEventIds.has(stage.eventId))
            : stages;
        return buildPrefectureHeatmapData(scopedStages);
    }, [eventQuery, filteredEvents, selectedTags.length, stages]);

    const eventTotalPages = Math.max(
        1,
        Math.ceil(filteredEvents.length / EVENTS_PER_PAGE),
    );
    const clampedEventPage = Math.min(eventPage, eventTotalPages);
    const pagedEvents = filteredEvents.slice(
        (clampedEventPage - 1) * EVENTS_PER_PAGE,
        clampedEventPage * EVENTS_PER_PAGE,
    );

    const resetPage = () => setEventPage(1);
    const canShowMap = prefectureHeatmap.sortedPrefectures.length > 0;
    const activeView: ViewMode = viewMode === "map" && canShowMap ? "map" : "list";

    return (
        <section>
            <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                {showTitle ? (
                    <h2 className="text-base font-semibold text-ui-primary">参加イベント</h2>
                ) : (
                    <span className="sr-only">参加イベント</span>
                )}
                <RelatedEventStatsLine stats={filteredEventStats} />
            </div>

            <div className="mb-3 space-y-2">
                <div>
                    <p className="mb-1 text-[10px] font-bold tracking-[0.08em] text-ui-muted-text">
                        イベント分類
                    </p>
                    {tagOptions.length > 0 ? (
                        <TagFilterChips
                            options={tagOptions}
                            selected={selectedTags}
                            onChange={(next) => {
                                setSelectedTags(next);
                                resetPage();
                            }}
                            className="text-xs text-ui-secondary"
                        />
                    ) : (
                        <p className="text-[11px] text-ui-disabled">分類タグなし</p>
                    )}
                </div>
                <TextField
                    type="search"
                    value={eventQuery}
                    onChange={(event) => {
                        setEventQuery(event.target.value);
                        resetPage();
                    }}
                    placeholder="イベント名で絞り込み"
                    aria-label="イベント名で絞り込み"
                />
            </div>

            <div
                className="mb-3 inline-flex border border-ui-strong"
                role="tablist"
                aria-label="表示切替"
            >
                <button
                    type="button"
                    role="tab"
                    aria-selected={activeView === "list"}
                    className={`px-3 py-1 text-xs font-bold ${
                        activeView === "list"
                            ? "bg-gray-900 text-white"
                            : "bg-ui-surface text-ui-secondary hover:bg-ui-muted"
                    }`}
                    onClick={() => setViewMode("list")}
                >
                    一覧
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={activeView === "map"}
                    disabled={!canShowMap}
                    className={`border-l border-ui-strong px-3 py-1 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-40 ${
                        activeView === "map"
                            ? "bg-gray-900 text-white"
                            : "bg-ui-surface text-ui-secondary hover:bg-ui-muted"
                    }`}
                    onClick={() => setViewMode("map")}
                >
                    地図
                </button>
            </div>

            {activeView === "list" ? (
                <div className="space-y-2" role="tabpanel">
                    <div className="divide-y divide-ui-default border-y border-ui-default">
                        {pagedEvents.length === 0 ? (
                            <p className="px-1 py-3 text-xs text-ui-muted-text">
                                条件に一致するイベントはありません
                            </p>
                        ) : (
                            pagedEvents.map((eventRow) => {
                                const eventTags = parseTags(eventRow.eventTagsJson ?? "[]");
                                const prefectures =
                                    prefecturesByEventId.get(eventRow.eventId) ?? [];
                                const placeLabel = summarizePrefectures(prefectures, 2);
                                const dateLabel = formatDateRangeYmd(
                                    eventRow.earliestDate,
                                    eventRow.latestDate,
                                );
                                const resolvedDate =
                                    dateLabel !== "-"
                                        ? dateLabel
                                        : formatDateYmd(
                                              eventRow.earliestDate ?? eventRow.latestDate,
                                          );
                                return (
                                    <div key={eventRow.eventId} className="px-1 py-1">
                                        <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] leading-tight text-ui-muted-text">
                                            {eventTags.length > 0 ? (
                                                <span className="inline-flex flex-wrap gap-0.5">
                                                    {eventTags.map((tag) => (
                                                        <span
                                                            key={`${eventRow.eventId}-${tag}`}
                                                            className={EVENT_TAG_CHIP_CLASS}
                                                        >
                                                            {tag}
                                                        </span>
                                                    ))}
                                                </span>
                                            ) : (
                                                <span className="font-semibold text-ui-disabled">
                                                    分類なし
                                                </span>
                                            )}
                                            <span className="shrink-0 font-mono tabular-nums text-ui-secondary">
                                                {resolvedDate}
                                            </span>
                                            {placeLabel ? (
                                                <span
                                                    className="min-w-0"
                                                    title={prefectures.join("・")}
                                                >
                                                    {placeLabel}
                                                </span>
                                            ) : null}
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => onOpenEvent(eventRow.eventId)}
                                            className="mt-0.5 block w-full text-left text-[11px] font-semibold leading-snug text-ui-link hover:underline"
                                        >
                                            {eventRow.eventName}
                                        </button>
                                    </div>
                                );
                            })
                        )}
                    </div>

                    {eventTotalPages > 1 ? (
                        <div className="flex items-center justify-end gap-2 text-xs">
                            <button
                                type="button"
                                onClick={() =>
                                    setEventPage((current) => Math.max(1, current - 1))
                                }
                                disabled={clampedEventPage <= 1}
                                className="rounded-none border border-ui-strong px-2 py-0.5 disabled:opacity-40"
                            >
                                前へ
                            </button>
                            <span className="text-ui-secondary">
                                {clampedEventPage} / {eventTotalPages}
                            </span>
                            <button
                                type="button"
                                onClick={() =>
                                    setEventPage((current) =>
                                        Math.min(eventTotalPages, current + 1),
                                    )
                                }
                                disabled={clampedEventPage >= eventTotalPages}
                                className="rounded-none border border-ui-strong px-2 py-0.5 disabled:opacity-40"
                            >
                                次へ
                            </button>
                        </div>
                    ) : null}
                </div>
            ) : (
                <div role="tabpanel">
                    <DetailPrefectureMap
                        title={entityName}
                        subtitle="都道府県別出演回数"
                        rows={prefectureHeatmap.sortedPrefectures}
                        events={prefectureHeatmap.representativeEvents}
                        onOpenEvent={onOpenEvent}
                        maxEvents={5}
                    />
                </div>
            )}
        </section>
    );
}
