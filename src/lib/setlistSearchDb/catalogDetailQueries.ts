import { ARTIST_SONG_LIMIT_MAX, LIMIT_MIN, RELATED_EVENT_LIMIT_MAX, SONG_SETLIST_LIMIT_MAX, normalizePerformerCountKind } from "./detailQueryUtils";
import { clampInt, toInt, toSafePositiveInt, toText } from "./queryUtils";
import { hasTableColumnAsync } from "./tableSchemaCache";
import { duckdbSetlistVenueNameExpr } from "./venueDisplayNameSql";

import type { AlbumDetail, AlbumTrack, ArtistDetail, CreatorDetail, CreatorRole, CreatorSongRow, SetlistDetail, SongDetail, SongPerformerCount, SongSearchResponse, SongTopPercentiles, SongVersionDetail, VenueDetail } from "./types";
import type * as duckdb from "@duckdb/duckdb-wasm";

const hasColumn = hasTableColumnAsync;

export const getRelatedSetlistsBySong = async (
    conn: duckdb.AsyncDuckDBConnection,
    songId: number,
    limit?: number,
): Promise<SetlistDetail[]> => {
    const safeSongId = toSafePositiveInt(songId);
    const safeLimit =
        typeof limit === "number" && Number.isFinite(limit) && limit > 0
            ? Math.floor(limit)
            : null;
    const limitClause = safeLimit ? `LIMIT ${safeLimit}` : "";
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
      CAST(sl.eventTagsJson AS TEXT) AS eventTagsJson,
      CAST(sl.prefectureId AS INTEGER) AS prefectureId,
      CAST(pr.prefectureName AS TEXT) AS prefectureName
    FROM setlists sl
    LEFT JOIN prefectures pr
      ON CAST(pr.prefectureId AS INTEGER) = CAST(sl.prefectureId AS INTEGER)
    WHERE sl.songId = ${safeSongId}
    ORDER BY sl.date DESC, sl.setlistId DESC
    ${limitClause}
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
        prefectureId:
            row.prefectureId === null || row.prefectureId === undefined
                ? null
                : toInt(row.prefectureId),
        prefectureName: row.prefectureName ? toText(row.prefectureName) : null,
    }));
};

export const getSongDetail = async (
    conn: duckdb.AsyncDuckDBConnection,
    songId: number,
): Promise<SongDetail | null> => {
    const safeSongId = toSafePositiveInt(songId);
    const hasDefaultStreamingSongVersionId = await hasColumn(
        conn,
        "songs",
        "defaultStreamingSongVersionId",
    );
    const defaultStreamingSongVersionIdSelect = hasDefaultStreamingSongVersionId
        ? "CAST(defaultStreamingSongVersionId AS INTEGER) AS defaultStreamingSongVersionId,"
        : "CAST(NULL AS INTEGER) AS defaultStreamingSongVersionId,";
    const result = await conn.query(`
    SELECT
      CAST(songId AS INTEGER) AS songId,
      CAST(songName AS TEXT) AS songName,
      CAST(artistId AS INTEGER) AS artistId,
      CAST(artistName AS TEXT) AS artistName,
      ${defaultStreamingSongVersionIdSelect}
      CAST(totalPerformances AS INTEGER) AS totalPerformances,
      CAST(totalStages AS INTEGER) AS totalStages,
      CAST(totalEvents AS INTEGER) AS totalEvents,
      CAST(lastPerformedDate AS TEXT) AS lastPerformedDate
    FROM songs
    WHERE songId = ${safeSongId}
    LIMIT 1
  `);
    const row = result.toArray()[0] as Record<string, unknown> | undefined;
    if (!row) {
        return null;
    }
    return {
        songId: toInt(row.songId),
        songName: toText(row.songName),
        artistId: toInt(row.artistId),
        artistName: toText(row.artistName),
        defaultStreamingSongVersionId:
            row.defaultStreamingSongVersionId === null ||
            row.defaultStreamingSongVersionId === undefined
                ? null
                : toInt(row.defaultStreamingSongVersionId),
        totalPerformances: toInt(row.totalPerformances),
        totalStages: toInt(row.totalStages),
        totalEvents: toInt(row.totalEvents),
        lastPerformedDate: row.lastPerformedDate
            ? toText(row.lastPerformedDate)
            : null,
    };
};

export const getSongSetlists = async (
    conn: duckdb.AsyncDuckDBConnection,
    songId: number,
    limit?: number,
): Promise<SetlistDetail[]> => {
    return getRelatedSetlistsBySong(conn, songId, limit);
};

export const getSongPerformerCounts = async (
    conn: duckdb.AsyncDuckDBConnection,
    songId: number,
    limit?: number,
): Promise<SongPerformerCount[]> => {
    const safeSongId = toSafePositiveInt(songId);
    const limitClause = limit === undefined
        ? ""
        : `LIMIT ${Math.min(Math.max(Math.floor(limit), 1), 1000)}`;
    const result = await conn.query(`
      WITH identified_performer_rows AS (
        SELECT
          CAST(sep.setlistEntryId AS INTEGER) AS setlistEntryId,
          CAST(sep.personId AS INTEGER) AS personId,
          CAST(sep.groupId AS INTEGER) AS groupId,
          CAST(COALESCE(
            NULLIF(TRIM(CAST(p.personName AS TEXT)), ''),
            NULLIF(TRIM(CAST(sep.personName AS TEXT)), ''),
            NULLIF(TRIM(CAST(g.groupName AS TEXT)), ''),
            NULLIF(TRIM(CAST(sep.groupName AS TEXT)), ''),
            NULLIF(TRIM(CAST(sep.performerName AS TEXT)), '')
          ) AS TEXT) AS performerName,
          CAST(CASE
            WHEN CAST(sep.personId AS INTEGER) IS NOT NULL THEN 'person'
            WHEN CAST(sep.groupId AS INTEGER) IS NOT NULL THEN 'group'
            ELSE 'text'
          END AS TEXT) AS performerType
        FROM setlist_entry_performers sep
        JOIN setlists sl
          ON CAST(sl.setlistId AS INTEGER) = CAST(sep.setlistEntryId AS INTEGER)
        LEFT JOIN persons p ON CAST(p.personId AS INTEGER) = CAST(sep.personId AS INTEGER)
        LEFT JOIN groups g ON CAST(g.groupId AS INTEGER) = CAST(sep.groupId AS INTEGER)
        WHERE CAST(sl.songId AS INTEGER) = ${safeSongId}
          AND (
            CAST(sep.personId AS INTEGER) IS NOT NULL
            OR CAST(sep.groupId AS INTEGER) IS NOT NULL
          )
      ),
      unresolved_display_rows AS (
        SELECT
          CAST(sl.setlistId AS INTEGER) AS setlistEntryId,
          CAST(COALESCE(
            NULLIF(TRIM(CAST(sl.displayPerformerName AS TEXT)), ''),
            MAX(NULLIF(TRIM(CAST(sep.performerName AS TEXT)), ''))
          ) AS TEXT) AS performerName
        FROM setlists sl
        LEFT JOIN setlist_entry_performers sep
          ON CAST(sep.setlistEntryId AS INTEGER) = CAST(sl.setlistId AS INTEGER)
        WHERE CAST(sl.songId AS INTEGER) = ${safeSongId}
          AND NOT EXISTS (
            SELECT 1
            FROM setlist_entry_performers identified_sep
            WHERE CAST(identified_sep.setlistEntryId AS INTEGER) = CAST(sl.setlistId AS INTEGER)
              AND (
                CAST(identified_sep.personId AS INTEGER) IS NOT NULL
                OR CAST(identified_sep.groupId AS INTEGER) IS NOT NULL
              )
          )
        GROUP BY sl.setlistId, sl.displayPerformerName
      ),
      performer_counts AS (
        SELECT
          personId,
          groupId,
          performerName,
          performerType,
          COUNT(DISTINCT setlistEntryId) AS count
        FROM identified_performer_rows
        WHERE performerName IS NOT NULL
        GROUP BY personId, groupId, performerName, performerType

        UNION ALL

        SELECT
          NULL AS personId,
          NULL AS groupId,
          performerName,
          'text' AS performerType,
          COUNT(DISTINCT setlistEntryId) AS count
        FROM unresolved_display_rows
        WHERE performerName IS NOT NULL
        GROUP BY performerName
      )
      SELECT
        personId,
        groupId,
        performerName,
        performerType,
        count
      FROM performer_counts
      ORDER BY count DESC, performerName ASC
      ${limitClause}
    `);
    return (result.toArray() as Array<Record<string, unknown>>).map((row) => ({
        performerName: toText(row.performerName),
        count: toInt(row.count),
        performerType: normalizePerformerCountKind(row.performerType),
        personId:
            row.personId === null || row.personId === undefined ? null : toInt(row.personId),
        groupId:
            row.groupId === null || row.groupId === undefined ? null : toInt(row.groupId),
    }));
};

export const getSongTopPercentiles = async (
    conn: duckdb.AsyncDuckDBConnection,
    songId: number,
): Promise<SongTopPercentiles | null> => {
    const safeSongId = toSafePositiveInt(songId);
    const fetchByCachedMetrics = async () =>
        conn.query(`
      WITH target AS (
        SELECT
          songId,
          totalPerformances,
          totalEvents,
          totalVenues,
          totalTagKinds
        FROM song_metrics
        WHERE songId = ${safeSongId}
        LIMIT 1
      ),
      summary AS (
        SELECT COUNT(*) AS totalSongs
        FROM song_metrics
      )
      SELECT
        CAST(summary.totalSongs AS INTEGER) AS totalSongs,
        CAST((
          SELECT COUNT(*)
          FROM song_metrics p, target t
          WHERE p.totalPerformances >= t.totalPerformances
        ) AS INTEGER) AS performanceRank,
        CAST((
          SELECT COUNT(*)
          FROM song_metrics p, target t
          WHERE p.totalEvents >= t.totalEvents
        ) AS INTEGER) AS eventRank,
        CAST((
          SELECT COUNT(*)
          FROM song_metrics p, target t
          WHERE p.totalVenues >= t.totalVenues
        ) AS INTEGER) AS venueRank,
        CAST((
          SELECT COUNT(*)
          FROM song_metrics p, target t
          WHERE p.totalTagKinds >= t.totalTagKinds
        ) AS INTEGER) AS tagKindsRank
      FROM summary
      JOIN target ON TRUE
      LIMIT 1
    `);
    const fetchByLegacyScan = async () =>
        conn.query(`
      WITH target_song AS (
        SELECT
          CAST(songId AS INTEGER) AS songId,
          CAST(totalPerformances AS INTEGER) AS totalPerformances,
          CAST(totalEvents AS INTEGER) AS totalEvents
        FROM songs
        WHERE CAST(songId AS INTEGER) = ${safeSongId}
        LIMIT 1
      ),
      venue_counts AS (
        SELECT
          CAST(songId AS INTEGER) AS songId,
          COUNT(DISTINCT CAST(venueId AS INTEGER)) AS totalVenues
        FROM setlists
        GROUP BY CAST(songId AS INTEGER)
      ),
      tag_kinds AS (
        SELECT
          tag_rows.songId AS songId,
          COUNT(DISTINCT tag_rows.tagName) AS totalTagKinds
        FROM (
          SELECT
            CAST(sl.songId AS INTEGER) AS songId,
            trim(BOTH '"' FROM CAST(j.value AS TEXT)) AS tagName
          FROM setlists sl
          CROSS JOIN json_each(TRY_CAST(sl.eventTagsJson AS JSON)) AS j
        ) tag_rows
        WHERE tag_rows.tagName <> ''
          AND lower(tag_rows.tagName) <> 'null'
        GROUP BY tag_rows.songId
      ),
      target AS (
        SELECT
          t.songId AS songId,
          t.totalPerformances AS totalPerformances,
          t.totalEvents AS totalEvents,
          CAST(COALESCE(v.totalVenues, 0) AS INTEGER) AS totalVenues,
          CAST(COALESCE(k.totalTagKinds, 0) AS INTEGER) AS totalTagKinds
        FROM target_song t
        LEFT JOIN venue_counts v ON CAST(v.songId AS INTEGER) = CAST(t.songId AS INTEGER)
        LEFT JOIN tag_kinds k ON CAST(k.songId AS INTEGER) = CAST(t.songId AS INTEGER)
      ),
      population AS (
        SELECT
          CAST(s.songId AS INTEGER) AS songId,
          CAST(s.totalPerformances AS INTEGER) AS totalPerformances,
          CAST(s.totalEvents AS INTEGER) AS totalEvents,
          CAST(COALESCE(v.totalVenues, 0) AS INTEGER) AS totalVenues,
          CAST(COALESCE(k.totalTagKinds, 0) AS INTEGER) AS totalTagKinds
        FROM songs s
        LEFT JOIN venue_counts v ON CAST(v.songId AS INTEGER) = CAST(s.songId AS INTEGER)
        LEFT JOIN tag_kinds k ON CAST(k.songId AS INTEGER) = CAST(s.songId AS INTEGER)
      ),
      summary AS (
        SELECT COUNT(*) AS totalSongs
        FROM population
      )
      SELECT
        CAST(summary.totalSongs AS INTEGER) AS totalSongs,
        CAST((
          SELECT COUNT(*)
          FROM population p, target t
          WHERE p.totalPerformances >= t.totalPerformances
        ) AS INTEGER) AS performanceRank,
        CAST((
          SELECT COUNT(*)
          FROM population p, target t
          WHERE p.totalEvents >= t.totalEvents
        ) AS INTEGER) AS eventRank,
        CAST((
          SELECT COUNT(*)
          FROM population p, target t
          WHERE p.totalVenues >= t.totalVenues
        ) AS INTEGER) AS venueRank,
        CAST((
          SELECT COUNT(*)
          FROM population p, target t
          WHERE p.totalTagKinds >= t.totalTagKinds
        ) AS INTEGER) AS tagKindsRank
      FROM summary
      JOIN target ON TRUE
      LIMIT 1
    `);
    let result: Awaited<ReturnType<typeof fetchByCachedMetrics>>;
    try {
        result = await fetchByCachedMetrics();
    } catch {
        result = await fetchByLegacyScan();
    }
    const row = result.toArray()[0] as Record<string, unknown> | undefined;
    if (!row) {
        return null;
    }
    const totalSongs = Math.max(1, toInt(row.totalSongs));
    const toTopPercent = (rankValue: unknown): number => {
        const safeRank = Math.max(1, toInt(rankValue));
        return (safeRank / totalSongs) * 100;
    };
    return {
        totalSongs,
        performanceRank: Math.max(1, toInt(row.performanceRank)),
        eventRank: Math.max(1, toInt(row.eventRank)),
        venueRank: Math.max(1, toInt(row.venueRank)),
        tagKindsRank: Math.max(1, toInt(row.tagKindsRank)),
        performanceTopPercent: toTopPercent(row.performanceRank),
        eventTopPercent: toTopPercent(row.eventRank),
        venueTopPercent: toTopPercent(row.venueRank),
        tagKindsTopPercent: toTopPercent(row.tagKindsRank),
    };
};

export const getSongVersions = async (
    conn: duckdb.AsyncDuckDBConnection,
    songId: number,
): Promise<SongVersionDetail[]> => {
    const safeSongId = toSafePositiveInt(songId);
    const hasYoutubeId = await hasColumn(conn, "song_versions", "youtubeId");
    const hasYoutubeIdsJson = await hasColumn(
        conn,
        "song_versions",
        "youtubeIdsJson",
    );
    const hasNodeeUrl = await hasColumn(conn, "song_versions", "nodeeUrl");
    const hasLyricistId = await hasColumn(conn, "song_versions", "lyricistId");
    const hasComposerId = await hasColumn(conn, "song_versions", "composerId");
    const hasArrangerId = await hasColumn(conn, "song_versions", "arrangerId");
    const hasVersionKind = await hasColumn(conn, "song_versions", "versionKind");
    const hasSetlistEligibility = await hasColumn(
        conn,
        "song_versions",
        "setlistEligibility",
    );
    const hasDurationSeconds = await hasColumn(
        conn,
        "song_versions",
        "durationSeconds",
    );
    const youtubeSelect = hasYoutubeId
        ? "CAST(sv.youtubeId AS TEXT) AS youtubeId,"
        : "CAST(NULL AS TEXT) AS youtubeId,";
    const youtubeIdsJsonSelect = hasYoutubeIdsJson
        ? "CAST(sv.youtubeIdsJson AS TEXT) AS youtubeIdsJson,"
        : "CAST(NULL AS TEXT) AS youtubeIdsJson,";
    const nodeeUrlSelect = hasNodeeUrl
        ? "CAST(sv.nodeeUrl AS TEXT) AS nodeeUrl,"
        : "CAST(NULL AS TEXT) AS nodeeUrl,";
    const lyricistIdSelect = hasLyricistId
        ? "CAST(sv.lyricistId AS INTEGER) AS lyricistId,"
        : "CAST(NULL AS INTEGER) AS lyricistId,";
    const composerIdSelect = hasComposerId
        ? "CAST(sv.composerId AS INTEGER) AS composerId,"
        : "CAST(NULL AS INTEGER) AS composerId,";
    const arrangerIdSelect = hasArrangerId
        ? "CAST(sv.arrangerId AS INTEGER) AS arrangerId,"
        : "CAST(NULL AS INTEGER) AS arrangerId,";
    const versionKindSelect = hasVersionKind
        ? "CAST(sv.versionKind AS TEXT) AS versionKind,"
        : "CAST(NULL AS TEXT) AS versionKind,";
    const setlistEligibilitySelect = hasSetlistEligibility
        ? "CAST(sv.setlistEligibility AS TEXT) AS setlistEligibility,"
        : "CAST(NULL AS TEXT) AS setlistEligibility,";
    const durationSecondsSelect = hasDurationSeconds
        ? "CAST(sv.durationSeconds AS INTEGER) AS durationSeconds,"
        : "CAST(NULL AS INTEGER) AS durationSeconds,";

    const result = await conn.query(`
    WITH setlist_counts AS (
      SELECT
        CAST(songName AS TEXT) AS versionName,
        COUNT(*) AS performanceCount
      FROM setlists
      WHERE songId = ${safeSongId}
      GROUP BY CAST(songName AS TEXT)
    ),
    album_counts AS (
      SELECT
        CAST(songVersionId AS INTEGER) AS songVersionId,
        COUNT(*) AS albumTrackCount
      FROM album_tracks
      WHERE songId = ${safeSongId}
        AND songVersionId IS NOT NULL
      GROUP BY CAST(songVersionId AS INTEGER)
    )
    SELECT
      CAST(sv.songVersionId AS INTEGER) AS songVersionId,
      CAST(sv.versionName AS TEXT) AS versionName,
      ${versionKindSelect}
      ${setlistEligibilitySelect}
      ${durationSecondsSelect}
      CAST(sv.artistId AS INTEGER) AS artistId,
      CAST(sv.artistName AS TEXT) AS artistName,
      ${nodeeUrlSelect}
      ${youtubeSelect}
      ${youtubeIdsJsonSelect}
      ${lyricistIdSelect}
      CAST(sv.lyricistName AS TEXT) AS lyricistName,
      ${composerIdSelect}
      CAST(sv.composerName AS TEXT) AS composerName,
      ${arrangerIdSelect}
      CAST(sv.arrangerName AS TEXT) AS arrangerName,
      CAST(COALESCE(sc.performanceCount, 0) AS INTEGER) AS performanceCount,
      CAST(COALESCE(ac.albumTrackCount, 0) AS INTEGER) AS albumTrackCount
    FROM song_versions sv
    LEFT JOIN setlist_counts sc
      ON lower(CAST(sc.versionName AS TEXT)) = lower(CAST(sv.versionName AS TEXT))
    LEFT JOIN album_counts ac
      ON CAST(ac.songVersionId AS INTEGER) = CAST(sv.songVersionId AS INTEGER)
    WHERE sv.songId = ${safeSongId}
    ORDER BY performanceCount DESC, albumTrackCount DESC, sv.songVersionId ASC
  `);

    const mappedRows = (result.toArray() as Array<Record<string, unknown>>).map((row) => {
        const youtubeId = row.youtubeId ? toText(row.youtubeId) : null;
        const youtubeIdsFromJson: string[] = (() => {
            const raw = row.youtubeIdsJson ? toText(row.youtubeIdsJson) : "";
            if (!raw) return [];
            try {
                const parsed = JSON.parse(raw) as unknown;
                if (!Array.isArray(parsed)) return [];
                return parsed
                    .map((item) => String(item ?? "").trim())
                    .filter((item) => item.length > 0);
            } catch {
                return [];
            }
        })();
        const youtubeIds = Array.from(
            new Set(
                [...youtubeIdsFromJson, youtubeId ?? ""].filter(
                    (item) => item.length > 0,
                ),
            ),
        );

        return {
            songVersionId:
                row.songVersionId === null || row.songVersionId === undefined
                    ? null
                    : toInt(row.songVersionId),
            versionName: toText(row.versionName),
            versionKind: row.versionKind ? toText(row.versionKind) : null,
            setlistEligibility: row.setlistEligibility
                ? toText(row.setlistEligibility)
                : null,
            durationSeconds:
                row.durationSeconds === null || row.durationSeconds === undefined
                    ? null
                    : toInt(row.durationSeconds),
            artistId:
                row.artistId === null || row.artistId === undefined
                    ? null
                    : toInt(row.artistId),
            artistName: row.artistName ? toText(row.artistName) : null,
            nodeeUrl: row.nodeeUrl ? toText(row.nodeeUrl) : null,
            youtubeId,
            youtubeIds,
            lyricistId:
                row.lyricistId === null || row.lyricistId === undefined
                    ? null
                    : toInt(row.lyricistId),
            lyricistName: row.lyricistName ? toText(row.lyricistName) : null,
            composerId:
                row.composerId === null || row.composerId === undefined
                    ? null
                    : toInt(row.composerId),
            composerName: row.composerName ? toText(row.composerName) : null,
            arrangerId:
                row.arrangerId === null || row.arrangerId === undefined
                    ? null
                    : toInt(row.arrangerId),
            arrangerName: row.arrangerName ? toText(row.arrangerName) : null,
            performanceCount: toInt(row.performanceCount),
            albumTrackCount: toInt(row.albumTrackCount),
        };
    });

    const deduped = new Map<string, SongVersionDetail>();
    for (const row of mappedRows) {
        const key =
            row.songVersionId !== null
                ? `id:${row.songVersionId}`
                : `name:${row.versionName.toLowerCase()}`;
        const existing = deduped.get(key);
        if (!existing) {
            deduped.set(key, {
                ...row,
                youtubeIds: Array.from(new Set(row.youtubeIds)),
            });
            continue;
        }

        if (!existing.nodeeUrl && row.nodeeUrl) existing.nodeeUrl = row.nodeeUrl;
        if (!existing.youtubeId && row.youtubeId) existing.youtubeId = row.youtubeId;
        if (!existing.artistId && row.artistId) existing.artistId = row.artistId;
        if (!existing.artistName && row.artistName) existing.artistName = row.artistName;
        if (!existing.lyricistId && row.lyricistId) existing.lyricistId = row.lyricistId;
        if (!existing.lyricistName && row.lyricistName) existing.lyricistName = row.lyricistName;
        if (!existing.composerId && row.composerId) existing.composerId = row.composerId;
        if (!existing.composerName && row.composerName) existing.composerName = row.composerName;
        if (!existing.arrangerId && row.arrangerId) existing.arrangerId = row.arrangerId;
        if (!existing.arrangerName && row.arrangerName) existing.arrangerName = row.arrangerName;

        existing.youtubeIds = Array.from(
            new Set([...existing.youtubeIds, ...row.youtubeIds]),
        );
        existing.performanceCount = Math.max(
            existing.performanceCount,
            row.performanceCount,
        );
        existing.albumTrackCount = Math.max(
            existing.albumTrackCount,
            row.albumTrackCount,
        );
    }

    return Array.from(deduped.values());
};

export const getCreatorDetail = async (
    conn: duckdb.AsyncDuckDBConnection,
    creatorId: number,
): Promise<CreatorDetail | null> => {
    const safeCreatorId = toSafePositiveInt(creatorId);
    const result = await conn.query(`
    SELECT
      CAST(creatorId AS INTEGER) AS creatorId,
      CAST(creatorName AS TEXT) AS creatorName,
      CAST(subjectType AS INTEGER) AS subjectType,
      CAST(personId AS INTEGER) AS personId,
      CAST(personName AS TEXT) AS personName,
      CAST(groupId AS INTEGER) AS groupId,
      CAST(groupName AS TEXT) AS groupName
    FROM creator_profiles
    WHERE CAST(creatorId AS INTEGER) = ${safeCreatorId}
    LIMIT 1
  `);
    const row = result.toArray()[0] as Record<string, unknown> | undefined;
    if (!row) {
        return null;
    }
    return {
        creatorId: toInt(row.creatorId),
        creatorName: toText(row.creatorName),
        subjectType: toInt(row.subjectType),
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
    };
};

export const getCreatorSongsByRole = async (
    conn: duckdb.AsyncDuckDBConnection,
    creatorId: number,
    role: CreatorRole,
    limit?: number,
): Promise<CreatorSongRow[]> => {
    const safeCreatorId = toSafePositiveInt(creatorId);
    const limitClause = limit === undefined
        ? ""
        : `LIMIT ${clampInt(limit, LIMIT_MIN, SONG_SETLIST_LIMIT_MAX)}`;
    const roleColumn =
        role === "lyricist"
            ? "lyricistId"
            : role === "composer"
              ? "composerId"
              : "arrangerId";
    const hasRoleColumn = await hasColumn(conn, "song_versions", roleColumn);
    if (!hasRoleColumn) {
        return [];
    }
    const result = await conn.query(`
    WITH target_song_ids AS (
      SELECT DISTINCT CAST(songId AS INTEGER) AS songId
      FROM song_versions
      WHERE CAST(${roleColumn} AS INTEGER) = ${safeCreatorId}
    )
    SELECT
      CAST(s.songId AS INTEGER) AS songId,
      CAST(s.songName AS TEXT) AS songName,
      CAST(s.artistId AS INTEGER) AS artistId,
      CAST(s.artistName AS TEXT) AS artistName,
      CAST(s.totalPerformances AS INTEGER) AS totalPerformances,
      CAST(s.lastPerformedDate AS TEXT) AS lastPerformedDate
    FROM songs s
    JOIN target_song_ids t ON t.songId = CAST(s.songId AS INTEGER)
    ORDER BY
      CAST(s.lastPerformedDate AS TEXT) DESC NULLS LAST,
      CAST(s.totalPerformances AS INTEGER) DESC,
      CAST(s.songName AS TEXT) ASC
    ${limitClause}
  `);
    return (result.toArray() as Array<Record<string, unknown>>).map((row) => ({
        songId: toInt(row.songId),
        songName: toText(row.songName),
        artistId: toInt(row.artistId),
        artistName: toText(row.artistName),
        totalPerformances: toInt(row.totalPerformances),
        lastPerformedDate: row.lastPerformedDate
            ? toText(row.lastPerformedDate)
            : null,
    }));
};

export const getVenueDetails = async (
    conn: duckdb.AsyncDuckDBConnection,
    venueIds: number[],
): Promise<VenueDetail[]> => {
    const safeIds = [...new Set(venueIds)]
        .map((id) => toSafePositiveInt(id))
        .filter((id) => id > 0);
    if (safeIds.length === 0) return [];
    const result = await conn.query(`
      SELECT
        CAST(v.venueId AS INTEGER) AS venueId,
        CAST(v.venueName AS TEXT) AS venueName,
        CAST(v.prefectureName AS TEXT) AS prefectureName,
        CAST(v.sittingCapacity AS INTEGER) AS sittingCapacity,
        CAST(v.standingCapacity AS INTEGER) AS standingCapacity,
        COUNT(s.stageId) AS totalStages,
        MIN(CAST(s.date AS TEXT)) AS firstDate,
        MAX(CAST(s.date AS TEXT)) AS lastDate
      FROM venues v
      LEFT JOIN stages s ON CAST(s.venueId AS INTEGER) = CAST(v.venueId AS INTEGER)
      WHERE CAST(v.venueId AS INTEGER) IN (${safeIds.join(",")})
      GROUP BY v.venueId, v.venueName, v.prefectureName, v.sittingCapacity, v.standingCapacity
    `);
    return (result.toArray() as Array<Record<string, unknown>>).map((row) => ({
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
    }));
};

export const getArtistDetail = async (
    conn: duckdb.AsyncDuckDBConnection,
    artistId: number,
): Promise<ArtistDetail | null> => {
    const safeArtistId = toSafePositiveInt(artistId);
    const result = await conn.query(`
    SELECT
      CAST(ap.artistId AS INTEGER) AS artistId,
      CAST(ap.artistName AS TEXT) AS artistName,
      CAST(ap.subjectType AS INTEGER) AS subjectType,
      CAST(ap.personId AS INTEGER) AS personId,
      CAST(ap.personName AS TEXT) AS personName,
      CAST(ap.groupId AS INTEGER) AS groupId,
      CAST(ap.groupName AS TEXT) AS groupName,
      COUNT(DISTINCT CAST(s.songId AS INTEGER)) AS totalSongs,
      COALESCE(SUM(CAST(s.totalPerformances AS INTEGER)), 0) AS totalPerformances,
      COALESCE(SUM(CAST(s.totalStages AS INTEGER)), 0) AS totalStages,
      COALESCE(SUM(CAST(s.totalEvents AS INTEGER)), 0) AS totalEvents,
      MAX(CAST(s.lastPerformedDate AS TEXT)) AS lastPerformedDate,
      (
        SELECT COUNT(*)
        FROM albums a
        WHERE a.artistId = ${safeArtistId}
      ) AS totalAlbums
    FROM artist_profiles ap
    LEFT JOIN songs s ON CAST(s.artistId AS INTEGER) = CAST(ap.artistId AS INTEGER)
    WHERE CAST(ap.artistId AS INTEGER) = ${safeArtistId}
    GROUP BY
      CAST(ap.artistId AS INTEGER),
      CAST(ap.artistName AS TEXT),
      CAST(ap.subjectType AS INTEGER),
      CAST(ap.personId AS INTEGER),
      CAST(ap.personName AS TEXT),
      CAST(ap.groupId AS INTEGER),
      CAST(ap.groupName AS TEXT)
    LIMIT 1
  `);

    const row = result.toArray()[0] as Record<string, unknown> | undefined;
    if (!row) {
        return null;
    }

    return {
        artistId: toInt(row.artistId),
        artistName: toText(row.artistName),
        subjectType: toInt(row.subjectType),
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
        totalSongs: toInt(row.totalSongs),
        totalAlbums: toInt(row.totalAlbums),
        totalPerformances: toInt(row.totalPerformances),
        totalStages: toInt(row.totalStages),
        totalEvents: toInt(row.totalEvents),
        lastPerformedDate: row.lastPerformedDate ? toText(row.lastPerformedDate) : null,
    };
};

export const getArtistSongs = async (
    conn: duckdb.AsyncDuckDBConnection,
    artistId: number,
    limit?: number,
): Promise<SongSearchResponse["rows"]> => {
    const safeArtistId = toSafePositiveInt(artistId);
    const safeLimit = clampInt(limit, LIMIT_MIN, ARTIST_SONG_LIMIT_MAX);
    const result = await conn.query(`
      WITH target_songs AS (
        SELECT songId, songName, artistId, artistName, totalPerformances, totalStages, totalEvents, lastPerformedDate
        FROM songs
        WHERE artistId = ${safeArtistId}
      ),
      target_song_ids AS (
        SELECT songId FROM target_songs
      ),
      creator_agg AS (
        SELECT
          sl.songId AS songId,
          string_agg(DISTINCT CAST(sl.lyricistName AS TEXT), ' / ')
            FILTER (WHERE sl.lyricistName IS NOT NULL AND trim(CAST(sl.lyricistName AS TEXT)) <> '')
            AS lyricistName,
          string_agg(DISTINCT CAST(sl.composerName AS TEXT), ' / ')
            FILTER (WHERE sl.composerName IS NOT NULL AND trim(CAST(sl.composerName AS TEXT)) <> '')
            AS composerName,
          string_agg(DISTINCT CAST(sl.arrangerName AS TEXT), ' / ')
            FILTER (WHERE sl.arrangerName IS NOT NULL AND trim(CAST(sl.arrangerName AS TEXT)) <> '')
            AS arrangerName
        FROM setlists sl
        WHERE sl.songId IN (SELECT songId FROM target_song_ids)
        GROUP BY sl.songId
      ),
      album_agg AS (
        SELECT
          t.songId AS songId,
          MIN(a.albumId) AS firstAlbumId,
          string_agg(DISTINCT CAST(a.albumName AS TEXT), ' / ')
            FILTER (WHERE a.albumName IS NOT NULL AND trim(CAST(a.albumName AS TEXT)) <> '')
            AS albumNames,
          MIN(CAST(a.releaseDate AS TEXT)) AS releaseDate
        FROM album_tracks t
        JOIN albums a ON a.albumId = t.albumId
        WHERE t.songId IN (SELECT songId FROM target_song_ids)
          AND t.songId IS NOT NULL
        GROUP BY t.songId
      )
      SELECT
        CAST(s.songId AS INTEGER) AS songId,
        CAST(s.songName AS TEXT) AS songName,
        CAST(s.artistId AS INTEGER) AS artistId,
        CAST(s.artistName AS TEXT) AS artistName,
        CAST(c.lyricistName AS TEXT) AS lyricistName,
        CAST(c.composerName AS TEXT) AS composerName,
        CAST(c.arrangerName AS TEXT) AS arrangerName,
        CAST(alb.albumNames AS TEXT) AS albumNames,
        CAST(alb.firstAlbumId AS INTEGER) AS firstAlbumId,
        CAST(alb.releaseDate AS TEXT) AS releaseDate,
        CAST(s.totalPerformances AS INTEGER) AS totalPerformances,
        CAST(s.totalStages AS INTEGER) AS totalStages,
        CAST(s.totalEvents AS INTEGER) AS totalEvents,
        CAST(s.lastPerformedDate AS TEXT) AS lastPerformedDate
      FROM target_songs s
      LEFT JOIN creator_agg c ON c.songId = s.songId
      LEFT JOIN album_agg alb ON alb.songId = s.songId
      ORDER BY s.totalPerformances DESC, s.songName ASC
      LIMIT ${safeLimit}
    `);

    return (result.toArray() as Array<Record<string, unknown>>).map((row) => ({
        songId: toInt(row.songId),
        songName: toText(row.songName),
        artistId: toInt(row.artistId),
        artistName: toText(row.artistName),
        lyricistName: row.lyricistName ? toText(row.lyricistName) : null,
        composerName: row.composerName ? toText(row.composerName) : null,
        arrangerName: row.arrangerName ? toText(row.arrangerName) : null,
        albumNames: row.albumNames ? toText(row.albumNames) : null,
        firstAlbumId: row.firstAlbumId ? toInt(row.firstAlbumId) : null,
        releaseDate: row.releaseDate ? toText(row.releaseDate) : null,
        totalPerformances: toInt(row.totalPerformances),
        totalStages: toInt(row.totalStages),
        totalEvents: toInt(row.totalEvents),
        lastPerformedDate: row.lastPerformedDate ? toText(row.lastPerformedDate) : null,
    }));
};

export const getArtistsSongs = async (
    conn: duckdb.AsyncDuckDBConnection,
    artistIds: number[],
): Promise<SongSearchResponse["rows"]> => {
    const safeArtistIds = [...new Set(artistIds.map(toSafePositiveInt))];
    if (safeArtistIds.length === 0) return [];
    const idList = safeArtistIds.join(", ");
    const result = await conn.query(`
      WITH target_songs AS (
        SELECT songId, songName, artistId, artistName, totalPerformances, totalStages, totalEvents, lastPerformedDate
        FROM songs
        WHERE CAST(artistId AS INTEGER) IN (${idList})
      ),
      album_agg AS (
        SELECT
          t.songId AS songId,
          MIN(a.albumId) AS firstAlbumId,
          string_agg(DISTINCT CAST(a.albumName AS TEXT), ' / ')
            FILTER (WHERE a.albumName IS NOT NULL AND trim(CAST(a.albumName AS TEXT)) <> '')
            AS albumNames,
          MIN(CAST(a.releaseDate AS TEXT)) AS releaseDate
        FROM album_tracks t
        JOIN albums a ON a.albumId = t.albumId
        WHERE t.songId IN (SELECT songId FROM target_songs)
        GROUP BY t.songId
      )
      SELECT
        CAST(s.songId AS INTEGER) AS songId,
        CAST(s.songName AS TEXT) AS songName,
        CAST(s.artistId AS INTEGER) AS artistId,
        CAST(s.artistName AS TEXT) AS artistName,
        CAST(NULL AS TEXT) AS lyricistName,
        CAST(NULL AS TEXT) AS composerName,
        CAST(NULL AS TEXT) AS arrangerName,
        CAST(alb.albumNames AS TEXT) AS albumNames,
        CAST(alb.firstAlbumId AS INTEGER) AS firstAlbumId,
        CAST(alb.releaseDate AS TEXT) AS releaseDate,
        CAST(s.totalPerformances AS INTEGER) AS totalPerformances,
        CAST(s.totalStages AS INTEGER) AS totalStages,
        CAST(s.totalEvents AS INTEGER) AS totalEvents,
        CAST(s.lastPerformedDate AS TEXT) AS lastPerformedDate
      FROM target_songs s
      LEFT JOIN album_agg alb ON alb.songId = s.songId
      ORDER BY s.totalPerformances DESC, s.songName ASC
    `);

    return (result.toArray() as Array<Record<string, unknown>>).map((row) => ({
        songId: toInt(row.songId),
        songName: toText(row.songName),
        artistId: toInt(row.artistId),
        artistName: toText(row.artistName),
        lyricistName: null,
        composerName: null,
        arrangerName: null,
        albumNames: row.albumNames ? toText(row.albumNames) : null,
        firstAlbumId: row.firstAlbumId ? toInt(row.firstAlbumId) : null,
        releaseDate: row.releaseDate ? toText(row.releaseDate) : null,
        totalPerformances: toInt(row.totalPerformances),
        totalStages: toInt(row.totalStages),
        totalEvents: toInt(row.totalEvents),
        lastPerformedDate: row.lastPerformedDate ? toText(row.lastPerformedDate) : null,
    }));
};

export const getArtistAlbums = async (
    conn: duckdb.AsyncDuckDBConnection,
    artistId: number,
    limit?: number,
): Promise<AlbumDetail[]> => {
    const safeArtistId = toSafePositiveInt(artistId);
    const safeLimit = clampInt(limit, LIMIT_MIN, RELATED_EVENT_LIMIT_MAX);
    const result = await conn.query(`
    SELECT
      CAST(albumId AS INTEGER) AS albumId,
      CAST(albumName AS TEXT) AS albumName,
      CAST(category AS INTEGER) AS category,
      CAST(releaseDate AS TEXT) AS releaseDate,
      CAST(artistId AS INTEGER) AS artistId,
      CAST(artistName AS TEXT) AS artistName,
      CAST(trackCount AS INTEGER) AS trackCount
    FROM albums
    WHERE artistId = ${safeArtistId}
    ORDER BY releaseDate DESC, albumId DESC
    LIMIT ${safeLimit}
  `);

    return (result.toArray() as Array<Record<string, unknown>>).map((row) => ({
        albumId: toInt(row.albumId),
        albumName: toText(row.albumName),
        category: toInt(row.category),
        releaseDate: toText(row.releaseDate),
        artistId: toInt(row.artistId),
        artistName: toText(row.artistName),
        trackCount: toInt(row.trackCount),
    }));
};

export const getArtistsAlbums = async (
    conn: duckdb.AsyncDuckDBConnection,
    artistIds: number[],
): Promise<AlbumDetail[]> => {
    const safeArtistIds = [...new Set(artistIds.map(toSafePositiveInt))];
    if (safeArtistIds.length === 0) return [];
    const result = await conn.query(`
      SELECT
        CAST(albumId AS INTEGER) AS albumId,
        CAST(albumName AS TEXT) AS albumName,
        CAST(category AS INTEGER) AS category,
        CAST(releaseDate AS TEXT) AS releaseDate,
        CAST(artistId AS INTEGER) AS artistId,
        CAST(artistName AS TEXT) AS artistName,
        CAST(trackCount AS INTEGER) AS trackCount
      FROM albums
      WHERE CAST(artistId AS INTEGER) IN (${safeArtistIds.join(", ")})
      ORDER BY releaseDate DESC, albumId DESC
    `);

    return (result.toArray() as Array<Record<string, unknown>>).map((row) => ({
        albumId: toInt(row.albumId),
        albumName: toText(row.albumName),
        category: toInt(row.category),
        releaseDate: toText(row.releaseDate),
        artistId: toInt(row.artistId),
        artistName: toText(row.artistName),
        trackCount: toInt(row.trackCount),
    }));
};

export const getAlbumDetail = async (
    conn: duckdb.AsyncDuckDBConnection,
    albumId: number,
): Promise<AlbumDetail | null> => {
    const safeAlbumId = toSafePositiveInt(albumId);
    const hasLinkColumn = await hasColumn(conn, "albums", "link");
    const hasOfficialLinksJsonColumn = await hasColumn(
        conn,
        "albums",
        "officialLinksJson",
    );
    const hasPrimaryStreamingSongVersionIdColumn = await hasColumn(
        conn,
        "albums",
        "primaryStreamingSongVersionId",
    );
    const linkSelect = hasLinkColumn
        ? "CAST(link AS TEXT) AS link,"
        : "CAST(NULL AS TEXT) AS link,";
    const officialLinksJsonSelect = hasOfficialLinksJsonColumn
        ? "CAST(officialLinksJson AS TEXT) AS officialLinksJson,"
        : "CAST(NULL AS TEXT) AS officialLinksJson,";
    const primaryStreamingSongVersionIdSelect =
        hasPrimaryStreamingSongVersionIdColumn
            ? "CAST(primaryStreamingSongVersionId AS INTEGER) AS primaryStreamingSongVersionId,"
            : "CAST(NULL AS INTEGER) AS primaryStreamingSongVersionId,";
    const result = await conn.query(`
    SELECT
      CAST(albumId AS INTEGER) AS albumId,
      CAST(albumName AS TEXT) AS albumName,
      CAST(category AS INTEGER) AS category,
      CAST(releaseDate AS TEXT) AS releaseDate,
      CAST(artistId AS INTEGER) AS artistId,
      CAST(artistName AS TEXT) AS artistName,
      ${linkSelect}
      ${officialLinksJsonSelect}
      CAST(nodeeUrl AS TEXT) AS nodeeUrl,
      ${primaryStreamingSongVersionIdSelect}
      CAST(trackCount AS INTEGER) AS trackCount
    FROM albums
    WHERE albumId = ${safeAlbumId}
    LIMIT 1
  `);

    const row = result.toArray()[0] as Record<string, unknown> | undefined;
    if (!row) {
        return null;
    }
    const legacyLink = row.link ? toText(row.link).trim() : "";
    const officialLinks = (() => {
        const parsedLinks: Array<{ url: string; label: string | null }> = [];
        const raw = row.officialLinksJson ? toText(row.officialLinksJson) : "";
        if (raw) {
            try {
                const parsed = JSON.parse(raw) as unknown;
                if (Array.isArray(parsed)) {
                    for (const item of parsed) {
                        if (!item || typeof item !== "object") continue;
                        const entry = item as Record<string, unknown>;
                        const url = toText(entry.url).trim();
                        if (!url) continue;
                        const label = toText(entry.label).trim();
                        parsedLinks.push({ url, label: label || null });
                    }
                }
            } catch {
                // Keep compatibility with malformed or older generated data.
            }
        }
        if (legacyLink && !parsedLinks.some((entry) => entry.url === legacyLink)) {
            parsedLinks.unshift({ url: legacyLink, label: null });
        }
        const deduplicated: Array<{ url: string; label: string | null }> = [];
        for (const entry of parsedLinks) {
            const existing = deduplicated.find((candidate) => candidate.url === entry.url);
            if (!existing) {
                deduplicated.push(entry);
            } else if (!existing.label && entry.label) {
                existing.label = entry.label;
            }
        }
        return deduplicated;
    })();
    return {
        albumId: toInt(row.albumId),
        albumName: toText(row.albumName),
        category: toInt(row.category),
        releaseDate: toText(row.releaseDate),
        artistId: toInt(row.artistId),
        artistName: toText(row.artistName),
        link: legacyLink || null,
        officialLinks,
        nodeeUrl: row.nodeeUrl ? toText(row.nodeeUrl) : null,
        primaryStreamingSongVersionId:
            row.primaryStreamingSongVersionId === null ||
            row.primaryStreamingSongVersionId === undefined
                ? null
                : toInt(row.primaryStreamingSongVersionId),
        trackCount: toInt(row.trackCount),
    };
};

export const getAlbumTracks = async (
    conn: duckdb.AsyncDuckDBConnection,
    albumId: number,
): Promise<AlbumTrack[]> => {
    const safeAlbumId = toSafePositiveInt(albumId);
    const result = await conn.query(`
    SELECT
      CAST(albumTrackId AS INTEGER) AS albumTrackId,
      CAST(albumId AS INTEGER) AS albumId,
      CAST(trackNumber AS INTEGER) AS trackNumber,
      CAST(songVersionId AS INTEGER) AS songVersionId,
      CAST(songId AS INTEGER) AS songId,
      CAST(versionName AS TEXT) AS versionName,
      CAST(songName AS TEXT) AS songName,
      CAST(artistId AS INTEGER) AS artistId,
      CAST(artistName AS TEXT) AS artistName
    FROM album_tracks
    WHERE albumId = ${safeAlbumId}
    ORDER BY trackNumber ASC, albumTrackId ASC, songVersionId ASC
  `);
    const grouped = new Map<number, AlbumTrack>();
    for (const row of result.toArray() as Array<Record<string, unknown>>) {
        const albumTrackId = toInt(row.albumTrackId);
        const songVersionId =
            row.songVersionId === null || row.songVersionId === undefined
                ? null
                : toInt(row.songVersionId);
        const songId =
            row.songId === null || row.songId === undefined
                ? null
                : toInt(row.songId);
        const versionName = row.versionName ? toText(row.versionName) : null;
        const songName = row.songName ? toText(row.songName) : null;
        const artistId =
            row.artistId === null || row.artistId === undefined
                ? null
                : toInt(row.artistId);
        const artistName = row.artistName ? toText(row.artistName) : null;
        const versionEntry = {
            songVersionId,
            songId,
            versionName,
            songName,
            artistId,
            artistName,
        };

        const existing = grouped.get(albumTrackId);
        if (!existing) {
            grouped.set(albumTrackId, {
                albumTrackId,
                albumId: toInt(row.albumId),
                trackNumber: toInt(row.trackNumber),
                songVersionId,
                songId,
                versionName,
                songName,
                artistId,
                artistName,
                songVersions: [versionEntry],
            });
            continue;
        }

        const alreadyExists = existing.songVersions.some(
            (entry) =>
                entry.songVersionId === versionEntry.songVersionId &&
                entry.songId === versionEntry.songId &&
                entry.versionName === versionEntry.versionName &&
                entry.songName === versionEntry.songName &&
                entry.artistId === versionEntry.artistId &&
                entry.artistName === versionEntry.artistName,
        );
        if (!alreadyExists) {
            existing.songVersions.push(versionEntry);
        }
    }
    return Array.from(grouped.values());
};

export const getAlbumsBySong = async (
    conn: duckdb.AsyncDuckDBConnection,
    songId: number,
): Promise<AlbumDetail[]> => {
    const safeSongId = toSafePositiveInt(songId);
    const hasPrimaryStreamingSongVersionIdColumn = await hasColumn(
        conn,
        "albums",
        "primaryStreamingSongVersionId",
    );
    const primaryStreamingSongVersionIdSelect =
        hasPrimaryStreamingSongVersionIdColumn
            ? "CAST(a.primaryStreamingSongVersionId AS INTEGER) AS primaryStreamingSongVersionId,"
            : "CAST(NULL AS INTEGER) AS primaryStreamingSongVersionId,";
    const result = await conn.query(`
    SELECT
      CAST(a.albumId AS INTEGER) AS albumId,
      CAST(a.albumName AS TEXT) AS albumName,
      CAST(a.category AS INTEGER) AS category,
      CAST(a.releaseDate AS TEXT) AS releaseDate,
      CAST(a.artistId AS INTEGER) AS artistId,
      CAST(a.artistName AS TEXT) AS artistName,
      CAST(a.nodeeUrl AS TEXT) AS nodeeUrl,
      ${primaryStreamingSongVersionIdSelect}
      CAST(a.trackCount AS INTEGER) AS trackCount
    FROM albums a
    JOIN album_tracks t ON t.albumId = a.albumId
    WHERE t.songId = ${safeSongId}
    GROUP BY
      a.albumId,
      a.albumName,
      a.category,
      a.releaseDate,
      a.artistId,
      a.artistName,
      a.nodeeUrl,
      a.primaryStreamingSongVersionId,
      a.trackCount
    ORDER BY a.releaseDate DESC, a.albumId DESC
  `);

    return (result.toArray() as Array<Record<string, unknown>>).map((row) => ({
        albumId: toInt(row.albumId),
        albumName: toText(row.albumName),
        category: toInt(row.category),
        releaseDate: toText(row.releaseDate),
        artistId: toInt(row.artistId),
        artistName: toText(row.artistName),
        nodeeUrl: row.nodeeUrl ? toText(row.nodeeUrl) : null,
        primaryStreamingSongVersionId:
            row.primaryStreamingSongVersionId === null ||
            row.primaryStreamingSongVersionId === undefined
                ? null
                : toInt(row.primaryStreamingSongVersionId),
        trackCount: toInt(row.trackCount),
    }));
};
