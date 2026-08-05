import { useEffect, useId, useRef, useState } from "react";

import {
    DEFORMED_JAPAN_PREFECTURES,
    DEFORMED_JAPAN_VIEW_BOX,
} from "../../lib/deformedJapanPrefectureMap";
import { LinkTextButton } from "../ui";

const fillFor = (value: number, max: number, active: boolean): string => {
    if (value <= 0 || max <= 0) return active ? "#94a3b8" : "#e2e8f0";
    const strength = Math.sqrt(value / max);
    if (active) {
        const lightness = 78 - strength * 46;
        return `hsl(0 78% ${lightness}%)`;
    }
    const lightness = 92 - strength * 42;
    return `hsl(0 62% ${lightness}%)`;
};

export type DetailPrefectureMapEvent = {
    eventId: number;
    eventName: string;
    dateLabel: string;
    countByPrefecture: Record<string, number>;
    count: number;
};

export type DetailPrefectureMapProps = {
    title: string;
    subtitle?: string;
    countUnit?: string;
    rows: Array<[string, number]>;
    events?: DetailPrefectureMapEvent[];
    onOpenEvent?: (eventId: number) => void;
    className?: string;
    maxItems?: number;
    maxEvents?: number;
};

export function DetailPrefectureMap({
    title,
    subtitle = "都道府県別演奏回数",
    countUnit = "回",
    rows,
    events = [],
    onOpenEvent,
    className = "",
    maxItems = 10,
    maxEvents = 5,
}: DetailPrefectureMapProps) {
    const reactId = useId();
    const mapAreaRef = useRef<HTMLDivElement>(null);
    const suppressClickRef = useRef(false);
    const [hovered, setHovered] = useState<string | null>(null);
    const [selected, setSelected] = useState<string | null>(null);

    useEffect(() => {
        if (rows.length === 0) return;
        const onPointerDown = (event: PointerEvent) => {
            const target = event.target;
            if (!(target instanceof Node)) return;
            if (mapAreaRef.current?.contains(target)) return;
            setSelected(null);
            setHovered(null);
        };
        document.addEventListener("pointerdown", onPointerDown);
        return () => document.removeEventListener("pointerdown", onPointerDown);
    }, [rows.length]);

    if (rows.length === 0) return null;

    const values = new Map<string, number>(
        DEFORMED_JAPAN_PREFECTURES.map((pref) => [pref.name, 0]),
    );
    for (const [name, count] of rows) {
        values.set(name, count);
    }
    const ranked = [...values.entries()].sort(
        (a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ja"),
    );
    const ranks = new Map<string, number>();
    ranked.forEach(([name, count], index) => {
        if (index > 0 && ranked[index - 1]?.[1] === count) {
            ranks.set(name, ranks.get(ranked[index - 1][0]) ?? index + 1);
            return;
        }
        ranks.set(name, index + 1);
    });

    const total = rows.reduce((sum, [, count]) => sum + count, 0);
    const max = Math.max(0, ...rows.map(([, count]) => count));
    const topPrefectures = rows.slice(0, Math.max(1, maxItems));
    const activeName = hovered ?? selected;
    const activeCount = activeName ? (values.get(activeName) ?? 0) : null;
    const activeRank = activeName ? (ranks.get(activeName) ?? null) : null;
    const activeShare =
        activeCount !== null && total > 0
            ? Math.round((activeCount / total) * 1000) / 10
            : null;

    const scopedEvents = (
        activeName
            ? events
                  .filter((event) => (event.countByPrefecture[activeName] ?? 0) > 0)
                  .map((event) => ({
                      ...event,
                      count: event.countByPrefecture[activeName] ?? 0,
                  }))
                  .sort(
                      (a, b) =>
                          b.count - a.count || b.dateLabel.localeCompare(a.dateLabel),
                  )
            : events
    ).slice(0, Math.max(1, maxEvents));

    const clearSelection = () => {
        setSelected(null);
        setHovered(null);
    };

    const activate = (prefecture: string) => {
        if (selected === prefecture) {
            clearSelection();
            return;
        }
        setSelected(prefecture);
        setHovered(null);
    };

    const selectFromClick = (prefecture: string) => {
        // Suppress synthetic click after touch selection.
        if (suppressClickRef.current) {
            suppressClickRef.current = false;
            return;
        }
        activate(prefecture);
    };

    const hoverPrefecture = (prefecture: string | null, pointerType: string) => {
        if (pointerType !== "mouse") return;
        setHovered(prefecture);
    };

    const selectFromTouch = (prefecture: string) => {
        suppressClickRef.current = true;
        activate(prefecture);
    };

    return (
        <section
            className={`border border-gray-800 bg-white p-2.5 shadow-[2px_2px_0px_0px_rgba(31,41,55,0.55)] ${className}`.trim()}
        >
            <div className="mb-2 border-b border-dashed border-slate-300 pb-1.5">
                <h3 className="text-[10px] font-semibold leading-tight text-slate-500">
                    {subtitle}
                </h3>
                <p
                    className="mt-0.5 min-w-0 truncate text-sm font-black leading-tight text-slate-950"
                    title={title}
                >
                    {title}
                </p>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(160px,200px)] lg:items-start">
                <div ref={mapAreaRef} className="relative min-w-0">
                    <svg
                        viewBox={DEFORMED_JAPAN_VIEW_BOX}
                        className="mx-auto aspect-square max-h-[20rem] w-full touch-manipulation sm:max-h-[26rem] md:max-h-[28rem] lg:max-h-[34rem]"
                        role="img"
                        aria-label="デフォルメ都道府県地図。都道府県をホバーまたはタップで詳細を表示。地図の外をタップで選択解除"
                    >
                        <rect
                            x={0}
                            y={0}
                            width={2000}
                            height={2000}
                            fill="transparent"
                            className="cursor-default"
                            onClick={clearSelection}
                        />
                        {DEFORMED_JAPAN_PREFECTURES.map((location) => {
                            const value = values.get(location.name) ?? 0;
                            const isActive = activeName === location.name;
                            const isDimmed = Boolean(activeName) && !isActive;
                            return (
                                <path
                                    key={location.id}
                                    id={`${reactId}-${location.id}`}
                                    d={location.path}
                                    fill={fillFor(value, max, isActive)}
                                    stroke="#ffffff"
                                    strokeWidth={5}
                                    strokeLinejoin="round"
                                    opacity={isDimmed ? 0.28 : 1}
                                    className="cursor-pointer outline-none transition-[fill,opacity] duration-100 focus:outline-none focus-visible:outline-none"
                                    tabIndex={0}
                                    role="button"
                                    aria-pressed={selected === location.name}
                                    aria-label={`${location.name} ${value.toLocaleString()}回・47都道府県中${ranks.get(location.name) ?? "-"}位`}
                                    onPointerEnter={(event) =>
                                        hoverPrefecture(location.name, event.pointerType)
                                    }
                                    onPointerLeave={(event) =>
                                        hoverPrefecture(null, event.pointerType)
                                    }
                                    onPointerUp={(event) => {
                                        if (event.pointerType === "touch") {
                                            event.stopPropagation();
                                            selectFromTouch(location.name);
                                        }
                                    }}
                                    onClick={(event) => {
                                        event.stopPropagation();
                                        selectFromClick(location.name);
                                    }}
                                    onKeyDown={(event) => {
                                        if (event.key === "Enter" || event.key === " ") {
                                            event.preventDefault();
                                            activate(location.name);
                                        }
                                    }}
                                >
                                    <title>
                                        {location.name}: {value.toLocaleString()}回（47都道府県中
                                        {ranks.get(location.name) ?? "-"}位）
                                    </title>
                                </path>
                            );
                        })}
                    </svg>

                    <div
                        className="mt-2 w-full border border-slate-300 bg-white px-2.5 py-2 md:pointer-events-none md:absolute md:left-0 md:top-0 md:z-10 md:mt-0 md:w-[min(100%,19rem)] md:bg-white/92 md:shadow-[2px_2px_0_0_rgba(15,23,42,0.12)] md:backdrop-blur-[2px]"
                        aria-live="polite"
                    >
                        {activeName && activeCount !== null ? (
                            <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1 md:block">
                                <div className="min-w-0">
                                    <p className="text-[10px] font-bold text-slate-500">
                                        {selected === activeName ? "選択中" : "プレビュー"}
                                    </p>
                                    <p className="mt-0.5 text-base font-black leading-tight text-slate-950">
                                        {activeName}
                                    </p>
                                </div>
                                <div className="shrink-0 md:mt-1">
                                    <p className="font-mono text-lg font-black tabular-nums leading-none text-red-800">
                                        {activeCount.toLocaleString()}
                                        <span className="ml-1 text-xs font-bold text-slate-500">
                                            {countUnit}
                                        </span>
                                    </p>
                                    {activeRank !== null ? (
                                        <p className="mt-0.5 text-[11px] font-bold text-slate-800">
                                            47都道府県中{" "}
                                            <span className="font-mono tabular-nums text-red-800">
                                                {activeRank}
                                            </span>
                                            位
                                            {activeShare !== null ? (
                                                <span className="ml-1.5 font-semibold text-slate-600">
                                                    ({activeShare}%)
                                                </span>
                                            ) : null}
                                        </p>
                                    ) : null}
                                </div>
                            </div>
                        ) : (
                            <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1 md:block">
                                <div className="min-w-0">
                                    <p className="text-[10px] font-bold text-slate-500">合計</p>
                                    <p className="mt-0.5 text-[11px] font-semibold text-slate-600 md:mt-0">
                                        {rows.length}都道府県
                                    </p>
                                </div>
                                <p className="font-mono text-lg font-black tabular-nums leading-none text-slate-950 md:mt-1">
                                    {total.toLocaleString()}
                                    <span className="ml-1 text-xs font-bold text-slate-500">
                                        {countUnit}
                                    </span>
                                </p>
                            </div>
                        )}

                        {scopedEvents.length > 0 ? (
                            <div className="mt-2 border-t border-dashed border-slate-300 pt-1.5">
                                <p className="text-[10px] font-bold text-slate-500">
                                    {activeName ? "この県のイベント" : "代表イベント"}
                                </p>
                                <ul className="mt-1 space-y-0.5">
                                    {scopedEvents.map((event) => {
                                        const datePart =
                                            event.dateLabel && event.dateLabel !== "-"
                                                ? event.dateLabel
                                                : null;
                                        const countLabel = `${event.count.toLocaleString()}${countUnit}`;
                                        const titleParts = [
                                            event.eventName,
                                            datePart,
                                            countLabel,
                                        ].filter(Boolean);
                                        return (
                                            <li
                                                key={event.eventId}
                                                className="flex min-w-0 items-baseline gap-1"
                                            >
                                                {onOpenEvent ? (
                                                    <LinkTextButton
                                                        className="pointer-events-auto min-w-0 flex-1 truncate text-left text-[10px] font-semibold leading-tight"
                                                        title={titleParts.join(" · ")}
                                                        onClick={(clickEvent) => {
                                                            clickEvent.stopPropagation();
                                                            onOpenEvent(event.eventId);
                                                        }}
                                                    >
                                                        {event.eventName}
                                                    </LinkTextButton>
                                                ) : (
                                                    <p
                                                        className="min-w-0 flex-1 truncate text-[10px] font-semibold leading-tight text-slate-800"
                                                        title={titleParts.join(" · ")}
                                                    >
                                                        {event.eventName}
                                                    </p>
                                                )}
                                                <span className="shrink-0 font-mono text-[9px] tabular-nums text-slate-500">
                                                    {countLabel}
                                                </span>
                                            </li>
                                        );
                                    })}
                                </ul>
                            </div>
                        ) : activeName ? (
                            <p className="mt-2 border-t border-dashed border-slate-300 pt-1.5 text-[10px] font-semibold text-slate-500">
                                この県のイベントなし
                            </p>
                        ) : null}
                    </div>
                </div>

                <div className="min-w-0 space-y-3">
                    <div className="space-y-1">
                        {topPrefectures.map(([prefecture, count], index) => {
                            const isActive = activeName === prefecture;
                            return (
                                <button
                                    type="button"
                                    key={prefecture}
                                    className={`grid w-full grid-cols-[1.25rem_minmax(0,1fr)_auto] items-center gap-1.5 border-b border-slate-100 py-1.5 text-left text-xs last:border-0 focus:outline-none focus-visible:bg-red-50 ${
                                        isActive ? "bg-red-50" : "hover:bg-slate-50"
                                    }`}
                                    onPointerEnter={(event) =>
                                        hoverPrefecture(prefecture, event.pointerType)
                                    }
                                    onPointerLeave={(event) =>
                                        hoverPrefecture(null, event.pointerType)
                                    }
                                    onPointerUp={(event) => {
                                        if (event.pointerType === "touch") {
                                            selectFromTouch(prefecture);
                                        }
                                    }}
                                    onClick={() => selectFromClick(prefecture)}
                                >
                                    <span className="font-mono text-[10px] text-slate-400">
                                        {String(index + 1).padStart(2, "0")}
                                    </span>
                                    <span
                                        className="truncate font-semibold text-slate-700"
                                        title={prefecture}
                                    >
                                        {prefecture}
                                    </span>
                                    <span className="font-mono text-xs font-bold tabular-nums text-slate-900">
                                        {count.toLocaleString()}
                                    </span>
                                </button>
                            );
                        })}
                    </div>

                    <div
                        className="flex items-center gap-1.5 text-[10px] text-slate-500"
                        aria-label={`0回から${max.toLocaleString()}回`}
                    >
                        <span>0</span>
                        <span className="h-2 min-w-16 flex-1 bg-gradient-to-r from-slate-200 via-red-300 to-red-800" />
                        <span>{max.toLocaleString()}</span>
                    </div>

                    <p className="text-[9px] leading-tight text-slate-400">
                        Map:{" "}
                        <a
                            className="underline hover:text-slate-600"
                            href="https://github.com/lalamalink/japan-map-svg"
                            target="_blank"
                            rel="noreferrer"
                        >
                            ディフォルメ都道府県日本地図 by lalamalink
                        </a>{" "}
                        (CC0)
                    </p>
                </div>
            </div>
        </section>
    );
}
