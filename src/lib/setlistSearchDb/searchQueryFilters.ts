import { escapeSqlLikeLiteral } from "./detailQueryUtils";
import { escapeSqlLiteral } from "./queryUtils";
import { duckdbVenueNameKeywordSql } from "./venueDisplayNameSql";

import type { SongRankingRequest, StatsSetlistDetailRequest } from "./types";

const escapePattern = (value: string): string => `%${escapeSqlLiteral(value.trim())}%`;
export const buildSongMatch = (
    columnExpr: string,
    value: string,
    method: "contains" | "notContains" | "exact" | "notExact" | "startsWith" | "endsWith",
): string => {
    const escaped = escapeSqlLiteral(value.trim());
    if (!escaped) {
        return "";
    }
    if (method === "notContains") {
        return `lower(${columnExpr}) NOT LIKE lower('${escapePattern(value)}')`;
    }
    if (method === "exact") {
        return `lower(${columnExpr}) = lower('${escaped}')`;
    }
    if (method === "notExact") {
        return `lower(${columnExpr}) <> lower('${escaped}')`;
    }
    if (method === "startsWith") {
        return `lower(${columnExpr}) LIKE lower('${escaped}%')`;
    }
    if (method === "endsWith") {
        return `lower(${columnExpr}) LIKE lower('%${escaped}')`;
    }
    return `lower(${columnExpr}) LIKE lower('${escapePattern(value)}')`;
};

export const buildSongNameMatch = (
    columnExpr: string,
    value: string,
    method: "contains" | "notContains" | "exact" | "notExact" | "startsWith" | "endsWith",
): string => {
    const compactValue = value.replace(/\s+/gu, "");
    const compactColumn = `regexp_replace(${columnExpr}, '\\s+', '', 'g')`;
    return buildSongMatch(compactColumn, compactValue, method);
};

export const buildStatsSetlistWhereClause = (request: Pick<
    SongRankingRequest | StatsSetlistDetailRequest,
    "conditionGroups" | "dateFrom" | "dateTo" | "months" | "monthDays"
>, options?: { artistNameColumn?: string; strictPerformerGroup?: boolean }): string => {
    const conditionGroups = Array.isArray(request.conditionGroups)
        ? request.conditionGroups
        : [];
    const filters: string[] = [
        "s.songId IS NOT NULL",
        "CAST(s.songId AS INTEGER) > 0",
    ];
    const groupExprs: string[] = [];

    for (const group of conditionGroups) {
        const conditions = Array.isArray(group.conditions) ? group.conditions : [];
        const conditionExprs: string[] = [];
        for (const condition of conditions) {
            const value = String(condition.value ?? "").trim();
            if (!value) continue;
            let expr = "";
            if (condition.field === "eventTag") {
                const tagExpr = `COALESCE(CAST(s.eventTagsJson AS TEXT), '') LIKE '%"${escapeSqlLikeLiteral(value)}"%' ESCAPE '\\'`;
                expr = condition.method === "not" ? `NOT (${tagExpr})` : tagExpr;
            } else if (condition.field === "prefectureId") {
                const numericId = Number.parseInt(value, 10);
                if (!Number.isFinite(numericId) || numericId <= 0) continue;
                const prefExpr = `CAST(COALESCE(s.prefectureId, 0) AS INTEGER) = ${Math.trunc(numericId)}`;
                expr = condition.method === "not" ? `NOT (${prefExpr})` : prefExpr;
            } else if (condition.field === "performerAge") {
                const age = Number.parseInt(value, 10);
                if (!Number.isFinite(age) || age < 0 || age > 120) continue;
                const ageExpr = `EXISTS (
                  SELECT 1
                  FROM setlist_entry_performers sep
                  JOIN persons p
                    ON CAST(p.personId AS INTEGER) = CAST(sep.personId AS INTEGER)
                  WHERE CAST(sep.setlistEntryId AS INTEGER) = CAST(s.setlistId AS INTEGER)
                    AND COALESCE(CAST(p.birthday AS TEXT), '') <> ''
                    AND (
                      date_diff('year', CAST(p.birthday AS DATE), CAST(s.date AS DATE))
                      - CASE
                          WHEN strftime(CAST(s.date AS DATE), '%m-%d') < strftime(CAST(p.birthday AS DATE), '%m-%d')
                          THEN 1
                          ELSE 0
                        END
                    ) = ${Math.trunc(age)}
                )`;
                expr = condition.method === "not" ? `NOT (${ageExpr})` : ageExpr;
            } else if (condition.field === "performerGroupName") {
                const method =
                    condition.method === "contains" ||
                    condition.method === "startsWith" ||
                    condition.method === "endsWith" ||
                    condition.method === "exact" ||
                    condition.method === "notContains" ||
                    condition.method === "notExact"
                        ? condition.method
                        : "contains";
                const sepGroupExpr = buildSongMatch("COALESCE(CAST(sep.groupName AS TEXT), '')", value, method);
                const membershipGroupExpr = buildSongMatch("COALESCE(CAST(gm.groupName AS TEXT), '')", value, method);
                const directGroupExpr = `EXISTS (
                  SELECT 1
                  FROM setlist_entry_performers sep
                  WHERE CAST(sep.setlistEntryId AS INTEGER) = CAST(s.setlistId AS INTEGER)
                    AND (${sepGroupExpr})
                )`;
                const groupExpr = options?.strictPerformerGroup ? directGroupExpr : `(${directGroupExpr} OR EXISTS (
                  SELECT 1
                  FROM setlist_entry_performers sep
                  JOIN group_memberships gm
                    ON CAST(gm.personId AS INTEGER) = CAST(sep.personId AS INTEGER)
                  WHERE CAST(sep.setlistEntryId AS INTEGER) = CAST(s.setlistId AS INTEGER)
                    AND (${membershipGroupExpr})
                    AND (
                      CAST(COALESCE(gm.joinDate, '') AS TEXT) = ''
                      OR CAST(gm.joinDate AS TEXT) <= CAST(s.date AS TEXT)
                    )
                    AND (
                      CAST(COALESCE(gm.leaveDate, '') AS TEXT) = ''
                      OR CAST(gm.leaveDate AS TEXT) >= CAST(s.date AS TEXT)
                    )
                ))`;
                expr = condition.method === "not" ? `NOT (${groupExpr})` : groupExpr;
            } else {
                const method =
                    condition.method === "contains" ||
                    condition.method === "startsWith" ||
                    condition.method === "endsWith" ||
                    condition.method === "exact" ||
                    condition.method === "notContains" ||
                    condition.method === "notExact"
                        ? condition.method
                        : "contains";
                const columnExpr = (() => {
                    if (condition.field === "songName") return "COALESCE(CAST(s.songName AS TEXT), '')";
                    if (condition.field === "artistName") {
                        return options?.artistNameColumn ?? "COALESCE(CAST(s.artistName AS TEXT), '')";
                    }
                    if (condition.field === "performerName") return "COALESCE(CAST(s.displayPerformerName AS TEXT), '')";
                    if (condition.field === "eventName") return "COALESCE(CAST(s.eventName AS TEXT), '')";
                    if (condition.field === "venueName") return duckdbVenueNameKeywordSql("s.venueId", "s.venueName");
                    if (condition.field === "section") return "COALESCE(CAST(s.section AS TEXT), '')";
                    if (condition.field === "remarks") return "COALESCE(CAST(s.remarks AS TEXT), '')";
                    if (condition.field === "lyricistName") return "COALESCE(CAST(s.lyricistName AS TEXT), '')";
                    if (condition.field === "composerName") return "COALESCE(CAST(s.composerName AS TEXT), '')";
                    if (condition.field === "arrangerName") return "COALESCE(CAST(s.arrangerName AS TEXT), '')";
                    return "";
                })();
                if (!columnExpr) continue;
                expr = condition.field === "songName"
                    ? buildSongNameMatch(columnExpr, value, method)
                    : buildSongMatch(columnExpr, value, method);
            }
            if (!expr) continue;
            conditionExprs.push(`(${expr})`);
        }
        if (conditionExprs.length === 0) continue;
        const groupJoiner = group.conditionJoin === "or" ? " OR " : " AND ";
        const groupExpr = `(${conditionExprs.join(groupJoiner)})`;
        if (groupExprs.length === 0) {
            groupExprs.push(groupExpr);
        } else {
            const joiner = group.joinWithPrev === "or" ? "OR" : "AND";
            groupExprs.push(`${joiner} ${groupExpr}`);
        }
    }
    if (groupExprs.length > 0) {
        filters.push(`(${groupExprs.join(" ")})`);
    }

    const dateFrom = request.dateFrom.trim();
    const dateTo = request.dateTo.trim();
    if (dateFrom) {
        filters.push(`CAST(s.date AS TEXT) >= '${escapeSqlLiteral(dateFrom)}'`);
    }
    if (dateTo) {
        filters.push(`CAST(s.date AS TEXT) <= '${escapeSqlLiteral(dateTo)}'`);
    }
    const months = Array.isArray(request.months)
        ? [...new Set(request.months.map((month) => Math.trunc(Number(month))).filter((month) => month >= 1 && month <= 12))]
        : [];
    if (months.length > 0) {
        filters.push(`CAST(strftime(CAST(s.date AS DATE), '%m') AS INTEGER) IN (${months.join(",")})`);
    }
    const monthDays = Array.isArray(request.monthDays)
        ? [...new Set(request.monthDays
              .map((monthDay) => String(monthDay ?? "").trim())
              .filter((monthDay) => /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(monthDay)))]
        : [];
    if (monthDays.length > 0) {
        filters.push(`strftime(CAST(s.date AS DATE), '%m-%d') IN (${monthDays.map((monthDay) => `'${escapeSqlLiteral(monthDay)}'`).join(",")})`);
    }
    return filters.length > 0 ? `WHERE ${filters.join(" AND ")}` : "";
};
