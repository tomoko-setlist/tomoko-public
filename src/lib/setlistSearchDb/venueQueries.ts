import { normalizePerformerCountKind } from "./detailQueryUtils";
import { toInt, toSafePositiveInt, toText } from "./queryUtils";
import { duckdbStageVenueNameExpr } from "./venueDisplayNameSql";
import { toRegisteredStagePattern } from "../stagePattern";

import type { SongPerformerCount, StageDetail, VenueDetail, VenueTopPercentiles } from "./types";
import type * as duckdb from "@duckdb/duckdb-wasm";

export const getVenueDetail = async (
    conn: duckdb.AsyncDuckDBConnection,
    venueId: number,
): Promise<VenueDetail | null> => {
    const safeVenueId = toSafePositiveInt(venueId);
    const result = await conn.query(`
    SELECT
      CAST(v.venueId AS INTEGER) AS venueId,
      CAST(v.venueName AS TEXT) AS venueName,
      CAST(v.prefectureName AS TEXT) AS prefectureName,
      CAST(v.sittingCapacity AS INTEGER) AS sittingCapacity,
      CAST(v.standingCapacity AS INTEGER) AS standingCapacity,
      COUNT(*) AS totalStages,
      MIN(CAST(s.date AS TEXT)) AS firstDate,
      MAX(CAST(s.date AS TEXT)) AS lastDate
    FROM stages s
    JOIN venues v ON v.venueId = s.venueId
    WHERE s.venueId = ${safeVenueId}
    GROUP BY v.venueId, v.venueName, v.prefectureName, v.sittingCapacity, v.standingCapacity
    LIMIT 1
  `);
    const row = result.toArray()[0] as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
        venueId: toInt(row.venueId),
        venueName: toText(row.venueName),
        prefectureName: row.prefectureName ? toText(row.prefectureName) : null,
        sittingCapacity:
            row.sittingCapacity === null || row.sittingCapacity === undefined
                ? null
                : toInt(row.sittingCapacity),
        standingCapacity:
            row.standingCapacity === null || row.standingCapacity === undefined
                ? null
                : toInt(row.standingCapacity),
        totalStages: toInt(row.totalStages),
        firstDate: row.firstDate ? toText(row.firstDate) : null,
        lastDate: row.lastDate ? toText(row.lastDate) : null,
    };
};

export const getVenueTopPercentiles = async (
    conn: duckdb.AsyncDuckDBConnection,
    venueId: number,
): Promise<VenueTopPercentiles | null> => {
    const safeVenueId = toSafePositiveInt(venueId);
    const result = await conn.query(`
      WITH venue_stats AS (
        SELECT
          CAST(venueId AS INTEGER) AS venueId,
          COUNT(*) AS totalStages,
          COUNT(DISTINCT CAST(eventId AS INTEGER)) AS totalEvents,
          COALESCE(SUM(CAST(totalPerformances AS INTEGER)), 0) AS totalPerformances
        FROM stages
        GROUP BY CAST(venueId AS INTEGER)
      ),
      target AS (
        SELECT
          CAST(venueId AS INTEGER) AS venueId,
          totalStages,
          totalEvents,
          totalPerformances
        FROM venue_stats
        WHERE CAST(venueId AS INTEGER) = ${safeVenueId}
        LIMIT 1
      ),
      summary AS (
        SELECT COUNT(*) AS totalVenues
        FROM venue_stats
      )
      SELECT
        CAST(summary.totalVenues AS INTEGER) AS totalVenues,
        CAST((
          SELECT COUNT(*)
          FROM venue_stats p, target t
          WHERE p.totalStages >= t.totalStages
        ) AS INTEGER) AS stageRank,
        CAST((
          SELECT COUNT(*)
          FROM venue_stats p, target t
          WHERE p.totalEvents >= t.totalEvents
        ) AS INTEGER) AS eventRank,
        CAST((
          SELECT COUNT(*)
          FROM venue_stats p, target t
          WHERE p.totalPerformances >= t.totalPerformances
        ) AS INTEGER) AS performanceRank
      FROM summary
      JOIN target ON TRUE
      LIMIT 1
    `);

    const row = result.toArray()[0] as Record<string, unknown> | undefined;
    if (!row) {
        return null;
    }
    const totalVenues = Math.max(1, toInt(row.totalVenues));
    const toTopPercent = (rankValue: unknown): number => {
        const safeRank = Math.max(1, toInt(rankValue));
        return (safeRank / totalVenues) * 100;
    };
    return {
        totalVenues,
        stageRank: Math.max(1, toInt(row.stageRank)),
        eventRank: Math.max(1, toInt(row.eventRank)),
        performanceRank: Math.max(1, toInt(row.performanceRank)),
        stageTopPercent: toTopPercent(row.stageRank),
        eventTopPercent: toTopPercent(row.eventRank),
        performanceTopPercent: toTopPercent(row.performanceRank),
    };
};

export const getVenueStages = async (
    conn: duckdb.AsyncDuckDBConnection,
    venueId: number,
): Promise<StageDetail[]> => {
    const safeVenueId = toSafePositiveInt(venueId);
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
    WHERE rs.venueId = ${safeVenueId}
    ORDER BY rs.date DESC, rs.stageId DESC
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

export const getVenuePerformerCounts = async (
    conn: duckdb.AsyncDuckDBConnection,
    venueId: number,
    limit = 1000,
): Promise<SongPerformerCount[]> => {
    const safeVenueId = toSafePositiveInt(venueId);
    const safeLimit = Math.min(Math.max(Math.floor(limit), 1), 1000);
    const result = await conn.query(`
      WITH performer_rows AS (
        SELECT
          CAST(sp.stageId AS INTEGER) AS stageId,
          CAST(sp.personName AS TEXT) AS performerName,
          'person' AS performerType
        FROM stage_performers sp
        JOIN stages st
          ON CAST(st.stageId AS INTEGER) = CAST(sp.stageId AS INTEGER)
        WHERE CAST(st.venueId AS INTEGER) = ${safeVenueId}
          AND NULLIF(TRIM(CAST(sp.personName AS TEXT)), '') IS NOT NULL

        UNION ALL

        SELECT
          CAST(sp.stageId AS INTEGER) AS stageId,
          CAST(gm.personName AS TEXT) AS performerName,
          'person' AS performerType
        FROM stage_performers sp
        JOIN stages st
          ON CAST(st.stageId AS INTEGER) = CAST(sp.stageId AS INTEGER)
        JOIN group_memberships gm
          ON CAST(gm.groupId AS INTEGER) = CAST(sp.groupId AS INTEGER)
         AND (
           CAST(COALESCE(gm.joinDate, '') AS TEXT) = ''
           OR CAST(gm.joinDate AS TEXT) <= CAST(st.date AS TEXT)
         )
         AND (
           CAST(COALESCE(gm.leaveDate, '') AS TEXT) = ''
           OR CAST(gm.leaveDate AS TEXT) >= CAST(st.date AS TEXT)
         )
        WHERE CAST(st.venueId AS INTEGER) = ${safeVenueId}
          AND sp.groupId IS NOT NULL
          AND NULLIF(TRIM(CAST(gm.personName AS TEXT)), '') IS NOT NULL

        UNION ALL

        SELECT
          CAST(sp.stageId AS INTEGER) AS stageId,
          CAST(COALESCE(
            NULLIF(TRIM(CAST(sp.groupName AS TEXT)), ''),
            CAST(sp.performerName AS TEXT)
          ) AS TEXT) AS performerName,
          CASE WHEN sp.groupId IS NOT NULL THEN 'group' ELSE 'text' END AS performerType
        FROM stage_performers sp
        JOIN stages st
          ON CAST(st.stageId AS INTEGER) = CAST(sp.stageId AS INTEGER)
        WHERE CAST(st.venueId AS INTEGER) = ${safeVenueId}
          AND sp.personId IS NULL
          AND COALESCE(
            NULLIF(TRIM(CAST(sp.groupName AS TEXT)), ''),
            NULLIF(TRIM(CAST(sp.performerName AS TEXT)), '')
          ) IS NOT NULL
      ), distinct_performers AS (
        SELECT DISTINCT stageId, performerName, performerType
        FROM performer_rows
      )
      SELECT
        performerName,
        performerType,
        COUNT(*) AS count
      FROM distinct_performers
      GROUP BY 1, 2
      ORDER BY count DESC, performerName ASC
      LIMIT ${safeLimit}
    `);
    return (result.toArray() as Array<Record<string, unknown>>).map((row) => ({
        performerName: toText(row.performerName),
        count: toInt(row.count),
        performerType: normalizePerformerCountKind(row.performerType),
    }));
};
