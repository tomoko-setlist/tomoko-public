import { escapeSqlLiteral, toInt, toText } from "./queryUtils";
import { buildSongMatch, buildStatsSetlistWhereClause } from "./searchQueryFilters";
import { hasTableColumnAsync } from "./tableSchemaCache";
import { duckdbSetlistVenueNameExpr } from "./venueDisplayNameSql";

import type { SongRankingResponse, StatsAttributeRankingRequest, StatsSetlistDetailRequest, StatsSetlistDetailResponse } from "./types";
import type * as duckdb from "@duckdb/duckdb-wasm";

const hasColumn = hasTableColumnAsync;

export const searchStatsSetlistDetails = async (
    conn: duckdb.AsyncDuckDBConnection,
    request: StatsSetlistDetailRequest,
): Promise<StatsSetlistDetailResponse> => {
    const page = Math.max(1, request.page);
    const limit = Math.max(1, Math.min(100, request.limit));
    const offset = (page - 1) * limit;
    const sortOrder = request.sortOrder === "asc" ? "ASC" : "DESC";
    const hasSetlistSongVersionId = await hasColumn(conn, "setlists", "songVersionId");
    const joinSongVersionSql = hasSetlistSongVersionId
        ? "LEFT JOIN song_versions sv ON CAST(sv.songVersionId AS INTEGER) = CAST(s.songVersionId AS INTEGER)"
        : "";
    const joinVersionArtistSql = hasSetlistSongVersionId
        ? "LEFT JOIN artist_profiles ar_ver ON CAST(ar_ver.artistId AS INTEGER) = CAST(sv.artistId AS INTEGER)"
        : "";
    const resolvedArtistIdExpr =
        hasSetlistSongVersionId
            ? "CAST(COALESCE(CAST(ar_set.artistId AS INTEGER), CAST(s.artistId AS INTEGER), CAST(ar_ver.artistId AS INTEGER), CAST(sv.artistId AS INTEGER), CAST(ar_song.artistId AS INTEGER), CAST(so.artistId AS INTEGER), 0) AS INTEGER)"
            : "CAST(COALESCE(CAST(ar_set.artistId AS INTEGER), CAST(s.artistId AS INTEGER), CAST(ar_song.artistId AS INTEGER), CAST(so.artistId AS INTEGER), 0) AS INTEGER)";
    const resolvedArtistNameExpr =
        hasSetlistSongVersionId
            ? "CAST(COALESCE(CAST(ar_set.artistName AS TEXT), CAST(s.artistName AS TEXT), CAST(ar_ver.artistName AS TEXT), CAST(ar_song.artistName AS TEXT), '') AS TEXT)"
            : "CAST(COALESCE(CAST(ar_set.artistName AS TEXT), CAST(s.artistName AS TEXT), CAST(ar_song.artistName AS TEXT), '') AS TEXT)";
    const whereClause = buildStatsSetlistWhereClause(request, {
        artistNameColumn: resolvedArtistNameExpr,
        strictPerformerGroup: request.distinctBy === "song",
    });

    const fromSql = `
      FROM setlists s
      ${joinSongVersionSql}
      LEFT JOIN songs so ON CAST(so.songId AS INTEGER) = CAST(s.songId AS INTEGER)
      LEFT JOIN artist_profiles ar_set ON CAST(ar_set.artistId AS INTEGER) = CAST(s.artistId AS INTEGER)
      ${joinVersionArtistSql}
      LEFT JOIN artist_profiles ar_song ON CAST(ar_song.artistId AS INTEGER) = CAST(so.artistId AS INTEGER)
      ${whereClause}
    `;

    if (request.distinctBy === "member") {
        const ageCondition = request.conditionGroups.flatMap((group) => group.conditions)
            .find((condition) => condition.field === "performerAge");
        const age = Number.parseInt(ageCondition?.value ?? "", 10);
        const memberAgeSql = Number.isFinite(age)
            ? `AND (
                date_diff('year', TRY_CAST(CAST(p.birthday AS TEXT) AS DATE), TRY_CAST(CAST(s.date AS TEXT) AS DATE))
                - CASE WHEN strftime(TRY_CAST(CAST(s.date AS TEXT) AS DATE), '%m-%d') < strftime(TRY_CAST(CAST(p.birthday AS TEXT) AS DATE), '%m-%d') THEN 1 ELSE 0 END
              ) = ${Math.trunc(age)}`
            : "";
        const helloMemberAtPerformanceSql = `AND (
          EXISTS (
            SELECT 1 FROM artist_profiles ap_person
            WHERE CAST(ap_person.personId AS INTEGER) = CAST(p.personId AS INTEGER)
              AND COALESCE(CAST(ap_person.isHello AS BOOLEAN), FALSE)
          )
          OR EXISTS (
            SELECT 1
            FROM group_memberships gm_hello
            JOIN artist_profiles ap_group
              ON CAST(ap_group.groupId AS INTEGER) = CAST(gm_hello.groupId AS INTEGER)
             AND COALESCE(CAST(ap_group.isHello AS BOOLEAN), FALSE)
            WHERE CAST(gm_hello.personId AS INTEGER) = CAST(p.personId AS INTEGER)
              AND (COALESCE(CAST(gm_hello.joinDate AS TEXT), '') = '' OR CAST(gm_hello.joinDate AS TEXT) <= CAST(s.date AS TEXT))
              AND (COALESCE(CAST(gm_hello.leaveDate AS TEXT), '') = '' OR CAST(gm_hello.leaveDate AS TEXT) >= CAST(s.date AS TEXT))
          )
        )`;
        const memberStatusSql = request.memberScope === "currentHello"
            ? `${helloMemberAtPerformanceSql} AND COALESCE(CAST(p.memberStatus AS TEXT), '') = 'activeHello'`
            : request.memberScope === "currentHelloAndTrainees"
              ? `${helloMemberAtPerformanceSql} AND COALESCE(CAST(p.memberStatus AS TEXT), '') IN ('activeHello', 'trainee')`
              : request.memberScope === "helloOg"
                ? `${helloMemberAtPerformanceSql} AND COALESCE(CAST(p.memberStatus AS TEXT), '') = 'helloOg'`
                : request.memberScope === "all"
                  ? ""
                  : helloMemberAtPerformanceSql;
        const memberRequest = {
            ...request,
            conditionGroups: request.conditionGroups.map((group) => ({
                ...group,
                conditions: group.conditions.filter((condition) => condition.field !== "performerAge"),
            })),
        };
        const memberWhereClause = buildStatsSetlistWhereClause(memberRequest, {
            artistNameColumn: resolvedArtistNameExpr,
        });
        const memberCteSql = `WITH display_performer_tokens AS (
            SELECT
              CAST(s_display.setlistId AS INTEGER) AS setlistEntryId,
              CAST(s_display.date AS TEXT) AS performanceDate,
              regexp_replace(TRIM(token), '[（(][0-9]+人[）)]', '', 'g') AS performerToken
            FROM setlists s_display
            CROSS JOIN UNNEST(regexp_split_to_array(
              COALESCE(CAST(s_display.displayPerformerName AS TEXT), ''),
              '[・、,＆&/／\u3000×xX]+'
            )) AS split_tokens(token)
            WHERE COALESCE(TRIM(CAST(s_display.displayPerformerName AS TEXT)), '') <> ''
              AND NOT EXISTS (
                SELECT 1 FROM setlist_entry_performers sep_present
                WHERE CAST(sep_present.setlistEntryId AS INTEGER) = CAST(s_display.setlistId AS INTEGER)
              )
          ), resolved_setlist_members AS (
            SELECT DISTINCT
              CAST(sep_direct.setlistEntryId AS INTEGER) AS setlistEntryId,
              CAST(sep_direct.personId AS INTEGER) AS personId
            FROM setlist_entry_performers sep_direct
            WHERE sep_direct.personId IS NOT NULL

            UNION

            SELECT DISTINCT
              CAST(sep_group.setlistEntryId AS INTEGER) AS setlistEntryId,
              CAST(gm.personId AS INTEGER) AS personId
            FROM setlist_entry_performers sep_group
            JOIN setlists s_group
              ON CAST(s_group.setlistId AS INTEGER) = CAST(sep_group.setlistEntryId AS INTEGER)
            JOIN group_memberships gm
              ON (
                (sep_group.groupId IS NOT NULL AND CAST(gm.groupId AS INTEGER) = CAST(sep_group.groupId AS INTEGER))
                OR (
                  sep_group.groupId IS NULL
                  AND COALESCE(CAST(sep_group.groupName AS TEXT), '') <> ''
                  AND CAST(gm.groupName AS TEXT) = CAST(sep_group.groupName AS TEXT)
                )
              )
             AND (COALESCE(CAST(gm.joinDate AS TEXT), '') = '' OR CAST(gm.joinDate AS TEXT) <= CAST(s_group.date AS TEXT))
             AND (COALESCE(CAST(gm.leaveDate AS TEXT), '') = '' OR CAST(gm.leaveDate AS TEXT) >= CAST(s_group.date AS TEXT))
            WHERE sep_group.personId IS NULL

            UNION

            SELECT DISTINCT
              dpt.setlistEntryId,
              CAST(p_display.personId AS INTEGER) AS personId
            FROM display_performer_tokens dpt
            JOIN persons p_display
              ON replace(CAST(p_display.personName AS TEXT), '﨑', '崎')
               = replace(dpt.performerToken, '﨑', '崎')

            UNION

            SELECT DISTINCT
              dpt.setlistEntryId,
              CAST(gm_display.personId AS INTEGER) AS personId
            FROM display_performer_tokens dpt
            JOIN groups g_display
              ON CAST(g_display.groupName AS TEXT) = dpt.performerToken
            JOIN group_memberships gm_display
              ON CAST(gm_display.groupId AS INTEGER) = CAST(g_display.groupId AS INTEGER)
             AND (COALESCE(CAST(gm_display.joinDate AS TEXT), '') = '' OR CAST(gm_display.joinDate AS TEXT) <= dpt.performanceDate)
             AND (COALESCE(CAST(gm_display.leaveDate AS TEXT), '') = '' OR CAST(gm_display.leaveDate AS TEXT) >= dpt.performanceDate)

            UNION

            SELECT DISTINCT
              dpt.setlistEntryId,
              CAST(gm_alias.personId AS INTEGER) AS personId
            FROM display_performer_tokens dpt
            JOIN group_aliases ga_display
              ON CAST(ga_display.aliasName AS TEXT) = dpt.performerToken
             AND (COALESCE(CAST(ga_display.startDate AS TEXT), '') = '' OR CAST(ga_display.startDate AS TEXT) <= dpt.performanceDate)
             AND (COALESCE(CAST(ga_display.endDate AS TEXT), '') = '' OR CAST(ga_display.endDate AS TEXT) >= dpt.performanceDate)
            JOIN group_memberships gm_alias
              ON CAST(gm_alias.groupId AS INTEGER) = CAST(ga_display.groupId AS INTEGER)
             AND (COALESCE(CAST(gm_alias.joinDate AS TEXT), '') = '' OR CAST(gm_alias.joinDate AS TEXT) <= dpt.performanceDate)
             AND (COALESCE(CAST(gm_alias.leaveDate AS TEXT), '') = '' OR CAST(gm_alias.leaveDate AS TEXT) >= dpt.performanceDate)
          )`;
        const memberFromSql = `
          FROM setlists s
          ${joinSongVersionSql}
          LEFT JOIN songs so ON CAST(so.songId AS INTEGER) = CAST(s.songId AS INTEGER)
          LEFT JOIN artist_profiles ar_set ON CAST(ar_set.artistId AS INTEGER) = CAST(s.artistId AS INTEGER)
          ${joinVersionArtistSql}
          LEFT JOIN artist_profiles ar_song ON CAST(ar_song.artistId AS INTEGER) = CAST(so.artistId AS INTEGER)
          JOIN resolved_setlist_members rsm ON CAST(rsm.setlistEntryId AS INTEGER) = CAST(s.setlistId AS INTEGER)
          JOIN persons p ON CAST(p.personId AS INTEGER) = CAST(rsm.personId AS INTEGER)
          ${memberWhereClause}
          ${memberAgeSql}
          ${memberStatusSql}
        `;
        const countResult = await conn.query(`${memberCteSql} SELECT COUNT(DISTINCT CAST(p.personId AS INTEGER)) AS total ${memberFromSql}`);
        const total = toInt((countResult.toArray()[0] as Record<string, unknown> | undefined)?.total);
        const totalPages = Math.max(1, Math.ceil(total / limit));
        const result = await conn.query(`${memberCteSql}
          SELECT
            CAST(s.setlistId AS INTEGER) AS setlistId, CAST(s.stageId AS INTEGER) AS stageId,
            CAST(s.eventId AS INTEGER) AS eventId, CAST(COALESCE(s.eventName, '') AS TEXT) AS eventName,
            CAST(COALESCE(s.venueId, 0) AS INTEGER) AS venueId, ${duckdbSetlistVenueNameExpr("s")} AS venueName,
            CAST(s.date AS TEXT) AS date, CAST(COALESCE(s.section, '') AS TEXT) AS sectionName,
            CAST(p.personName AS TEXT) AS performerName,
            CAST(COALESCE(so.songId, s.songId, 0) AS INTEGER) AS songId,
            CAST(COALESCE(so.songName, s.songName, '') AS TEXT) AS songName,
            ${resolvedArtistIdExpr} AS artistId, ${resolvedArtistNameExpr} AS artistName,
            CAST(p.personId AS INTEGER) AS memberId, CAST(p.personName AS TEXT) AS memberName
          ${memberFromSql}
          QUALIFY ROW_NUMBER() OVER (PARTITION BY CAST(p.personId AS INTEGER) ORDER BY CAST(s.date AS TEXT) ASC, CAST(s.setlistId AS INTEGER) ASC) = 1
          ORDER BY memberName ASC
          LIMIT ${limit} OFFSET ${offset}
        `);
        const rows = (result.toArray() as Array<Record<string, unknown>>).map((row, index) => ({
            rank: offset + index + 1, setlistId: toInt(row.setlistId), stageId: toInt(row.stageId), eventId: toInt(row.eventId),
            eventName: toText(row.eventName), venueId: toInt(row.venueId) || null, venueName: toText(row.venueName) || null,
            date: toText(row.date) || null, sectionName: toText(row.sectionName) || null, performerName: toText(row.performerName) || null,
            songId: toInt(row.songId) || null, songName: toText(row.songName) || null, artistId: toInt(row.artistId) || null,
            artistName: toText(row.artistName) || null, memberId: toInt(row.memberId) || null, memberName: toText(row.memberName) || null,
        }));
        return { rows, total, page, limit, totalPages };
    }

    if (request.distinctBy === "song") {
        const countResult = await conn.query(`SELECT COUNT(DISTINCT CAST(COALESCE(so.songId, s.songId) AS INTEGER)) AS total ${fromSql}`);
        const total = toInt((countResult.toArray()[0] as Record<string, unknown> | undefined)?.total);
        const totalPages = Math.max(1, Math.ceil(total / limit));
        const result = await conn.query(`
          SELECT CAST(s.setlistId AS INTEGER) AS setlistId, CAST(s.stageId AS INTEGER) AS stageId,
            CAST(s.eventId AS INTEGER) AS eventId, CAST(COALESCE(s.eventName, '') AS TEXT) AS eventName,
            CAST(COALESCE(s.venueId, 0) AS INTEGER) AS venueId, ${duckdbSetlistVenueNameExpr("s")} AS venueName,
            CAST(s.date AS TEXT) AS date, CAST(COALESCE(s.section, '') AS TEXT) AS sectionName,
            CAST(COALESCE(s.displayPerformerName, '') AS TEXT) AS performerName,
            CAST(COALESCE(so.songId, s.songId, 0) AS INTEGER) AS songId,
            CAST(COALESCE(so.songName, s.songName, '') AS TEXT) AS songName,
            ${resolvedArtistIdExpr} AS artistId, ${resolvedArtistNameExpr} AS artistName
          ${fromSql}
          QUALIFY ROW_NUMBER() OVER (PARTITION BY CAST(COALESCE(so.songId, s.songId) AS INTEGER) ORDER BY CAST(s.date AS TEXT) ASC, CAST(s.setlistId AS INTEGER) ASC) = 1
          ORDER BY songName ASC LIMIT ${limit} OFFSET ${offset}
        `);
        const rows = (result.toArray() as Array<Record<string, unknown>>).map((row, index) => ({
            rank: offset + index + 1, setlistId: toInt(row.setlistId), stageId: toInt(row.stageId), eventId: toInt(row.eventId), eventName: toText(row.eventName),
            venueId: toInt(row.venueId) || null, venueName: toText(row.venueName) || null, date: toText(row.date) || null,
            sectionName: toText(row.sectionName) || null, performerName: toText(row.performerName) || null, songId: toInt(row.songId) || null,
            songName: toText(row.songName) || null, artistId: toInt(row.artistId) || null, artistName: toText(row.artistName) || null,
        }));
        return { rows, total, page, limit, totalPages };
    }

    const countResult = await conn.query(`
      SELECT COUNT(*) AS total
      ${fromSql}
    `);
    const total = toInt((countResult.toArray()[0] as Record<string, unknown> | undefined)?.total);
    const totalPages = Math.max(1, Math.ceil(total / limit));

    const result = await conn.query(`
      SELECT
        CAST(s.setlistId AS INTEGER) AS setlistId,
        CAST(s.stageId AS INTEGER) AS stageId,
        CAST(s.eventId AS INTEGER) AS eventId,
        CAST(COALESCE(CAST(s.eventName AS TEXT), '') AS TEXT) AS eventName,
        CAST(COALESCE(CAST(s.venueId AS INTEGER), 0) AS INTEGER) AS venueId,
        ${duckdbSetlistVenueNameExpr("s")} AS venueName,
        CAST(COALESCE(CAST(s.date AS TEXT), '') AS TEXT) AS date,
        CAST(COALESCE(CAST(s.section AS TEXT), '') AS TEXT) AS sectionName,
        CAST(COALESCE(CAST(s.displayPerformerName AS TEXT), '') AS TEXT) AS performerName,
        CAST(COALESCE(CAST(so.songId AS INTEGER), CAST(s.songId AS INTEGER), 0) AS INTEGER) AS songId,
        CAST(COALESCE(CAST(so.songName AS TEXT), CAST(s.songName AS TEXT), '') AS TEXT) AS songName,
        ${resolvedArtistIdExpr} AS artistId,
        ${resolvedArtistNameExpr} AS artistName
      ${fromSql}
      ORDER BY CAST(s.date AS TEXT) ${sortOrder}, CAST(s.eventId AS INTEGER) ${sortOrder}, CAST(s.stageId AS INTEGER) ${sortOrder}, CAST(s.musicOrder AS INTEGER) ASC, CAST(s.setlistId AS INTEGER) ASC
      LIMIT ${limit}
      OFFSET ${offset}
    `);

    const rows = (result.toArray() as Array<Record<string, unknown>>).map((row, index) => ({
        rank: offset + index + 1,
        setlistId: toInt(row.setlistId),
        stageId: toInt(row.stageId),
        eventId: toInt(row.eventId),
        eventName: toText(row.eventName),
        venueId: row.venueId === null || row.venueId === undefined ? null : toInt(row.venueId),
        venueName: row.venueName ? toText(row.venueName) : null,
        date: row.date ? toText(row.date) : null,
        sectionName: row.sectionName ? toText(row.sectionName) : null,
        performerName: row.performerName ? toText(row.performerName) : null,
        songId: row.songId === null || row.songId === undefined ? null : toInt(row.songId),
        songName: row.songName ? toText(row.songName) : null,
        artistId: row.artistId === null || row.artistId === undefined ? null : toInt(row.artistId),
        artistName: row.artistName ? toText(row.artistName) : null,
    }));

    return {
        rows,
        total,
        page,
        limit,
        totalPages,
    };
};

const memberStatusFilterForScope = (scope: StatsAttributeRankingRequest["memberScope"]): string | null => {
    if (!scope || scope === "currentHello") {
        return "COALESCE(CAST(p.memberStatus AS TEXT), '') = 'activeHello'";
    }
    if (scope === "currentHelloAndTrainees") {
        return "COALESCE(CAST(p.memberStatus AS TEXT), '') IN ('activeHello', 'trainee')";
    }
    if (scope === "helloHistory") {
        return "COALESCE(CAST(p.memberStatus AS TEXT), '') IN ('activeHello', 'trainee', 'helloOg')";
    }
    if (scope === "helloOg") {
        return "COALESCE(CAST(p.memberStatus AS TEXT), '') = 'helloOg'";
    }
    return null;
};

const buildStatsAttributeMemberCondition = (
    field: string,
    method: string,
    value: string,
    memberBirthplaceExpr: string,
): string => {
    if (!value.trim()) return "";
    const textMethod =
        method === "exact" ||
        method === "notContains" ||
        method === "notExact" ||
        method === "startsWith" ||
        method === "endsWith"
            ? method
            : "contains";
    if (field === "memberStatus") {
        const status = escapeSqlLiteral(value.trim());
        return `COALESCE(CAST(p.memberStatus AS TEXT), '') = '${status}'`;
    }
    if (field === "performerName") {
        return buildSongMatch("COALESCE(CAST(p.personName AS TEXT), '')", value, textMethod);
    }
    if (field === "performerGroupName") {
        return `EXISTS (
          SELECT 1
          FROM group_memberships gm_filter
          WHERE CAST(gm_filter.personId AS INTEGER) = CAST(p.personId AS INTEGER)
            AND ${buildSongMatch("COALESCE(CAST(gm_filter.groupName AS TEXT), '')", value, textMethod)}
        )`;
    }
    if (field === "prefectureId") {
        const ids = value.split(",").map((item) => Number(item.trim())).filter((id) => Number.isInteger(id) && id > 0);
        if (ids.length === 0) return "";
        return `${memberBirthplaceExpr} IN (
          SELECT CAST(prefectureName AS TEXT)
          FROM prefectures
          WHERE CAST(prefectureId AS INTEGER) IN (${ids.join(",")})
        )`;
    }
    if (field === "prefectureName") {
        return buildSongMatch(`COALESCE(${memberBirthplaceExpr}, '')`, value, textMethod);
    }
    if (field === "bloodType") {
        return buildSongMatch("COALESCE(CAST(msi.bloodType AS TEXT), '')", value, textMethod);
    }
    if (field === "generation") {
        return buildSongMatch("COALESCE(CAST(msi.generationsText AS TEXT), '')", value, textMethod);
    }
    if (field === "roleName") {
        return buildSongMatch("COALESCE(CAST(msi.rolesText AS TEXT), '')", value, textMethod);
    }
    if (field === "colorName") {
        return `EXISTS (
          SELECT 1
          FROM member_colors mc_filter
          WHERE CAST(mc_filter.personId AS INTEGER) = CAST(p.personId AS INTEGER)
            AND ${buildSongMatch("COALESCE(CAST(mc_filter.colorName AS TEXT), '')", value, textMethod)}
        )`;
    }
    return "";
};

const buildStatsAttributeMemberFilters = (
    request: StatsAttributeRankingRequest,
    memberBirthplaceExpr: string,
): string[] => {
    const filters: string[] = [];
    const scopeFilter = memberStatusFilterForScope(request.memberScope);
    if (scopeFilter) filters.push(scopeFilter);

    const birthdayExpr = "CAST(p.birthday AS TEXT)";
    if (request.memberBirthdayFrom?.trim()) {
        filters.push(`COALESCE(${birthdayExpr}, '') >= '${escapeSqlLiteral(request.memberBirthdayFrom.trim())}'`);
    }
    if (request.memberBirthdayTo?.trim()) {
        filters.push(`COALESCE(${birthdayExpr}, '') <= '${escapeSqlLiteral(request.memberBirthdayTo.trim())}'`);
    }
    const birthMonths = Array.isArray(request.memberBirthMonths)
        ? [...new Set(request.memberBirthMonths.filter((month) => Number.isInteger(month) && month >= 1 && month <= 12))]
        : [];
    if (birthMonths.length > 0) {
        filters.push("COALESCE(TRIM(CAST(p.birthday AS TEXT)), '') <> ''");
        filters.push(`CAST(substr(${birthdayExpr}, 6, 2) AS INTEGER) IN (${birthMonths.join(",")})`);
    }

    const groups = Array.isArray(request.conditionGroups) ? request.conditionGroups : [];
    for (const group of groups) {
        const conditions = Array.isArray(group.conditions)
            ? group.conditions
                  .map((condition) =>
                      buildStatsAttributeMemberCondition(
                          condition.field,
                          condition.method,
                          condition.value,
                          memberBirthplaceExpr,
                      ),
                  )
                  .filter(Boolean)
            : [];
        if (conditions.length === 0) continue;
        const join = group.conditionJoin === "or" ? " OR " : " AND ";
        filters.push(`(${conditions.join(join)})`);
    }
    return filters;
};

export const searchStatsAttributeRanking = async (
    conn: duckdb.AsyncDuckDBConnection,
    request: StatsAttributeRankingRequest,
): Promise<SongRankingResponse> => {
    const page = Math.max(1, request.page);
    const limit = Math.max(1, Math.min(100, request.limit));
    const offset = (page - 1) * limit;
    const sortOrder = request.sortOrder === "asc" ? "ASC" : "DESC";
    const dateFrom = request.dateFrom.trim();
    const dateTo = request.dateTo.trim();
    const dateFilters: string[] = [];
    if (dateFrom) dateFilters.push(`CAST(s.date AS TEXT) >= '${escapeSqlLiteral(dateFrom)}'`);
    if (dateTo) dateFilters.push(`CAST(s.date AS TEXT) <= '${escapeSqlLiteral(dateTo)}'`);
    const stageDateWhere = dateFilters.length > 0 ? `WHERE ${dateFilters.join(" AND ")}` : "";

    const memberBirthplaceExpr = `COALESCE(
      NULLIF(CAST(p.prefectureName AS TEXT), ''),
      NULLIF(
        regexp_extract(
          regexp_replace(COALESCE(CAST(p.birthPlaceText AS TEXT), ''), '^.*/', ''),
          '(北海道|東京都|京都府|大阪府|[^\\\\s]+県)',
          1
        ),
        ''
      )
    )`;
    const memberFilters = buildStatsAttributeMemberFilters(request, memberBirthplaceExpr);
    const memberWhere = memberFilters.length > 0 ? `WHERE ${memberFilters.join(" AND ")}` : "";
    const currentColorOnly = !request.memberScope || request.memberScope === "currentHello";
    const colorActivityFilters = currentColorOnly
        ? [
              "(gm.groupPersonId IS NULL OR gm.leaveDate IS NULL OR CAST(gm.leaveDate AS TEXT) = '')",
              "(mc.endDate IS NULL OR CAST(mc.endDate AS TEXT) = '')",
          ]
        : [];
    const colorActivitySql = colorActivityFilters.length > 0
        ? `${memberWhere ? "AND" : "WHERE"} ${colorActivityFilters.join(" AND ")}`
        : "";
    const colorNameSql = `${memberWhere || colorActivitySql ? "AND" : "WHERE"} COALESCE(TRIM(CAST(mc.colorName AS TEXT)), '') <> ''`;
    const colorFamilyExpr = `CASE
      WHEN regexp_matches(COALESCE(CAST(mc.colorName AS TEXT), ''), 'グリーン|緑|ミント|エメラルド|ライム|メロン') THEN 'グリーン系'
      WHEN regexp_matches(COALESCE(CAST(mc.colorName AS TEXT), ''), 'レッド|赤|ワイン|ルビー|りんご') THEN 'レッド系'
      WHEN regexp_matches(COALESCE(CAST(mc.colorName AS TEXT), ''), 'ブルー|青|水色|シアン|ネイビー|ターコイズ|紺') THEN 'ブルー系'
      WHEN regexp_matches(COALESCE(CAST(mc.colorName AS TEXT), ''), 'ピンク|桃|ローズ|サーモン|ピーチ') THEN 'ピンク系'
      WHEN regexp_matches(COALESCE(CAST(mc.colorName AS TEXT), ''), 'イエロー|黄|ゴールド|デイジー|ハニー|マスタード|レモン') THEN 'イエロー系'
      WHEN regexp_matches(COALESCE(CAST(mc.colorName AS TEXT), ''), 'オレンジ|橙') THEN 'オレンジ系'
      WHEN regexp_matches(COALESCE(CAST(mc.colorName AS TEXT), ''), 'パープル|紫|ラベンダー|バイオレット') THEN 'パープル系'
      WHEN regexp_matches(COALESCE(CAST(mc.colorName AS TEXT), ''), 'ホワイト|白|アイボリー') THEN 'ホワイト系'
      WHEN regexp_matches(COALESCE(CAST(mc.colorName AS TEXT), ''), 'ブラック|黒') THEN 'ブラック系'
      WHEN regexp_matches(COALESCE(CAST(mc.colorName AS TEXT), ''), 'ブラウン|茶|ベージュ|チョコレート|ミルクティー') THEN 'ブラウン系'
      WHEN regexp_matches(COALESCE(CAST(mc.colorName AS TEXT), ''), 'グレー|灰|シルバー') THEN 'グレー系'
      ELSE CAST(mc.colorName AS TEXT) || '系'
    END`;

    const sourceSql = (() => {
        if (request.rankingBy === "memberBirthplace") {
            return `
              SELECT
                CAST(NULL AS INTEGER) AS entityId,
                CAST(${memberBirthplaceExpr} AS TEXT) AS entityName,
                COUNT(DISTINCT CAST(p.personId AS INTEGER)) AS totalPerformances,
                COUNT(DISTINCT CAST(p.personId AS INTEGER)) AS totalStages,
                COUNT(DISTINCT CAST(p.personId AS INTEGER)) AS totalEvents,
                CAST(NULL AS TEXT) AS lastPerformedDate
              FROM persons p
              LEFT JOIN member_search_index msi
                ON CAST(msi.personId AS INTEGER) = CAST(p.personId AS INTEGER)
              ${memberWhere}
              ${memberWhere ? "AND" : "WHERE"} COALESCE(${memberBirthplaceExpr}, '') <> ''
              GROUP BY ${memberBirthplaceExpr}
            `;
        }
        if (request.rankingBy === "memberJoinAge") {
            return `
              SELECT
                CAST(p.personId AS INTEGER) AS entityId,
                CAST(p.personName AS TEXT) AS entityName,
                CAST(date_diff('day', TRY_CAST(CAST(p.birthday AS TEXT) AS DATE), TRY_CAST(CAST(p.hpJoinDate AS TEXT) AS DATE)) AS INTEGER) AS totalPerformances,
                CAST(date_diff('year', TRY_CAST(CAST(p.birthday AS TEXT) AS DATE), TRY_CAST(CAST(p.hpJoinDate AS TEXT) AS DATE))
                  - CASE WHEN strftime(TRY_CAST(CAST(p.hpJoinDate AS TEXT) AS DATE), '%m-%d') < strftime(TRY_CAST(CAST(p.birthday AS TEXT) AS DATE), '%m-%d') THEN 1 ELSE 0 END AS INTEGER) AS joinAgeYears,
                CAST(date_diff('day',
                  TRY_CAST(CAST(p.birthday AS TEXT) AS DATE) + INTERVAL (
                    date_diff('year', TRY_CAST(CAST(p.birthday AS TEXT) AS DATE), TRY_CAST(CAST(p.hpJoinDate AS TEXT) AS DATE))
                    - CASE WHEN strftime(TRY_CAST(CAST(p.hpJoinDate AS TEXT) AS DATE), '%m-%d') < strftime(TRY_CAST(CAST(p.birthday AS TEXT) AS DATE), '%m-%d') THEN 1 ELSE 0 END
                  ) YEAR,
                  TRY_CAST(CAST(p.hpJoinDate AS TEXT) AS DATE)
                ) AS INTEGER) AS joinAgeDays,
                CAST(0 AS INTEGER) AS totalStages,
                CAST(0 AS INTEGER) AS totalEvents,
                CAST(p.hpJoinDate AS TEXT) AS lastPerformedDate
              FROM persons p
              LEFT JOIN member_search_index msi ON CAST(msi.personId AS INTEGER) = CAST(p.personId AS INTEGER)
              ${memberWhere}
              ${memberWhere ? "AND" : "WHERE"} TRY_CAST(CAST(p.birthday AS TEXT) AS DATE) IS NOT NULL
                AND TRY_CAST(CAST(p.hpJoinDate AS TEXT) AS DATE) IS NOT NULL
            `;
        }
        if (request.rankingBy === "venuePrefecture") {
            return `
              WITH stage_scope AS (
                SELECT DISTINCT
                  CAST(s.venueId AS INTEGER) AS venueId,
                  CAST(s.stageId AS INTEGER) AS stageId,
                  CAST(s.eventId AS INTEGER) AS eventId,
                  CAST(s.date AS TEXT) AS date,
                  COALESCE(CAST(s.prefectureId AS INTEGER), 0) AS prefectureId,
                  COALESCE(CAST(pr.prefectureName AS TEXT), CAST(v.prefectureName AS TEXT), '') AS prefectureName
                FROM stages s
                LEFT JOIN venues v ON CAST(v.venueId AS INTEGER) = CAST(s.venueId AS INTEGER)
                LEFT JOIN prefectures pr
                  ON CAST(pr.prefectureId AS INTEGER) = COALESCE(CAST(s.prefectureId AS INTEGER), 0)
                ${stageDateWhere}
              )
              SELECT
                CAST(prefectureId AS INTEGER) AS entityId,
                CAST(prefectureName AS TEXT) AS entityName,
                COUNT(DISTINCT venueId) AS totalPerformances,
                COUNT(DISTINCT stageId) AS totalStages,
                COUNT(DISTINCT eventId) AS totalEvents,
                CAST(MAX(date) AS TEXT) AS lastPerformedDate
              FROM stage_scope
              WHERE COALESCE(prefectureName, '') <> ''
                AND venueId IS NOT NULL
                AND venueId > 0
              GROUP BY prefectureId, prefectureName
            `;
        }
        const colorEntityExpr = request.rankingBy === "memberColorFamily" ? colorFamilyExpr : "CAST(mc.colorName AS TEXT)";
        return `
          SELECT
            CAST(NULL AS INTEGER) AS entityId,
            CAST(${colorEntityExpr} AS TEXT) AS entityName,
            COUNT(DISTINCT CAST(p.personId AS INTEGER)) AS totalPerformances,
            COUNT(DISTINCT CAST(p.personId AS INTEGER)) AS totalStages,
            COUNT(DISTINCT CAST(p.personId AS INTEGER)) AS totalEvents,
            CAST(NULL AS TEXT) AS lastPerformedDate
          FROM member_colors mc
          JOIN persons p
            ON CAST(p.personId AS INTEGER) = CAST(mc.personId AS INTEGER)
          LEFT JOIN group_memberships gm
            ON CAST(gm.groupPersonId AS INTEGER) = CAST(mc.groupPersonId AS INTEGER)
          LEFT JOIN member_search_index msi
            ON CAST(msi.personId AS INTEGER) = CAST(p.personId AS INTEGER)
          ${memberWhere}
          ${colorActivitySql}
          ${colorNameSql}
          GROUP BY ${colorEntityExpr}
        `;
    })();

    const result = await conn.query(`
      SELECT source_rows.*, COUNT(*) OVER () AS total_count
      FROM (${sourceSql}) source_rows
      ORDER BY totalPerformances ${sortOrder}, entityName ASC
      LIMIT ${limit}
      OFFSET ${offset}
    `);
    const rawRows = result.toArray() as Array<Record<string, unknown>>;
    let total = toInt(rawRows[0]?.total_count);
    // A direct URL can request a page beyond the last row before the UI has a
    // chance to clamp it. Preserve the exact total for that uncommon path.
    if (rawRows.length === 0 && offset > 0) {
        const countResult = await conn.query(`
          SELECT COUNT(*) AS total
          FROM (${sourceSql}) source_rows
        `);
        total = toInt(
            (countResult.toArray()[0] as Record<string, unknown> | undefined)?.total,
        );
    }
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const rows = rawRows.map((row, index) => ({
        rank: offset + index + 1,
        entityType: request.rankingBy,
        entityId: row.entityId === null || row.entityId === undefined ? null : toInt(row.entityId),
        entityName: toText(row.entityName),
        songId: null,
        songName: null,
        artistId: null,
        artistName: null,
        totalPerformances: toInt(row.totalPerformances),
        totalStages: toInt(row.totalStages),
        totalEvents: toInt(row.totalEvents),
        lastPerformedDate: row.lastPerformedDate ? toText(row.lastPerformedDate) : null,
        joinAgeYears: row.joinAgeYears === null || row.joinAgeYears === undefined ? null : toInt(row.joinAgeYears),
        joinAgeDays: row.joinAgeDays === null || row.joinAgeDays === undefined ? null : toInt(row.joinAgeDays),
    }));

    return {
        rows,
        total,
        page,
        limit,
        totalPages,
    };
};
