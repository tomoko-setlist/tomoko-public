import { SQL_ORDER_FALLBACK, toNullableInt } from "./detailQueryUtils";
import { toInt, toSafePositiveInt, toText } from "./queryUtils";
import { hasTableColumnAsync } from "./tableSchemaCache";
import { duckdbSetlistVenueNameExpr, duckdbStageVenueNameExpr } from "./venueDisplayNameSql";
import { parseEventSetlistStructureJson } from "../eventSetlistStructure";
import { toRegisteredStagePattern } from "../stagePattern";

import type { EventDetail, EventSongPerformanceTrend, LiveRecordingReleaseDetail, OfficialLiveVideoCueDetail, PerformerSummaryRow, SetlistDetail, StageDetail, StageRouteTarget } from "./types";
import type { EventSetlistStructure } from "../eventSetlistStructure";
import type * as duckdb from "@duckdb/duckdb-wasm";

const hasColumn = hasTableColumnAsync;

export const getEventDetail = async (
    conn: duckdb.AsyncDuckDBConnection,
    eventId: number,
): Promise<EventDetail | null> => {
    const safeEventId = toSafePositiveInt(eventId);
    const result = await conn.query(`
    SELECT
      CAST(eventId AS INTEGER) AS eventId,
      CAST(eventName AS TEXT) AS eventName,
      CAST(firstDate AS TEXT) AS firstDate,
      CAST(lastDate AS TEXT) AS lastDate,
      CAST(totalStages AS INTEGER) AS totalStages,
      CAST(totalPerformances AS INTEGER) AS totalPerformances,
      CAST(eventTagsJson AS TEXT) AS eventTagsJson
    FROM events
    WHERE eventId = ${safeEventId}
    LIMIT 1
  `);
    const row = result.toArray()[0] as Record<string, unknown> | undefined;
    if (!row) {
        return null;
    }
    return {
        eventId: toInt(row.eventId),
        eventName: toText(row.eventName),
        firstDate: toText(row.firstDate),
        lastDate: toText(row.lastDate),
        totalStages: toInt(row.totalStages),
        totalPerformances: toInt(row.totalPerformances),
        eventTagsJson: toText(row.eventTagsJson || "[]"),
    };
};

export const getEventSetlistStructure = async (
    conn: duckdb.AsyncDuckDBConnection,
    eventId: number,
): Promise<EventSetlistStructure | null> => {
    const safeEventId = toSafePositiveInt(eventId);
    const result = await conn.query(`
      SELECT CAST(structureJson AS TEXT) AS structureJson
      FROM event_setlist_structures
      WHERE CAST(eventId AS INTEGER) = ${safeEventId}
        AND CAST(status AS TEXT) IN ('AUTO_PUBLISHED', 'STATS_PUBLISHED')
      LIMIT 1
    `);
    const row = result.toArray()[0] as Record<string, unknown> | undefined;
    const raw = row?.structureJson;
    if (typeof raw !== "string" || !raw) return null;
    return parseEventSetlistStructureJson(raw, safeEventId);
};

export const getEventSetlistSongStageIds = async (
    conn: duckdb.AsyncDuckDBConnection,
    eventId: number,
    songId: number,
): Promise<number[]> => {
    const safeEventId = toSafePositiveInt(eventId);
    const safeSongId = toSafePositiveInt(songId);
    const result = await conn.query(`
      SELECT DISTINCT CAST(stageId AS INTEGER) AS stageId
      FROM setlists
      WHERE CAST(eventId AS INTEGER) = ${safeEventId}
        AND CAST(songId AS INTEGER) = ${safeSongId}
      ORDER BY stageId ASC
    `);
    return (result.toArray() as Array<Record<string, unknown>>)
        .map((row) => toInt(row.stageId))
        .filter((stageId) => stageId > 0);
};

export const getEventSongPerformanceTrends = async (
    conn: duckdb.AsyncDuckDBConnection,
    eventId: number,
): Promise<EventSongPerformanceTrend[]> => {
    const safeEventId = toSafePositiveInt(eventId);
    const result = await conn.query(`
      SELECT
        CAST(songId AS INTEGER) AS songId,
        MIN(CAST(songName AS TEXT)) AS songName,
        MIN(NULLIF(CAST(artistName AS TEXT), '')) AS artistName,
        CAST(stageId AS INTEGER) AS stageId,
        CAST(COUNT(*) AS INTEGER) AS performanceCount
      FROM setlists
      WHERE CAST(eventId AS INTEGER) = ${safeEventId}
      GROUP BY CAST(songId AS INTEGER), CAST(stageId AS INTEGER)
      ORDER BY songName ASC, songId ASC, stageId ASC
    `);
    const trends = new Map<number, EventSongPerformanceTrend>();
    for (const row of result.toArray() as Array<Record<string, unknown>>) {
        const songId = toInt(row.songId);
        const performanceCount = toInt(row.performanceCount);
        if (songId <= 0 || performanceCount <= 0) continue;
        const trend = trends.get(songId) ?? {
            songId,
            songName: toText(row.songName),
            artistName: row.artistName ? toText(row.artistName) : null,
            performedStageCount: 0,
            performanceCount: 0,
            stagePerformanceCounts: [],
        };
        trend.stagePerformanceCounts.push({ stageId: toInt(row.stageId), performanceCount });
        trend.performedStageCount += 1;
        trend.performanceCount += performanceCount;
        trends.set(songId, trend);
    }
    return [...trends.values()].sort(
        (left, right) =>
            right.performedStageCount - left.performedStageCount ||
            right.performanceCount - left.performanceCount ||
            left.songName.localeCompare(right.songName, "ja") ||
            left.songId - right.songId,
    );
};

export const getEventStages = async (
    conn: duckdb.AsyncDuckDBConnection,
    eventId: number,
): Promise<StageDetail[]> => {
    const safeEventId = toSafePositiveInt(eventId);
    const result = await conn.query(`
    SELECT
      CAST(s.stageId AS INTEGER) AS stageId,
      CAST(s.eventId AS INTEGER) AS eventId,
      CAST(
        ROW_NUMBER() OVER (
          PARTITION BY CAST(s.eventId AS INTEGER)
          ORDER BY
            CAST(s.date AS TEXT) ASC,
            COALESCE(CAST(s.startTime AS TEXT), '99:99:99') ASC,
            CAST(s.stageId AS INTEGER) ASC
        ) AS INTEGER
      ) AS eventStageNumber,
      CAST(s.eventName AS TEXT) AS eventName,
      CAST(s.venueId AS INTEGER) AS venueId,
      ${duckdbStageVenueNameExpr("s")} AS venueName,
      CAST(v.prefectureName AS TEXT) AS prefectureName,
      CAST(s.date AS TEXT) AS date,
      CAST(s.startTime AS TEXT) AS startTime,
      CAST(s.pattern AS TEXT) AS pattern,
      CAST(s.cancelled AS BOOLEAN) AS cancelled,
      CAST(s.totalPerformances AS INTEGER) AS totalPerformances,
      CAST(s.eventTagsJson AS TEXT) AS eventTagsJson
    FROM stages s
    LEFT JOIN venues v ON CAST(v.venueId AS INTEGER) = CAST(s.venueId AS INTEGER)
    WHERE CAST(s.eventId AS INTEGER) = ${safeEventId}
    ORDER BY
      CAST(s.date AS TEXT) ASC,
      COALESCE(CAST(s.startTime AS TEXT), '99:99:99') ASC,
      CAST(s.stageId AS INTEGER) ASC
  `);

    return (result.toArray() as Array<Record<string, unknown>>).map((row) => ({
        stageId: toInt(row.stageId),
        eventId: toInt(row.eventId),
        eventStageNumber:
            row.eventStageNumber === null || row.eventStageNumber === undefined
                ? null
                : toInt(row.eventStageNumber),
        eventName: toText(row.eventName),
        venueId: toInt(row.venueId),
        venueName: toText(row.venueName),
        prefectureName: row.prefectureName ? toText(row.prefectureName) : null,
        date: toText(row.date),
        startTime: row.startTime ? toText(row.startTime) : null,
        pattern: toRegisteredStagePattern(row.pattern),
        cancelled: Boolean(row.cancelled),
        totalPerformances: toInt(row.totalPerformances),
        eventTagsJson: toText(row.eventTagsJson || "[]"),
    }));
};

export const getStageRouteTarget = async (
    conn: duckdb.AsyncDuckDBConnection,
    stageId: number,
): Promise<StageRouteTarget | null> => {
    const safeStageId = toSafePositiveInt(stageId);
    const result = await conn.query(`
      SELECT
        CAST(s.eventId AS INTEGER) AS eventId,
        CAST((
          SELECT COUNT(*)
          FROM stages sibling
          WHERE CAST(sibling.eventId AS INTEGER) = CAST(s.eventId AS INTEGER)
        ) AS INTEGER) AS stageCount
      FROM stages s
      WHERE CAST(s.stageId AS INTEGER) = ${safeStageId}
      LIMIT 1
    `);
    const row = result.toArray()[0] as Record<string, unknown> | undefined;
    if (!row) return null;
    return { eventId: toInt(row.eventId), stageCount: toInt(row.stageCount) };
};

export const getStageDetail = async (
    conn: duckdb.AsyncDuckDBConnection,
    stageId: number,
): Promise<StageDetail | null> => {
    const safeStageId = toSafePositiveInt(stageId);
    const result = await conn.query(`
    WITH ranked_stages AS (
      SELECT
        CAST(s.stageId AS INTEGER) AS stageId,
        CAST(s.eventId AS INTEGER) AS eventId,
        CAST(
          ROW_NUMBER() OVER (
            PARTITION BY CAST(s.eventId AS INTEGER)
            ORDER BY
              CAST(s.date AS TEXT) ASC,
              COALESCE(CAST(s.startTime AS TEXT), '99:99:99') ASC,
              CAST(s.stageId AS INTEGER) ASC
          ) AS INTEGER
        ) AS eventStageNumber,
        CAST(s.eventName AS TEXT) AS eventName,
        CAST(s.venueId AS INTEGER) AS venueId,
        ${duckdbStageVenueNameExpr("s")} AS venueName,
        CAST(s.date AS TEXT) AS date,
        CAST(s.startTime AS TEXT) AS startTime,
        CAST(s.pattern AS TEXT) AS pattern,
        CAST(s.cancelled AS BOOLEAN) AS cancelled,
        CAST(s.totalPerformances AS INTEGER) AS totalPerformances,
        CAST(s.eventTagsJson AS TEXT) AS eventTagsJson
      FROM stages s
    )
    SELECT
      rs.stageId AS stageId,
      rs.eventId AS eventId,
      rs.eventStageNumber AS eventStageNumber,
      rs.eventName AS eventName,
      rs.venueId AS venueId,
      rs.venueName AS venueName,
      CAST(v.prefectureName AS TEXT) AS prefectureName,
      rs.date AS date,
      rs.startTime AS startTime,
      rs.pattern AS pattern,
      rs.cancelled AS cancelled,
      rs.totalPerformances AS totalPerformances,
      rs.eventTagsJson AS eventTagsJson
    FROM ranked_stages rs
    LEFT JOIN venues v ON CAST(v.venueId AS INTEGER) = rs.venueId
    WHERE rs.stageId = ${safeStageId}
    LIMIT 1
  `);
    const row = result.toArray()[0] as Record<string, unknown> | undefined;
    if (!row) {
        return null;
    }
    return {
        stageId: toInt(row.stageId),
        eventId: toInt(row.eventId),
        eventStageNumber:
            row.eventStageNumber === null || row.eventStageNumber === undefined
                ? null
                : toInt(row.eventStageNumber),
        eventName: toText(row.eventName),
        venueId: toInt(row.venueId),
        venueName: toText(row.venueName),
        prefectureName: row.prefectureName ? toText(row.prefectureName) : null,
        date: toText(row.date),
        startTime: row.startTime ? toText(row.startTime) : null,
        pattern: toRegisteredStagePattern(row.pattern),
        cancelled: Boolean(row.cancelled),
        totalPerformances: toInt(row.totalPerformances),
        eventTagsJson: toText(row.eventTagsJson || "[]"),
    };
};

const mapPerformerSummaryRows = (
    rows: Array<Record<string, unknown>>,
): PerformerSummaryRow[] =>
    rows.map((row) => ({
        performerName: toText(row.performerName),
        memberPersonIdsJson: row.memberPersonIdsJson
            ? toText(row.memberPersonIdsJson)
            : null,
        absencePersonNamesJson: row.absencePersonNamesJson
            ? toText(row.absencePersonNamesJson)
            : null,
        performerRole: row.performerRole ? toText(row.performerRole) : null,
        note: row.note ? toText(row.note) : null,
        personId:
            row.personId === null || row.personId === undefined
                ? null
                : toInt(row.personId),
        personName: row.personName ? toText(row.personName) : null,
        groupId:
            row.groupId === null || row.groupId === undefined
                ? null
                : toInt(row.groupId),
        groupName: row.groupName ? toText(row.groupName) : null,
        stageCount: toInt(row.stageCount),
        setlistCount: toInt(row.setlistCount),
    }));

const parseMemberPersonIds = (value: string | null | undefined): number[] => {
    if (!value) return [];
    try {
        const parsed: unknown = JSON.parse(value);
        if (!Array.isArray(parsed)) return [];
        return parsed
            .map((item) => Number(item))
            .filter((item) => Number.isFinite(item));
    } catch {
        return [];
    }
};

const GROUP_MEMBER_SOURCE_TYPE = "group_member";

const extractPerformerGroupBaseName = (label: string): string => {
    const text = label.trim();
    if (!text) return "";
    const stripped = text.replace(/[（(][^（）()]*[）)]?$/, "").trim();
    return stripped || text;
};

const enrichPerformerMemberExpansions = async (
    conn: duckdb.AsyncDuckDBConnection,
    rows: PerformerSummaryRow[],
    scope: { kind: "event"; eventId: number } | { kind: "stage"; stageId: number },
): Promise<PerformerSummaryRow[]> => {
    const needsEnrichment = rows.some(
        (row) =>
            row.groupId !== null &&
            parseMemberPersonIds(row.memberPersonIdsJson).length === 0,
    );
    if (!needsEnrichment) return rows;

    const tableName =
        scope.kind === "event" ? "event_performer_persons" : "stage_performer_persons";
    const hasExpansionTable = await hasColumn(conn, tableName, "personId");
    if (!hasExpansionTable) return rows;

    const scopeClause =
        scope.kind === "event"
            ? `CAST(eventId AS INTEGER) = ${toSafePositiveInt(scope.eventId)}`
            : `CAST(stageId AS INTEGER) = ${toSafePositiveInt(scope.stageId)}`;

    const result = await conn.query(`
      SELECT
        CAST(groupId AS INTEGER) AS groupId,
        CAST(personId AS INTEGER) AS personId,
        CAST(personName AS TEXT) AS personName
      FROM ${tableName}
      WHERE ${scopeClause}
        AND CAST(sourceType AS TEXT) = '${GROUP_MEMBER_SOURCE_TYPE}'
        AND CAST(groupId AS INTEGER) IS NOT NULL
      ORDER BY CAST(groupId AS INTEGER) ASC, CAST(personId AS INTEGER) ASC
    `);

    const membersByGroupId = new Map<
        number,
        Array<{ personId: number; personName: string }>
    >();
    for (const row of result.toArray() as Array<Record<string, unknown>>) {
        const groupId = toInt(row.groupId);
        const personId = toInt(row.personId);
        const personName = toText(row.personName);
        const list = membersByGroupId.get(groupId) ?? [];
        if (!membersByGroupId.has(groupId)) {
            membersByGroupId.set(groupId, list);
        }
        if (!list.some((member) => member.personId === personId)) {
            list.push({ personId, personName });
        }
    }
    if (membersByGroupId.size === 0) return rows;

    return rows.map((row) => {
        if (
            row.groupId === null ||
            parseMemberPersonIds(row.memberPersonIdsJson).length > 0
        ) {
            return row;
        }
        const members = membersByGroupId.get(row.groupId) ?? [];
        if (members.length === 0) return row;
        const baseName =
            extractPerformerGroupBaseName(row.performerName || row.groupName || "") ||
            row.groupName ||
            row.performerName;
        const names = members.map((member) => member.personName).filter(Boolean);
        return {
            ...row,
            memberPersonIdsJson: JSON.stringify(members.map((member) => member.personId)),
            performerName:
                names.length > 0
                    ? `${baseName}（${names.join("・")}）`
                    : row.performerName,
        };
    });
};

const reorderGroupMemberIdsForRows = async (
    conn: duckdb.AsyncDuckDBConnection,
    rows: PerformerSummaryRow[],
): Promise<PerformerSummaryRow[]> => {
    const groupIds = Array.from(
        new Set(
            rows
                .map((row) => row.groupId)
                .filter((groupId): groupId is number => groupId !== null),
        ),
    );
    if (groupIds.length === 0) return rows;

    const result = await conn.query(`
      SELECT
        CAST(groupId AS INTEGER) AS groupId,
        CAST(personId AS INTEGER) AS personId
      FROM group_memberships
      WHERE CAST(groupId AS INTEGER) IN (${groupIds.join(",")})
      ORDER BY
        CAST(groupId AS INTEGER) ASC,
        CAST(joinDate AS TEXT) ASC,
        CAST(birthday AS TEXT) ASC
    `);
    const orderByGroup = new Map<number, Map<number, number>>();
    for (const row of result.toArray() as Array<Record<string, unknown>>) {
        const groupId = toInt(row.groupId);
        const personId = toInt(row.personId);
        const groupMap = orderByGroup.get(groupId) ?? new Map<number, number>();
        if (!orderByGroup.has(groupId)) {
            orderByGroup.set(groupId, groupMap);
        }
        if (!groupMap.has(personId)) {
            groupMap.set(personId, groupMap.size);
        }
    }

    return rows.map((row) => {
        if (row.groupId === null || !row.memberPersonIdsJson) return row;
        const ids = parseMemberPersonIds(row.memberPersonIdsJson);
        if (ids.length <= 1) return row;

        const orderMap = orderByGroup.get(row.groupId);
        if (!orderMap || orderMap.size === 0) return row;

        const idsWithIndex = ids.map((personId, index) => ({ personId, index }));
        idsWithIndex.sort((left, right) => {
            const leftRank = orderMap.get(left.personId) ?? Number.MAX_SAFE_INTEGER;
            const rightRank = orderMap.get(right.personId) ?? Number.MAX_SAFE_INTEGER;
            if (leftRank !== rightRank) return leftRank - rightRank;
            return left.index - right.index;
        });

        return {
            ...row,
            memberPersonIdsJson: JSON.stringify(
                idsWithIndex.map((item) => item.personId),
            ),
        };
    });
};

export const getEventPerformers = async (
    conn: duckdb.AsyncDuckDBConnection,
    eventId: number,
): Promise<PerformerSummaryRow[]> => {
    const safeEventId = toSafePositiveInt(eventId);
    const hasEventPerformers = await hasColumn(conn, "event_performers", "eventId");
    const hasEventPerformerOrder = hasEventPerformers
        ? await hasColumn(conn, "event_performers", "order")
        : false;
    if (hasEventPerformers) {
        const result = await conn.query(`
        SELECT
          CAST(ep.performerName AS TEXT) AS performerName,
          CAST(ep.memberPersonIdsJson AS TEXT) AS memberPersonIdsJson,
          CAST(ep.absencePersonNamesJson AS TEXT) AS absencePersonNamesJson,
          CAST(ep.performerRole AS TEXT) AS performerRole,
          CAST(ep.note AS TEXT) AS note,
          CAST(ep.personId AS INTEGER) AS personId,
          CAST(ep.personName AS TEXT) AS personName,
          CAST(ep.groupId AS INTEGER) AS groupId,
          CAST(ep.groupName AS TEXT) AS groupName,
          CAST(COALESCE(sp_stats.stageCount, 0) AS INTEGER) AS stageCount,
          CAST(COALESCE(sep_stats.setlistCount, 0) AS INTEGER) AS setlistCount
        FROM event_performers ep
        LEFT JOIN (
          SELECT
            CAST(sp.eventId AS INTEGER) AS eventId,
            CAST(sp.personId AS INTEGER) AS personId,
            CAST(sp.groupId AS INTEGER) AS groupId,
            CAST(sp.performerName AS TEXT) AS performerName,
            COUNT(DISTINCT CAST(sp.stageId AS INTEGER)) AS stageCount
          FROM stage_performers sp
          GROUP BY
            CAST(sp.eventId AS INTEGER),
            CAST(sp.personId AS INTEGER),
            CAST(sp.groupId AS INTEGER),
            CAST(sp.performerName AS TEXT)
        ) sp_stats
          ON sp_stats.eventId = CAST(ep.eventId AS INTEGER)
         AND (
           (sp_stats.personId IS NOT NULL AND sp_stats.personId = CAST(ep.personId AS INTEGER))
           OR (sp_stats.groupId IS NOT NULL AND sp_stats.groupId = CAST(ep.groupId AS INTEGER))
           OR (
             sp_stats.personId IS NULL
             AND sp_stats.groupId IS NULL
             AND CAST(ep.personId AS INTEGER) IS NULL
             AND CAST(ep.groupId AS INTEGER) IS NULL
             AND sp_stats.performerName = CAST(ep.performerName AS TEXT)
           )
         )
        LEFT JOIN (
          SELECT
            CAST(sep.eventId AS INTEGER) AS eventId,
            CAST(sep.personId AS INTEGER) AS personId,
            CAST(sep.groupId AS INTEGER) AS groupId,
            CAST(sep.performerName AS TEXT) AS performerName,
            COUNT(DISTINCT CAST(sep.setlistEntryId AS INTEGER)) AS setlistCount
          FROM setlist_entry_performers sep
          GROUP BY
            CAST(sep.eventId AS INTEGER),
            CAST(sep.personId AS INTEGER),
            CAST(sep.groupId AS INTEGER),
            CAST(sep.performerName AS TEXT)
        ) sep_stats
          ON sep_stats.eventId = CAST(ep.eventId AS INTEGER)
         AND (
           (sep_stats.personId IS NOT NULL AND sep_stats.personId = CAST(ep.personId AS INTEGER))
           OR (sep_stats.groupId IS NOT NULL AND sep_stats.groupId = CAST(ep.groupId AS INTEGER))
           OR (
             sep_stats.personId IS NULL
             AND sep_stats.groupId IS NULL
             AND CAST(ep.personId AS INTEGER) IS NULL
             AND CAST(ep.groupId AS INTEGER) IS NULL
             AND sep_stats.performerName = CAST(ep.performerName AS TEXT)
           )
         )
        WHERE CAST(ep.eventId AS INTEGER) = ${safeEventId}
        ORDER BY
          CAST(COALESCE(ep.${hasEventPerformerOrder ? '"order"' : "sortOrder"}, ep.sortOrder, ${SQL_ORDER_FALLBACK}) AS INTEGER) ASC,
          CASE WHEN CAST(ep.personId AS INTEGER) IS NULL AND CAST(ep.groupId AS INTEGER) IS NULL THEN 1 ELSE 0 END ASC,
          COALESCE(CAST(ep.personName AS TEXT), CAST(ep.groupName AS TEXT), CAST(ep.performerName AS TEXT)) ASC
      `);
        const rows = mapPerformerSummaryRows(
            result.toArray() as Array<Record<string, unknown>>,
        );
        const enriched = await enrichPerformerMemberExpansions(conn, rows, {
            kind: "event",
            eventId: safeEventId,
        });
        return reorderGroupMemberIdsForRows(conn, enriched);
    }
    const result = await conn.query(`
    SELECT
      CAST(sep.performerName AS TEXT) AS performerName,
      CAST(NULL AS TEXT) AS memberPersonIdsJson,
      CAST(NULL AS TEXT) AS absencePersonNamesJson,
      CAST(NULL AS TEXT) AS performerRole,
      CAST(NULL AS TEXT) AS note,
      CAST(sep.personId AS INTEGER) AS personId,
      CAST(p.personName AS TEXT) AS personName,
      CAST(sep.groupId AS INTEGER) AS groupId,
      CAST(g.groupName AS TEXT) AS groupName,
      COUNT(DISTINCT CAST(sl.stageId AS INTEGER)) AS stageCount,
      COUNT(DISTINCT CAST(sl.setlistId AS INTEGER)) AS setlistCount
    FROM setlist_entry_performers sep
    JOIN setlists sl
      ON CAST(sl.setlistId AS INTEGER) = CAST(sep.setlistEntryId AS INTEGER)
    LEFT JOIN persons p ON CAST(p.personId AS INTEGER) = CAST(sep.personId AS INTEGER)
    LEFT JOIN groups g ON CAST(g.groupId AS INTEGER) = CAST(sep.groupId AS INTEGER)
    WHERE CAST(sl.eventId AS INTEGER) = ${safeEventId}
    GROUP BY
      CAST(sep.performerName AS TEXT),
      CAST(sep.personId AS INTEGER),
      CAST(p.personName AS TEXT),
      CAST(sep.groupId AS INTEGER),
      CAST(g.groupName AS TEXT)
    ORDER BY
      CASE WHEN CAST(sep.personId AS INTEGER) IS NULL AND CAST(sep.groupId AS INTEGER) IS NULL THEN 1 ELSE 0 END ASC,
      COALESCE(CAST(p.personName AS TEXT), CAST(g.groupName AS TEXT), CAST(sep.performerName AS TEXT)) ASC
  `);
    return mapPerformerSummaryRows(
        result.toArray() as Array<Record<string, unknown>>,
    );
};

export const getStagePerformers = async (
    conn: duckdb.AsyncDuckDBConnection,
    stageId: number,
): Promise<PerformerSummaryRow[]> => {
    const safeStageId = toSafePositiveInt(stageId);
    const hasStagePerformers = await hasColumn(conn, "stage_performers", "stageId");
    const hasStagePerformerOrder = hasStagePerformers
        ? await hasColumn(conn, "stage_performers", "order")
        : false;
    if (hasStagePerformers) {
        const result = await conn.query(`
        SELECT
          CAST(sp.performerName AS TEXT) AS performerName,
          CAST(sp.memberPersonIdsJson AS TEXT) AS memberPersonIdsJson,
          CAST(sp.absencePersonNamesJson AS TEXT) AS absencePersonNamesJson,
          CAST(sp.performerRole AS TEXT) AS performerRole,
          CAST(sp.note AS TEXT) AS note,
          CAST(sp.personId AS INTEGER) AS personId,
          CAST(sp.personName AS TEXT) AS personName,
          CAST(sp.groupId AS INTEGER) AS groupId,
          CAST(sp.groupName AS TEXT) AS groupName,
          1 AS stageCount,
          CAST(COALESCE(sep_stats.setlistCount, 0) AS INTEGER) AS setlistCount
        FROM stage_performers sp
        LEFT JOIN (
          SELECT
            CAST(sep.stageId AS INTEGER) AS stageId,
            CAST(sep.personId AS INTEGER) AS personId,
            CAST(sep.groupId AS INTEGER) AS groupId,
            CAST(sep.performerName AS TEXT) AS performerName,
            COUNT(DISTINCT CAST(sep.setlistEntryId AS INTEGER)) AS setlistCount
          FROM setlist_entry_performers sep
          GROUP BY
            CAST(sep.stageId AS INTEGER),
            CAST(sep.personId AS INTEGER),
            CAST(sep.groupId AS INTEGER),
            CAST(sep.performerName AS TEXT)
        ) sep_stats
          ON sep_stats.stageId = CAST(sp.stageId AS INTEGER)
         AND (
           (sep_stats.personId IS NOT NULL AND sep_stats.personId = CAST(sp.personId AS INTEGER))
           OR (sep_stats.groupId IS NOT NULL AND sep_stats.groupId = CAST(sp.groupId AS INTEGER))
           OR (
             sep_stats.personId IS NULL
             AND sep_stats.groupId IS NULL
             AND CAST(sp.personId AS INTEGER) IS NULL
             AND CAST(sp.groupId AS INTEGER) IS NULL
             AND sep_stats.performerName = CAST(sp.performerName AS TEXT)
           )
         )
        WHERE CAST(sp.stageId AS INTEGER) = ${safeStageId}
        ORDER BY
          CAST(COALESCE(sp.${hasStagePerformerOrder ? '"order"' : "sortOrder"}, sp.sortOrder, ${SQL_ORDER_FALLBACK}) AS INTEGER) ASC,
          CASE WHEN CAST(sp.personId AS INTEGER) IS NULL AND CAST(sp.groupId AS INTEGER) IS NULL THEN 1 ELSE 0 END ASC,
          COALESCE(CAST(sp.personName AS TEXT), CAST(sp.groupName AS TEXT), CAST(sp.performerName AS TEXT)) ASC
      `);
        const rows = mapPerformerSummaryRows(
            result.toArray() as Array<Record<string, unknown>>,
        );
        const enriched = await enrichPerformerMemberExpansions(conn, rows, {
            kind: "stage",
            stageId: safeStageId,
        });
        return reorderGroupMemberIdsForRows(conn, enriched);
    }
    const result = await conn.query(`
    SELECT
      CAST(sep.performerName AS TEXT) AS performerName,
      CAST(NULL AS TEXT) AS memberPersonIdsJson,
      CAST(NULL AS TEXT) AS absencePersonNamesJson,
      CAST(NULL AS TEXT) AS performerRole,
      CAST(NULL AS TEXT) AS note,
      CAST(sep.personId AS INTEGER) AS personId,
      CAST(p.personName AS TEXT) AS personName,
      CAST(sep.groupId AS INTEGER) AS groupId,
      CAST(g.groupName AS TEXT) AS groupName,
      COUNT(DISTINCT CAST(sl.stageId AS INTEGER)) AS stageCount,
      COUNT(DISTINCT CAST(sl.setlistId AS INTEGER)) AS setlistCount
    FROM setlist_entry_performers sep
    JOIN setlists sl
      ON CAST(sl.setlistId AS INTEGER) = CAST(sep.setlistEntryId AS INTEGER)
    LEFT JOIN persons p ON CAST(p.personId AS INTEGER) = CAST(sep.personId AS INTEGER)
    LEFT JOIN groups g ON CAST(g.groupId AS INTEGER) = CAST(sep.groupId AS INTEGER)
    WHERE CAST(sl.stageId AS INTEGER) = ${safeStageId}
    GROUP BY
      CAST(sep.performerName AS TEXT),
      CAST(sep.personId AS INTEGER),
      CAST(p.personName AS TEXT),
      CAST(sep.groupId AS INTEGER),
      CAST(g.groupName AS TEXT)
    ORDER BY
      CASE WHEN CAST(sep.personId AS INTEGER) IS NULL AND CAST(sep.groupId AS INTEGER) IS NULL THEN 1 ELSE 0 END ASC,
      COALESCE(CAST(p.personName AS TEXT), CAST(g.groupName AS TEXT), CAST(sep.performerName AS TEXT)) ASC
  `);
    return mapPerformerSummaryRows(
        result.toArray() as Array<Record<string, unknown>>,
    );
};

export const getStageSetlists = async (
    conn: duckdb.AsyncDuckDBConnection,
    stageId: number,
): Promise<SetlistDetail[]> => {
    const safeStageId = toSafePositiveInt(stageId);
    const hasRemarksColumn = await hasColumn(conn, "setlists", "remarks");
    const result = await conn.query(`
    SELECT
      CAST(setlistId AS INTEGER) AS setlistId,
      CAST(stageId AS INTEGER) AS stageId,
      CAST(eventId AS INTEGER) AS eventId,
      CAST(eventName AS TEXT) AS eventName,
      CAST(venueId AS INTEGER) AS venueId,
      ${duckdbSetlistVenueNameExpr("sl")} AS venueName,
      CAST(date AS TEXT) AS date,
      CAST(startTime AS TEXT) AS startTime,
      CAST(musicOrder AS INTEGER) AS musicOrder,
      CAST(section AS TEXT) AS section,
      ${
          hasRemarksColumn
              ? "CAST(remarks AS TEXT) AS remarks,"
              : "CAST(NULL AS TEXT) AS remarks,"
      }
      CAST(displayPerformerName AS TEXT) AS displayPerformerName,
      CAST(songId AS INTEGER) AS songId,
      CAST(songName AS TEXT) AS songName,
      CAST(artistId AS INTEGER) AS artistId,
      CAST(artistName AS TEXT) AS artistName,
      CAST(lyricistName AS TEXT) AS lyricistName,
      CAST(composerName AS TEXT) AS composerName,
      CAST(arrangerName AS TEXT) AS arrangerName,
      CAST(creatorsText AS TEXT) AS creatorsText,
      CAST(eventTagsJson AS TEXT) AS eventTagsJson
    FROM setlists sl
    WHERE CAST(sl.stageId AS INTEGER) = ${safeStageId}
    ORDER BY CAST(sl.musicOrder AS INTEGER) ASC, CAST(sl.setlistId AS INTEGER) ASC
  `);

    return (result.toArray() as Array<Record<string, unknown>>).map((row) => ({
        setlistId: toInt(row.setlistId),
        stageId: toInt(row.stageId),
        eventId: toInt(row.eventId),
        eventName: toText(row.eventName),
        venueId: toInt(row.venueId),
        venueName: toText(row.venueName),
        date: toText(row.date),
        startTime: row.startTime ? toText(row.startTime) : null,
        musicOrder: toInt(row.musicOrder),
        section: toText(row.section),
        remarks: row.remarks ? toText(row.remarks) : null,
        displayPerformerName: row.displayPerformerName
            ? toText(row.displayPerformerName)
            : null,
        songId: toInt(row.songId),
        songName: toText(row.songName),
        artistId:
            row.artistId === null || row.artistId === undefined
                ? null
                : toInt(row.artistId),
        artistName: row.artistName ? toText(row.artistName) : null,
        lyricistName: row.lyricistName ? toText(row.lyricistName) : null,
        composerName: row.composerName ? toText(row.composerName) : null,
        arrangerName: row.arrangerName ? toText(row.arrangerName) : null,
        creatorsText: row.creatorsText ? toText(row.creatorsText) : null,
        eventTagsJson: toText(row.eventTagsJson || "[]"),
    }));
};

type OfficialLiveVideoCueScope = "eventId" | "stageId" | "songId";

const getOfficialLiveVideoCues = async (
    conn: duckdb.AsyncDuckDBConnection,
    scope: OfficialLiveVideoCueScope,
    targetId: number,
): Promise<OfficialLiveVideoCueDetail[]> => {
    const safeTargetId = toSafePositiveInt(targetId);
    const result = await conn.query(`
    SELECT
      CAST(c.cueId AS INTEGER) AS cueId,
      CAST(v.videoId AS INTEGER) AS videoId,
      CAST(v.provider AS TEXT) AS provider,
      CAST(v.externalId AS TEXT) AS externalId,
      CAST(v.url AS TEXT) AS url,
      CAST(v.channelExternalId AS TEXT) AS channelExternalId,
      CAST(v.channelName AS TEXT) AS channelName,
      CAST(v.title AS TEXT) AS title,
      CAST(v.publishedAt AS TEXT) AS publishedAt,
      CAST(v.durationSeconds AS INTEGER) AS durationSeconds,
      CAST(v.contentKind AS TEXT) AS contentKind,
      CAST(v.formatKind AS TEXT) AS formatKind,
      CAST(c.sourceKey AS TEXT) AS sourceKey,
      CAST(c.sortOrder AS INTEGER) AS sortOrder,
      CAST(c.label AS TEXT) AS cueLabel,
      CAST(c.startSeconds AS INTEGER) AS startSeconds,
      CAST(c.endSeconds AS INTEGER) AS endSeconds,
      CAST(c.eventId AS INTEGER) AS eventId,
      CAST(e.eventName AS TEXT) AS eventName,
      CAST(c.stageId AS INTEGER) AS stageId,
      CAST(st.date AS TEXT) AS stageDate,
      ${duckdbStageVenueNameExpr("st")} AS venueName,
      CAST(c.songId AS INTEGER) AS songId,
      CAST(s.songName AS TEXT) AS songName,
      CAST(c.musicOrder AS INTEGER) AS musicOrder,
      CAST(c.setlistEntryId AS INTEGER) AS setlistEntryId
    FROM official_live_video_cues c
    JOIN official_live_videos v
      ON CAST(v.videoId AS INTEGER) = CAST(c.videoId AS INTEGER)
    LEFT JOIN events e
      ON CAST(e.eventId AS INTEGER) = CAST(c.eventId AS INTEGER)
    LEFT JOIN stages st
      ON CAST(st.stageId AS INTEGER) = CAST(c.stageId AS INTEGER)
    LEFT JOIN songs s
      ON CAST(s.songId AS INTEGER) = CAST(c.songId AS INTEGER)
    WHERE CAST(c.${scope} AS INTEGER) = ${safeTargetId}
      AND COALESCE(CAST(v.formatKind AS TEXT), 'STANDARD') <> 'SHORT'
    ORDER BY
      v.publishedAt DESC NULLS LAST,
      v.videoId ASC,
      c.sortOrder ASC,
      c.cueId ASC
  `);

    return (result.toArray() as Array<Record<string, unknown>>).map((row) => ({
        cueId: toInt(row.cueId),
        videoId: toInt(row.videoId),
        provider: toText(row.provider),
        externalId: toText(row.externalId),
        url: toText(row.url),
        channelExternalId: toText(row.channelExternalId),
        channelName: row.channelName ? toText(row.channelName) : null,
        title: toText(row.title),
        publishedAt: row.publishedAt ? toText(row.publishedAt) : null,
        durationSeconds: toNullableInt(row.durationSeconds),
        contentKind: toText(row.contentKind),
        formatKind: toText(row.formatKind),
        sourceKey: toText(row.sourceKey),
        sortOrder: toInt(row.sortOrder),
        cueLabel: row.cueLabel ? toText(row.cueLabel) : null,
        startSeconds: toNullableInt(row.startSeconds),
        endSeconds: toNullableInt(row.endSeconds),
        eventId: toNullableInt(row.eventId),
        eventName: row.eventName ? toText(row.eventName) : null,
        stageId: toNullableInt(row.stageId),
        stageDate: row.stageDate ? toText(row.stageDate) : null,
        venueName: row.venueName ? toText(row.venueName) : null,
        songId: toNullableInt(row.songId),
        songName: row.songName ? toText(row.songName) : null,
        musicOrder: toNullableInt(row.musicOrder),
        setlistEntryId: toNullableInt(row.setlistEntryId),
    }));
};

export const getStageOfficialLiveVideoCues = async (
    conn: duckdb.AsyncDuckDBConnection,
    stageId: number,
): Promise<OfficialLiveVideoCueDetail[]> =>
    getOfficialLiveVideoCues(conn, "stageId", stageId);

export const getEventOfficialLiveVideoCues = async (
    conn: duckdb.AsyncDuckDBConnection,
    eventId: number,
): Promise<OfficialLiveVideoCueDetail[]> =>
    getOfficialLiveVideoCues(conn, "eventId", eventId);

export const getSongOfficialLiveVideoCues = async (
    conn: duckdb.AsyncDuckDBConnection,
    songId: number,
): Promise<OfficialLiveVideoCueDetail[]> =>
    getOfficialLiveVideoCues(conn, "songId", songId);

type LiveRecordingReleaseScope = "eventId" | "stageId";

const mapLiveRecordingReleaseRow = (
    row: Record<string, unknown>,
): LiveRecordingReleaseDetail => ({
    coverageId: toInt(row.coverageId),
    releaseId: toInt(row.releaseId),
    title: toText(row.title),
    artistLabel: toText(row.artistLabel),
    releaseDate: row.releaseDate ? toText(row.releaseDate) : null,
    distributionKind: row.distributionKind ? toText(row.distributionKind) : "GENERAL_RETAIL",
    announcedAt: row.announcedAt ? toText(row.announcedAt) : null,
    salesDeadline: row.salesDeadline ? toText(row.salesDeadline) : null,
    officialInfoUrl: toText(row.officialInfoUrl),
    officialStoreUrl: row.officialStoreUrl ? toText(row.officialStoreUrl) : null,
    retailUrlsJson: row.retailUrlsJson ? toText(row.retailUrlsJson) : null,
    relevantEditionsJson: toText(row.relevantEditionsJson),
    coverageSourceKey: toText(row.coverageSourceKey),
    officialEditionAnchorIndex: toInt(row.officialEditionAnchorIndex),
    eventId: toInt(row.eventId),
    stageId: toNullableInt(row.stageId),
    coverageKind: toText(row.coverageKind),
});

const getLiveRecordingReleases = async (
    conn: duckdb.AsyncDuckDBConnection,
    scope: LiveRecordingReleaseScope,
    targetId: number,
): Promise<LiveRecordingReleaseDetail[]> => {
    const safeTargetId = toSafePositiveInt(targetId);
    const result = await conn.query(`
    SELECT
      CAST(lrr.coverageId AS INTEGER) AS coverageId,
      CAST(lrr.releaseId AS INTEGER) AS releaseId,
      CAST(lrr.title AS TEXT) AS title,
      CAST(lrr.artistLabel AS TEXT) AS artistLabel,
      CAST(lrr.releaseDate AS TEXT) AS releaseDate,
      CAST(lrr.distributionKind AS TEXT) AS distributionKind,
      CAST(lrr.announcedAt AS TEXT) AS announcedAt,
      CAST(lrr.salesDeadline AS TEXT) AS salesDeadline,
      CAST(lrr.officialInfoUrl AS TEXT) AS officialInfoUrl,
      CAST(lrr.officialStoreUrl AS TEXT) AS officialStoreUrl,
      CAST(lrr.retailUrlsJson AS TEXT) AS retailUrlsJson,
      CAST(lrr.relevantEditionsJson AS TEXT) AS relevantEditionsJson,
      CAST(lrr.coverageSourceKey AS TEXT) AS coverageSourceKey,
      CAST(lrr.officialEditionAnchorIndex AS INTEGER) AS officialEditionAnchorIndex,
      CAST(lrr.eventId AS INTEGER) AS eventId,
      CAST(lrr.stageId AS INTEGER) AS stageId,
      CAST(lrr.coverageKind AS TEXT) AS coverageKind
    FROM live_recording_releases lrr
    WHERE CAST(lrr.${scope} AS INTEGER) = ${safeTargetId}
    ORDER BY
      lrr.releaseDate DESC NULLS LAST,
      lrr.releaseId ASC,
      lrr.coverageId ASC
  `);

    return (result.toArray() as Array<Record<string, unknown>>).map(mapLiveRecordingReleaseRow);
};

export const getStageLiveRecordingReleases = async (
    conn: duckdb.AsyncDuckDBConnection,
    stageId: number,
): Promise<LiveRecordingReleaseDetail[]> =>
    getLiveRecordingReleases(conn, "stageId", stageId);

export const getEventLiveRecordingReleases = async (
    conn: duckdb.AsyncDuckDBConnection,
    eventId: number,
): Promise<LiveRecordingReleaseDetail[]> =>
    getLiveRecordingReleases(conn, "eventId", eventId);

export const getSetlistDetail = async (
    conn: duckdb.AsyncDuckDBConnection,
    setlistId: number,
): Promise<SetlistDetail | null> => {
    const safeSetlistId = toSafePositiveInt(setlistId);
    const result = await conn.query(`
    SELECT
      CAST(sl.setlistId AS INTEGER) AS setlistId,
      CAST(sl.stageId AS INTEGER) AS stageId,
      CAST(sl.eventId AS INTEGER) AS eventId,
      CAST(sl.eventName AS TEXT) AS eventName,
      CAST(sl.venueId AS INTEGER) AS venueId,
      ${duckdbSetlistVenueNameExpr("sl")} AS venueName,
      CAST(sl.date AS TEXT) AS date,
      CAST(sl.startTime AS TEXT) AS startTime,
      CAST(sl.musicOrder AS INTEGER) AS musicOrder,
      CAST(sl.section AS TEXT) AS section,
      CAST(sl.displayPerformerName AS TEXT) AS displayPerformerName,
      CAST(sl.songId AS INTEGER) AS songId,
      CAST(sl.songName AS TEXT) AS songName,
      CAST(sl.artistId AS INTEGER) AS artistId,
      CAST(sl.artistName AS TEXT) AS artistName,
      CAST(sl.lyricistName AS TEXT) AS lyricistName,
      CAST(sl.composerName AS TEXT) AS composerName,
      CAST(sl.arrangerName AS TEXT) AS arrangerName,
      CAST(sl.creatorsText AS TEXT) AS creatorsText,
      CAST(sl.eventTagsJson AS TEXT) AS eventTagsJson
    FROM setlists sl
    WHERE CAST(sl.setlistId AS INTEGER) = ${safeSetlistId}
    LIMIT 1
  `);
    const row = result.toArray()[0] as Record<string, unknown> | undefined;
    if (!row) {
        return null;
    }
    return {
        setlistId: toInt(row.setlistId),
        stageId: toInt(row.stageId),
        eventId: toInt(row.eventId),
        eventName: toText(row.eventName),
        venueId: toInt(row.venueId),
        venueName: toText(row.venueName),
        date: toText(row.date),
        startTime: row.startTime ? toText(row.startTime) : null,
        musicOrder: toInt(row.musicOrder),
        section: toText(row.section),
        displayPerformerName: row.displayPerformerName
            ? toText(row.displayPerformerName)
            : null,
        songId: toInt(row.songId),
        songName: toText(row.songName),
        artistId:
            row.artistId === null || row.artistId === undefined
                ? null
                : toInt(row.artistId),
        artistName: row.artistName ? toText(row.artistName) : null,
        lyricistName: row.lyricistName ? toText(row.lyricistName) : null,
        composerName: row.composerName ? toText(row.composerName) : null,
        arrangerName: row.arrangerName ? toText(row.arrangerName) : null,
        creatorsText: row.creatorsText ? toText(row.creatorsText) : null,
        eventTagsJson: toText(row.eventTagsJson || "[]"),
    };
};
