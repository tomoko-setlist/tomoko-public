import { formatDateRangeYmd } from "../../lib/uiFormat";

import type { DetailPrefectureMapEvent } from "./DetailPrefectureMap";

export type PrefectureHeatmapSourceRow = {
    eventId: number;
    eventName: string;
    date: string | null;
    prefectureName: string | null;
};

export type PrefectureHeatmapData = {
    sortedPrefectures: Array<[string, number]>;
    representativeEvents: DetailPrefectureMapEvent[];
};

export function buildPrefectureHeatmapData(
    rows: PrefectureHeatmapSourceRow[],
): PrefectureHeatmapData {
    const prefectureStats = new Map<string, number>();
    const eventStats = new Map<
        number,
        {
            eventId: number;
            eventName: string;
            firstDate: string | null;
            lastDate: string | null;
            countByPrefecture: Map<string, number>;
            count: number;
        }
    >();

    rows.forEach((row) => {
        const prefectureName = row.prefectureName?.trim() ?? "";
        if (prefectureName) {
            prefectureStats.set(
                prefectureName,
                (prefectureStats.get(prefectureName) ?? 0) + 1,
            );
        }

        const existing = eventStats.get(row.eventId);
        if (!existing) {
            eventStats.set(row.eventId, {
                eventId: row.eventId,
                eventName: row.eventName,
                firstDate: row.date ?? null,
                lastDate: row.date ?? null,
                countByPrefecture: new Map(
                    prefectureName ? [[prefectureName, 1]] : [],
                ),
                count: 1,
            });
            return;
        }
        existing.count += 1;
        if (prefectureName) {
            existing.countByPrefecture.set(
                prefectureName,
                (existing.countByPrefecture.get(prefectureName) ?? 0) + 1,
            );
        }
        if (row.date) {
            if (!existing.firstDate || row.date < existing.firstDate) {
                existing.firstDate = row.date;
            }
            if (!existing.lastDate || row.date > existing.lastDate) {
                existing.lastDate = row.date;
            }
        }
    });

    const sortedPrefectures = Array.from(prefectureStats.entries()).sort(
        (a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ja"),
    );
    const representativeEvents = Array.from(eventStats.values())
        .map((event) => ({
            eventId: event.eventId,
            eventName: event.eventName,
            dateLabel: formatDateRangeYmd(event.firstDate, event.lastDate),
            countByPrefecture: Object.fromEntries(event.countByPrefecture),
            count: event.count,
        }))
        .sort(
            (a, b) =>
                b.count - a.count || b.dateLabel.localeCompare(a.dateLabel),
        );

    return { sortedPrefectures, representativeEvents };
}
