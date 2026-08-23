import { escapeSqlLikeLiteral } from "./detailQueryUtils";
import { escapeSqlLiteral, toInt, toText } from "./queryUtils";
import { buildSongMatch, buildSongNameMatch } from "./searchQueryFilters";
import { hasTableColumnAsync } from "./tableSchemaCache";
import { duckdbVenueDisplayNameExpr, duckdbVenueNameKeywordSql } from "./venueDisplayNameSql";

import type { SongRankingRequest, SongRankingResponse, SongSearchRequest, SongSearchResponse, SongSearchRow } from "./types";
import type * as duckdb from "@duckdb/duckdb-wasm";

const hasColumn = hasTableColumnAsync;

type SongMediaAvailability = {
    hasVideo: boolean;
    hasStreaming: boolean;
};

const loadSongMediaAvailability = async (
    conn: duckdb.AsyncDuckDBConnection,
    songIdsInput: number[],
): Promise<Map<number, SongMediaAvailability>> => {
    const songIds = Array.from(new Set(
        songIdsInput.filter((songId) => Number.isFinite(songId) && songId > 0),
    ));
    const availability = new Map<number, SongMediaAvailability>(
        songIds.map((songId) => [songId, { hasVideo: false, hasStreaming: false }]),
    );
    if (songIds.length === 0) return availability;

    const [hasNodeeUrl, hasYoutubeId, hasYoutubeIdsJson] = await Promise.all([
        hasColumn(conn, "song_versions", "nodeeUrl"),
        hasColumn(conn, "song_versions", "youtubeId"),
        hasColumn(conn, "song_versions", "youtubeIdsJson"),
    ]);
    const streamingExpression = hasNodeeUrl
        ? "BOOL_OR(NULLIF(trim(CAST(sv.nodeeUrl AS TEXT)), '') IS NOT NULL)"
        : "FALSE";
    const versionVideoConditions = [
        hasYoutubeId
            ? "NULLIF(trim(CAST(sv.youtubeId AS TEXT)), '') IS NOT NULL"
            : "FALSE",
        hasYoutubeIdsJson
            ? "(NULLIF(trim(CAST(sv.youtubeIdsJson AS TEXT)), '') IS NOT NULL AND lower(trim(CAST(sv.youtubeIdsJson AS TEXT))) NOT IN ('[]', 'null'))"
            : "FALSE",
    ];
    const versionResult = await conn.query(`
      SELECT
        CAST(sv.songId AS INTEGER) AS songId,
        CAST(${streamingExpression} AS BOOLEAN) AS hasStreaming,
        CAST(BOOL_OR(${versionVideoConditions.join(" OR ")}) AS BOOLEAN) AS hasVersionVideo
      FROM song_versions sv
      WHERE CAST(sv.songId AS INTEGER) IN (${songIds.join(",")})
      GROUP BY CAST(sv.songId AS INTEGER)
    `);
    for (const row of versionResult.toArray() as Array<Record<string, unknown>>) {
        const songId = toInt(row.songId);
        if (!availability.has(songId)) continue;
        availability.set(songId, {
            hasVideo: row.hasVersionVideo === true,
            hasStreaming: row.hasStreaming === true,
        });
    }

    const [hasCueSongId, hasCueVideoId, hasVideoId] = await Promise.all([
        hasColumn(conn, "official_live_video_cues", "songId"),
        hasColumn(conn, "official_live_video_cues", "videoId"),
        hasColumn(conn, "official_live_videos", "videoId"),
    ]);
    if (!hasCueSongId || !hasCueVideoId || !hasVideoId) return availability;
    const hasVideoFormatKind = await hasColumn(
        conn,
        "official_live_videos",
        "formatKind",
    );
    const liveVideoResult = await conn.query(`
      SELECT DISTINCT CAST(c.songId AS INTEGER) AS songId
      FROM official_live_video_cues c
      JOIN official_live_videos v
        ON CAST(v.videoId AS INTEGER) = CAST(c.videoId AS INTEGER)
      WHERE CAST(c.songId AS INTEGER) IN (${songIds.join(",")})
        ${hasVideoFormatKind ? "AND COALESCE(CAST(v.formatKind AS TEXT), 'STANDARD') <> 'SHORT'" : ""}
    `);
    for (const row of liveVideoResult.toArray() as Array<Record<string, unknown>>) {
        const songId = toInt(row.songId);
        const current = availability.get(songId);
        if (!current) continue;
        availability.set(songId, { ...current, hasVideo: true });
    }
    return availability;
};

export const searchSongs = async (
    conn: duckdb.AsyncDuckDBConnection,
    request: SongSearchRequest,
): Promise<SongSearchResponse> => {
    if (request.resultUnit === "version") {
        return searchSongCatalogVersions(conn, request);
    }
    const hasLyricistId = await hasColumn(conn, "song_versions", "lyricistId");
    const hasComposerId = await hasColumn(conn, "song_versions", "composerId");
    const hasArrangerId = await hasColumn(conn, "song_versions", "arrangerId");
    const lyricistIdSelect = hasLyricistId
        ? "CAST(sv.lyricistId AS INTEGER) AS lyricistId,"
        : "CAST(NULL AS INTEGER) AS lyricistId,";
    const composerIdSelect = hasComposerId
        ? "CAST(sv.composerId AS INTEGER) AS composerId,"
        : "CAST(NULL AS INTEGER) AS composerId,";
    const arrangerIdSelect = hasArrangerId
        ? "CAST(sv.arrangerId AS INTEGER) AS arrangerId,"
        : "CAST(NULL AS INTEGER) AS arrangerId,";

    const page = Math.max(1, request.page);
    const limit = Math.max(1, Math.min(500, request.limit));
    const offset = (page - 1) * limit;
    const term = request.term?.trim() ?? "";
    const songName = request.songName?.trim() ?? "";
    const artistName = request.artistName?.trim() ?? "";
    const lyricistName = request.lyricistName?.trim() ?? "";
    const composerName = request.composerName?.trim() ?? "";
    const arrangerName = request.arrangerName?.trim() ?? "";
    const albumName = request.albumName?.trim() ?? "";
    const songCategories = Array.isArray(request.songCategories)
        ? Array.from(
              new Set(
                  request.songCategories
                      .map((value) => Number(value))
                      .filter((value) => Number.isFinite(value) && value > 0)
                      .map((value) => Math.floor(value)),
              ),
          )
        : [];
    const releaseDateFrom = request.releaseDateFrom?.trim() ?? "";
    const releaseDateTo = request.releaseDateTo?.trim() ?? "";
    const fieldMethods = request.fieldSearchMethods ?? {
        songName: "contains",
        artistName: "contains",
        lyricistName: "contains",
        composerName: "contains",
        arrangerName: "contains",
        albumName: "contains",
    };

    const filters: string[] = [];
    if (term) {
        const termFilter = buildSongMatch(
            `COALESCE(CAST(base.songName AS TEXT), '') || ' ' ||
             COALESCE(CAST(base.versionNames AS TEXT), '') || ' ' ||
             COALESCE(CAST(base.artistName AS TEXT), '') || ' ' ||
             COALESCE(CAST(base.allLyricistNames AS TEXT), '') || ' ' ||
             COALESCE(CAST(base.allComposerNames AS TEXT), '') || ' ' ||
             COALESCE(CAST(base.allArrangerNames AS TEXT), '') || ' ' ||
             COALESCE(CAST(base.albumNames AS TEXT), '')`,
            term,
            "contains",
        );
        if (termFilter) {
            filters.push(termFilter);
        }
    }

    const songNameFilter = buildSongNameMatch(
        "COALESCE(CAST(base.songName AS TEXT), '')",
        songName,
        fieldMethods.songName,
    );
    if (songNameFilter) {
        filters.push(songNameFilter);
    }

    const artistFilter = buildSongMatch(
        "CAST(base.artistName AS TEXT)",
        artistName,
        fieldMethods.artistName,
    );
    if (artistFilter) {
        filters.push(artistFilter);
    }

    const lyricistFilter = buildSongMatch(
        "COALESCE(CAST(base.allLyricistNames AS TEXT), '')",
        lyricistName,
        fieldMethods.lyricistName,
    );
    if (lyricistFilter) {
        filters.push(lyricistFilter);
    }

    const composerFilter = buildSongMatch(
        "COALESCE(CAST(base.allComposerNames AS TEXT), '')",
        composerName,
        fieldMethods.composerName,
    );
    if (composerFilter) {
        filters.push(composerFilter);
    }

    const arrangerFilter = buildSongMatch(
        "COALESCE(CAST(base.allArrangerNames AS TEXT), '')",
        arrangerName,
        fieldMethods.arrangerName,
    );
    if (arrangerFilter) {
        filters.push(arrangerFilter);
    }

    const albumFilter = buildSongMatch(
        "COALESCE(CAST(base.albumNames AS TEXT), '')",
        albumName,
        fieldMethods.albumName,
    );
    if (albumFilter) {
        filters.push(albumFilter);
    }

    if (songCategories.length > 0) {
        filters.push(
            `CAST(base.songCategory AS INTEGER) IN (${songCategories.join(", ")})`,
        );
    }

    if (releaseDateFrom) {
        filters.push(
            `COALESCE(CAST(base.releaseDate AS TEXT), '') >= '${escapeSqlLiteral(releaseDateFrom)}'`,
        );
    }
    if (releaseDateTo) {
        filters.push(
            `COALESCE(CAST(base.releaseDate AS TEXT), '') <= '${escapeSqlLiteral(releaseDateTo)}'`,
        );
    }

    const where = filters.length > 0 ? `WHERE ${filters.join(" AND ")}` : "";

    const orderDirection = request.sortOrder.toUpperCase();
    const orderBy =
        request.sortBy === "artist"
            ? `base.artistName ${orderDirection}, base.songName ASC`
            : request.sortBy === "lyricist"
              ? `base.lyricistName ${orderDirection} NULLS LAST, base.songName ASC`
              : request.sortBy === "composer"
                ? `base.composerName ${orderDirection} NULLS LAST, base.songName ASC`
                : request.sortBy === "arranger"
                  ? `base.arrangerName ${orderDirection} NULLS LAST, base.songName ASC`
              : request.sortBy === "releaseDate"
                    ? `base.releaseDate ${orderDirection} NULLS LAST, base.songName ASC`
            : request.sortBy === "date"
              ? `base.lastPerformedDate ${orderDirection} NULLS LAST, base.songName ASC`
                : `base.songName ${orderDirection}, base.artistName ASC`;

    const baseQuery = `
      SELECT
        CAST(s.songId AS INTEGER) AS songId,
        CAST(s.songName AS TEXT) AS songName,
        CAST(s.songNameSearchKey AS TEXT) AS songNameSearchKey,
        CAST(s.artistId AS INTEGER) AS artistId,
        CAST(s.artistName AS TEXT) AS artistName,
        CAST(c.lyricistId AS INTEGER) AS lyricistId,
        CAST(c.lyricistName AS TEXT) AS lyricistName,
        CAST(c.composerId AS INTEGER) AS composerId,
        CAST(c.composerName AS TEXT) AS composerName,
        CAST(c.arrangerId AS INTEGER) AS arrangerId,
        CAST(c.arrangerName AS TEXT) AS arrangerName,
        CAST(vs.versionNames AS TEXT) AS versionNames,
        CAST(vs.allLyricistNames AS TEXT) AS allLyricistNames,
        CAST(vs.allComposerNames AS TEXT) AS allComposerNames,
        CAST(vs.allArrangerNames AS TEXT) AS allArrangerNames,
        CAST(alb.albumNames AS TEXT) AS albumNames,
        CAST(alb.firstAlbumId AS INTEGER) AS firstAlbumId,
        CAST(alb.releaseDate AS TEXT) AS releaseDate,
        CAST(s.songCategory AS INTEGER) AS songCategory,
        CAST(s.totalPerformances AS INTEGER) AS totalPerformances,
        CAST(s.totalStages AS INTEGER) AS totalStages,
        CAST(s.totalEvents AS INTEGER) AS totalEvents,
        CAST(s.lastPerformedDate AS TEXT) AS lastPerformedDate
      FROM songs s
      LEFT JOIN (
        WITH version_release AS (
          SELECT
            CAST(t.songVersionId AS INTEGER) AS songVersionId,
            MIN(CAST(a.releaseDate AS TEXT)) AS releaseDate
          FROM album_tracks t
          JOIN albums a ON CAST(a.albumId AS INTEGER) = CAST(t.albumId AS INTEGER)
          WHERE t.songVersionId IS NOT NULL
          GROUP BY CAST(t.songVersionId AS INTEGER)
        ),
        arranger_stats AS (
          SELECT
            CAST(sv.songId AS INTEGER) AS songId,
            COUNT(DISTINCT NULLIF(trim(CAST(sv.arrangerName AS TEXT)), '')) AS arrangerNameDistinctCount
          FROM song_versions sv
          GROUP BY CAST(sv.songId AS INTEGER)
        ),
        ranked_versions AS (
          SELECT
            CAST(sv.songId AS INTEGER) AS songId,
            CAST(sv.songVersionId AS INTEGER) AS songVersionId,
            ${lyricistIdSelect}
            NULLIF(trim(CAST(sv.lyricistName AS TEXT)), '') AS lyricistName,
            ${composerIdSelect}
            NULLIF(trim(CAST(sv.composerName AS TEXT)), '') AS composerName,
            ${arrangerIdSelect}
            NULLIF(trim(CAST(sv.arrangerName AS TEXT)), '') AS arrangerName,
            CAST(COALESCE(ast.arrangerNameDistinctCount, 0) AS INTEGER) AS arrangerNameDistinctCount,
            ROW_NUMBER() OVER (
              PARTITION BY CAST(sv.songId AS INTEGER)
              ORDER BY
                CASE
                  WHEN vr.releaseDate IS NULL OR trim(CAST(vr.releaseDate AS TEXT)) = ''
                    THEN 1
                  ELSE 0
                END ASC,
                CAST(vr.releaseDate AS TEXT) ASC,
                CAST(sv.songVersionId AS INTEGER) ASC
            ) AS rowNum
          FROM song_versions sv
          LEFT JOIN version_release vr
            ON CAST(vr.songVersionId AS INTEGER) = CAST(sv.songVersionId AS INTEGER)
          LEFT JOIN arranger_stats ast
            ON CAST(ast.songId AS INTEGER) = CAST(sv.songId AS INTEGER)
        )
        SELECT
          songId,
          lyricistId,
          lyricistName,
          composerId,
          composerName,
          arrangerId,
          CASE
            WHEN arrangerNameDistinctCount > 1 AND arrangerName IS NOT NULL THEN arrangerName || '（他）'
            ELSE arrangerName
          END AS arrangerName
        FROM ranked_versions
        WHERE rowNum = 1
      ) c ON CAST(c.songId AS INTEGER) = CAST(s.songId AS INTEGER)
      LEFT JOIN (
        SELECT
          CAST(sv.songId AS INTEGER) AS songId,
          string_agg(DISTINCT CAST(sv.versionName AS TEXT), ' / ') AS versionNames,
          string_agg(DISTINCT CAST(sv.lyricistName AS TEXT), ' / ') FILTER (WHERE sv.lyricistName IS NOT NULL AND trim(CAST(sv.lyricistName AS TEXT)) <> '') AS allLyricistNames,
          string_agg(DISTINCT CAST(sv.composerName AS TEXT), ' / ') FILTER (WHERE sv.composerName IS NOT NULL AND trim(CAST(sv.composerName AS TEXT)) <> '') AS allComposerNames,
          string_agg(DISTINCT CAST(sv.arrangerName AS TEXT), ' / ') FILTER (WHERE sv.arrangerName IS NOT NULL AND trim(CAST(sv.arrangerName AS TEXT)) <> '') AS allArrangerNames
        FROM song_versions sv
        GROUP BY CAST(sv.songId AS INTEGER)
      ) vs ON CAST(vs.songId AS INTEGER) = CAST(s.songId AS INTEGER)
      LEFT JOIN (
        SELECT
          CAST(t.songId AS INTEGER) AS songId,
          MIN(CAST(a.albumId AS INTEGER)) AS firstAlbumId,
          string_agg(DISTINCT CAST(a.albumName AS TEXT), ' / ') FILTER (WHERE a.albumName IS NOT NULL AND trim(CAST(a.albumName AS TEXT)) <> '') AS albumNames,
          MIN(CAST(a.releaseDate AS TEXT)) AS releaseDate
        FROM album_tracks t
        JOIN albums a ON CAST(a.albumId AS INTEGER) = CAST(t.albumId AS INTEGER)
        WHERE t.songId IS NOT NULL
        GROUP BY CAST(t.songId AS INTEGER)
      ) alb ON CAST(alb.songId AS INTEGER) = CAST(s.songId AS INTEGER)
    `;

    const countResult = await conn.query(`
    SELECT COUNT(*) AS total
    FROM (${baseQuery}) base
    ${where}
  `);
    const total = Number((countResult.toArray()[0] as Record<string, unknown>)?.total ?? 0);
    const totalPages = Math.max(1, Math.ceil(total / limit));

    const rowsResult = await conn.query(`
    SELECT
      CAST(songId AS INTEGER) AS songId,
      CAST(songName AS TEXT) AS songName,
      CAST(artistId AS INTEGER) AS artistId,
      CAST(artistName AS TEXT) AS artistName,
      CAST(lyricistId AS INTEGER) AS lyricistId,
      CAST(lyricistName AS TEXT) AS lyricistName,
      CAST(composerId AS INTEGER) AS composerId,
      CAST(composerName AS TEXT) AS composerName,
      CAST(arrangerId AS INTEGER) AS arrangerId,
      CAST(arrangerName AS TEXT) AS arrangerName,
      CAST(albumNames AS TEXT) AS albumNames,
      CAST(firstAlbumId AS INTEGER) AS firstAlbumId,
      CAST(releaseDate AS TEXT) AS releaseDate,
      CAST(totalPerformances AS INTEGER) AS totalPerformances,
      CAST(totalStages AS INTEGER) AS totalStages,
      CAST(totalEvents AS INTEGER) AS totalEvents,
      CAST(lastPerformedDate AS TEXT) AS lastPerformedDate
    FROM (${baseQuery}) base
    ${where}
    ORDER BY ${orderBy}
    LIMIT ${limit}
    OFFSET ${offset}
  `);

    const baseRows = (rowsResult.toArray() as Array<Record<string, unknown>>).map((row) => ({
            songId: toInt(row.songId),
            songName: toText(row.songName),
            artistId: toInt(row.artistId),
            artistName: toText(row.artistName),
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
            albumNames: row.albumNames ? toText(row.albumNames) : null,
            firstAlbumId: row.firstAlbumId ? toInt(row.firstAlbumId) : null,
            albumEntries: [],
            releaseDate: row.releaseDate ? toText(row.releaseDate) : null,
            totalPerformances: toInt(row.totalPerformances),
            totalStages: toInt(row.totalStages),
            totalEvents: toInt(row.totalEvents),
            lastPerformedDate: row.lastPerformedDate
                ? toText(row.lastPerformedDate)
                : null,
        }));

    const songIds = baseRows.map((row) => row.songId).filter((id) => Number.isFinite(id) && id > 0);
    const albumEntriesBySongId = new Map<number, Array<{ albumId: number; albumName: string }>>();
    if (songIds.length > 0) {
        const albumEntryResult = await conn.query(`
          SELECT
            CAST(t.songId AS INTEGER) AS songId,
            CAST(a.albumId AS INTEGER) AS albumId,
            CAST(a.albumName AS TEXT) AS albumName,
            MIN(CAST(a.releaseDate AS TEXT)) AS albumReleaseDate
          FROM album_tracks t
          JOIN albums a ON CAST(a.albumId AS INTEGER) = CAST(t.albumId AS INTEGER)
          WHERE t.songId IS NOT NULL
            AND CAST(t.songId AS INTEGER) IN (${songIds.join(",")})
            AND a.albumName IS NOT NULL
            AND trim(CAST(a.albumName AS TEXT)) <> ''
          GROUP BY CAST(t.songId AS INTEGER), CAST(a.albumId AS INTEGER), CAST(a.albumName AS TEXT)
          ORDER BY CAST(t.songId AS INTEGER) ASC, MIN(CAST(a.releaseDate AS TEXT)) ASC, CAST(a.albumId AS INTEGER) ASC
        `);
        for (const row of albumEntryResult.toArray() as Array<Record<string, unknown>>) {
            const songId = toInt(row.songId);
            const albumId = toInt(row.albumId);
            const albumName = toText(row.albumName);
            if (!songId || !albumId || !albumName) continue;
            if (!albumEntriesBySongId.has(songId)) albumEntriesBySongId.set(songId, []);
            albumEntriesBySongId.get(songId)!.push({ albumId, albumName });
        }
    }
    const mediaAvailability = await loadSongMediaAvailability(conn, songIds);

    return {
        rows: baseRows.map((row) => ({
            ...row,
            albumEntries: albumEntriesBySongId.get(row.songId) ?? [],
            hasVideo: mediaAvailability.get(row.songId)?.hasVideo ?? false,
            hasStreaming: mediaAvailability.get(row.songId)?.hasStreaming ?? false,
        })),
        total,
        page,
        limit,
        totalPages,
    };
};

const searchSongCatalogVersions = async (
    conn: duckdb.AsyncDuckDBConnection,
    request: SongSearchRequest,
): Promise<SongSearchResponse> => {
    const page = Math.max(1, request.page);
    const limit = Math.max(1, Math.min(500, request.limit));
    const offset = (page - 1) * limit;
    const methods = request.fieldSearchMethods;
    const hasVersionKind = await hasColumn(conn, "song_versions", "versionKind");
    const hasSetlistEligibility = await hasColumn(conn, "song_versions", "setlistEligibility");
    const hasDurationSeconds = await hasColumn(conn, "song_versions", "durationSeconds");
    const filters: string[] = [];
    const add = (expression: string) => {
        if (expression) filters.push(expression);
    };
    const term = request.term?.trim() ?? "";
    if (term) {
        add(buildSongMatch(
            `COALESCE(CAST(base.versionName AS TEXT), '') || ' ' ||
             COALESCE(CAST(base.songName AS TEXT), '') || ' ' ||
             COALESCE(CAST(base.artistName AS TEXT), '') || ' ' ||
             COALESCE(CAST(base.lyricistName AS TEXT), '') || ' ' ||
             COALESCE(CAST(base.composerName AS TEXT), '') || ' ' ||
             COALESCE(CAST(base.arrangerName AS TEXT), '') || ' ' ||
             COALESCE(CAST(base.albumNames AS TEXT), '')`, term, "contains"));
    }
    const songName = request.songName?.trim() ?? "";
    if (songName) {
        add(buildSongNameMatch(
            "COALESCE(CAST(base.songName AS TEXT), '')",
            songName,
            methods.songName,
        ));
    }
    const versionName = request.versionName?.trim() ?? "";
    if (versionName) {
        add(buildSongNameMatch(
            "COALESCE(CAST(base.versionName AS TEXT), '')",
            versionName,
            methods.versionName ?? "contains",
        ));
    }
    add(buildSongMatch("COALESCE(CAST(base.artistName AS TEXT), '')", request.artistName?.trim() ?? "", methods.artistName));
    add(buildSongMatch("COALESCE(CAST(base.lyricistName AS TEXT), '')", request.lyricistName?.trim() ?? "", methods.lyricistName));
    add(buildSongMatch("COALESCE(CAST(base.composerName AS TEXT), '')", request.composerName?.trim() ?? "", methods.composerName));
    add(buildSongMatch("COALESCE(CAST(base.arrangerName AS TEXT), '')", request.arrangerName?.trim() ?? "", methods.arrangerName));
    add(buildSongMatch("COALESCE(CAST(base.albumNames AS TEXT), '')", request.albumName?.trim() ?? "", methods.albumName));
    const categories = Array.from(new Set((request.songCategories ?? [])
        .map(Number).filter((value) => Number.isFinite(value) && value > 0).map(Math.floor)));
    if (categories.length > 0) add(`CAST(base.songCategory AS INTEGER) IN (${categories.join(", ")})`);
    const versionKinds = Array.from(new Set((request.versionKinds ?? [])
        .map((value) => String(value).trim()).filter(Boolean)));
    if (versionKinds.length > 0 && hasVersionKind) {
        add(`CAST(base.versionKind AS TEXT) IN (${versionKinds.map((value) => `'${escapeSqlLiteral(value)}'`).join(", ")})`);
    }
    const setlistEligibilities = Array.from(new Set((request.setlistEligibilities ?? [])
        .map((value) => String(value).trim()).filter(Boolean)));
    if (setlistEligibilities.length > 0 && hasSetlistEligibility) {
        add(`CAST(base.setlistEligibility AS TEXT) IN (${setlistEligibilities.map((value) => `'${escapeSqlLiteral(value)}'`).join(", ")})`);
    }
    const durationSecondsFrom = request.durationSecondsFrom;
    if (hasDurationSeconds && typeof durationSecondsFrom === "number" && Number.isFinite(durationSecondsFrom) && durationSecondsFrom >= 0) {
        add(`CAST(base.durationSeconds AS INTEGER) >= ${Math.floor(durationSecondsFrom)}`);
    }
    const durationSecondsTo = request.durationSecondsTo;
    if (hasDurationSeconds && typeof durationSecondsTo === "number" && Number.isFinite(durationSecondsTo) && durationSecondsTo >= 0) {
        add(`CAST(base.durationSeconds AS INTEGER) <= ${Math.floor(durationSecondsTo)}`);
    }
    if (request.releaseDateFrom?.trim()) add(`COALESCE(CAST(base.releaseDate AS TEXT), '') >= '${escapeSqlLiteral(request.releaseDateFrom.trim())}'`);
    if (request.releaseDateTo?.trim()) add(`COALESCE(CAST(base.releaseDate AS TEXT), '') <= '${escapeSqlLiteral(request.releaseDateTo.trim())}'`);
    const where = filters.length ? `WHERE ${filters.join(" AND ")}` : "";

    const baseQuery = `
      SELECT
        CAST(sv.songVersionId AS INTEGER) AS songVersionId,
        CAST(sv.versionName AS TEXT) AS versionName,
        ${hasVersionKind ? "CAST(sv.versionKind AS TEXT)" : "CAST(NULL AS TEXT)"} AS versionKind,
        ${hasSetlistEligibility ? "CAST(sv.setlistEligibility AS TEXT)" : "CAST(NULL AS TEXT)"} AS setlistEligibility,
        ${hasDurationSeconds ? "CAST(sv.durationSeconds AS INTEGER)" : "CAST(NULL AS INTEGER)"} AS durationSeconds,
        CAST(s.songId AS INTEGER) AS songId,
        CAST(s.songName AS TEXT) AS songName,
        CAST(COALESCE(sv.artistId, s.artistId) AS INTEGER) AS artistId,
        CAST(COALESCE(NULLIF(trim(CAST(sv.artistName AS TEXT)), ''), s.artistName) AS TEXT) AS artistName,
        CAST(sv.lyricistId AS INTEGER) AS lyricistId,
        CAST(sv.lyricistName AS TEXT) AS lyricistName,
        CAST(sv.composerId AS INTEGER) AS composerId,
        CAST(sv.composerName AS TEXT) AS composerName,
        CAST(sv.arrangerId AS INTEGER) AS arrangerId,
        CAST(sv.arrangerName AS TEXT) AS arrangerName,
        CAST(alb.albumNames AS TEXT) AS albumNames,
        CAST(alb.firstAlbumId AS INTEGER) AS firstAlbumId,
        CAST(alb.releaseDate AS TEXT) AS releaseDate,
        CAST(s.songCategory AS INTEGER) AS songCategory,
        CAST(s.totalPerformances AS INTEGER) AS totalPerformances,
        CAST(s.totalStages AS INTEGER) AS totalStages,
        CAST(s.totalEvents AS INTEGER) AS totalEvents,
        CAST(s.lastPerformedDate AS TEXT) AS lastPerformedDate
      FROM song_versions sv
      JOIN songs s ON CAST(s.songId AS INTEGER) = CAST(sv.songId AS INTEGER)
      LEFT JOIN (
        SELECT CAST(t.songVersionId AS INTEGER) AS songVersionId,
          MIN(CAST(a.albumId AS INTEGER)) AS firstAlbumId,
          string_agg(DISTINCT CAST(a.albumName AS TEXT), ' / ') AS albumNames,
          MIN(CAST(a.releaseDate AS TEXT)) AS releaseDate
        FROM album_tracks t
        JOIN albums a ON CAST(a.albumId AS INTEGER) = CAST(t.albumId AS INTEGER)
        WHERE t.songVersionId IS NOT NULL
        GROUP BY CAST(t.songVersionId AS INTEGER)
      ) alb ON CAST(alb.songVersionId AS INTEGER) = CAST(sv.songVersionId AS INTEGER)
    `;
    const countResult = await conn.query(`SELECT COUNT(*) AS total FROM (${baseQuery}) base ${where}`);
    const total = Number((countResult.toArray()[0] as Record<string, unknown>)?.total ?? 0);
    const direction = request.sortOrder === "desc" ? "DESC" : "ASC";
    const sortColumn = request.sortBy === "artist" ? "artistName"
        : request.sortBy === "lyricist" ? "lyricistName"
        : request.sortBy === "composer" ? "composerName"
        : request.sortBy === "arranger" ? "arrangerName"
        : request.sortBy === "versionKind" ? "versionKind"
        : request.sortBy === "duration" ? "durationSeconds"
        : request.sortBy === "releaseDate" ? "releaseDate"
        : request.sortBy === "date" ? "lastPerformedDate" : "versionName";
    const rowsResult = await conn.query(`
      SELECT * FROM (${baseQuery}) base ${where}
      ORDER BY base.${sortColumn} ${direction} NULLS LAST, base.songName ASC, base.songVersionId ASC
      LIMIT ${limit} OFFSET ${offset}
    `);
    const rows = (rowsResult.toArray() as Array<Record<string, unknown>>).map((row) => ({
        songVersionId: toInt(row.songVersionId),
        versionName: toText(row.versionName),
        versionKind: row.versionKind ? toText(row.versionKind) : null,
        setlistEligibility: row.setlistEligibility ? toText(row.setlistEligibility) : null,
        durationSeconds: row.durationSeconds === null || row.durationSeconds === undefined ? null : toInt(row.durationSeconds),
        songId: toInt(row.songId), songName: toText(row.songName),
        artistId: toInt(row.artistId), artistName: toText(row.artistName),
        lyricistId: row.lyricistId == null ? null : toInt(row.lyricistId),
        lyricistName: row.lyricistName ? toText(row.lyricistName) : null,
        composerId: row.composerId == null ? null : toInt(row.composerId),
        composerName: row.composerName ? toText(row.composerName) : null,
        arrangerId: row.arrangerId == null ? null : toInt(row.arrangerId),
        arrangerName: row.arrangerName ? toText(row.arrangerName) : null,
        albumNames: row.albumNames ? toText(row.albumNames) : null,
        firstAlbumId: row.firstAlbumId == null ? null : toInt(row.firstAlbumId),
        albumEntries: [] as Array<{ albumId: number; albumName: string }>,
        releaseDate: row.releaseDate ? toText(row.releaseDate) : null,
        totalPerformances: toInt(row.totalPerformances), totalStages: toInt(row.totalStages),
        totalEvents: toInt(row.totalEvents), lastPerformedDate: row.lastPerformedDate ? toText(row.lastPerformedDate) : null,
    }));
    const versionIds = rows.map((row) => row.songVersionId).filter((id): id is number => id != null && id > 0);
    const albumEntriesByVersionId = new Map<number, Array<{ albumId: number; albumName: string }>>();
    if (versionIds.length > 0) {
        const albumResult = await conn.query(`
          SELECT CAST(t.songVersionId AS INTEGER) AS songVersionId,
            CAST(a.albumId AS INTEGER) AS albumId, CAST(a.albumName AS TEXT) AS albumName
          FROM album_tracks t
          JOIN albums a ON CAST(a.albumId AS INTEGER) = CAST(t.albumId AS INTEGER)
          WHERE CAST(t.songVersionId AS INTEGER) IN (${versionIds.join(",")})
          GROUP BY CAST(t.songVersionId AS INTEGER), CAST(a.albumId AS INTEGER), CAST(a.albumName AS TEXT)
          ORDER BY CAST(t.songVersionId AS INTEGER), MIN(CAST(a.releaseDate AS TEXT)), CAST(a.albumId AS INTEGER)
        `);
        for (const entry of albumResult.toArray() as Array<Record<string, unknown>>) {
            const versionId = toInt(entry.songVersionId);
            if (!albumEntriesByVersionId.has(versionId)) albumEntriesByVersionId.set(versionId, []);
            albumEntriesByVersionId.get(versionId)!.push({ albumId: toInt(entry.albumId), albumName: toText(entry.albumName) });
        }
    }
    const mediaAvailability = await loadSongMediaAvailability(
        conn,
        rows.map((row) => row.songId),
    );
    return {
        rows: rows.map((row) => ({
            ...row,
            albumEntries: albumEntriesByVersionId.get(row.songVersionId ?? 0) ?? [],
            hasVideo: mediaAvailability.get(row.songId)?.hasVideo ?? false,
            hasStreaming: mediaAvailability.get(row.songId)?.hasStreaming ?? false,
        })),
        total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)),
    };
};

export const listExploreOverviewSongs = async (
    conn: duckdb.AsyncDuckDBConnection,
    limitInput = 500,
): Promise<SongSearchRow[]> => {
    const limit = Math.max(1, Math.min(500, Math.trunc(limitInput)));
    const result = await conn.query(`
      SELECT
        CAST(s.songId AS INTEGER) AS songId,
        CAST(s.songName AS TEXT) AS songName,
        CAST(s.artistId AS INTEGER) AS artistId,
        CAST(s.artistName AS TEXT) AS artistName,
        CAST(released.releaseDate AS TEXT) AS releaseDate,
        CAST(s.totalPerformances AS INTEGER) AS totalPerformances,
        CAST(s.totalStages AS INTEGER) AS totalStages,
        CAST(s.totalEvents AS INTEGER) AS totalEvents,
        CAST(s.lastPerformedDate AS TEXT) AS lastPerformedDate
      FROM songs s
      LEFT JOIN (
        SELECT
          CAST(t.songId AS INTEGER) AS songId,
          MIN(CAST(a.releaseDate AS TEXT)) AS releaseDate
        FROM album_tracks t
        JOIN albums a ON CAST(a.albumId AS INTEGER) = CAST(t.albumId AS INTEGER)
        WHERE t.songId IS NOT NULL
        GROUP BY CAST(t.songId AS INTEGER)
      ) released ON CAST(released.songId AS INTEGER) = CAST(s.songId AS INTEGER)
      ORDER BY s.lastPerformedDate DESC NULLS LAST, s.songName ASC
      LIMIT ${limit}
    `);

    return (result.toArray() as Array<Record<string, unknown>>).map((row) => ({
        songId: toInt(row.songId),
        songName: toText(row.songName),
        artistId: toInt(row.artistId),
        artistName: toText(row.artistName),
        lyricistId: null,
        lyricistName: null,
        composerId: null,
        composerName: null,
        arrangerId: null,
        arrangerName: null,
        albumNames: null,
        firstAlbumId: null,
        albumEntries: [],
        releaseDate: row.releaseDate ? toText(row.releaseDate) : null,
        totalPerformances: toInt(row.totalPerformances),
        totalStages: toInt(row.totalStages),
        totalEvents: toInt(row.totalEvents),
        lastPerformedDate: row.lastPerformedDate ? toText(row.lastPerformedDate) : null,
    }));
};

export const searchSongVersions = async (
    conn: duckdb.AsyncDuckDBConnection,
    term: string,
    limitInput = 20,
): Promise<import("./types").SongVersionSearchResponse> => {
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
    const versionKindSelect = hasVersionKind
        ? "CAST(sv.versionKind AS TEXT) AS versionKind,"
        : "CAST(NULL AS TEXT) AS versionKind,";
    const setlistEligibilitySelect = hasSetlistEligibility
        ? "CAST(sv.setlistEligibility AS TEXT) AS setlistEligibility,"
        : "CAST(NULL AS TEXT) AS setlistEligibility,";
    const durationSecondsSelect = hasDurationSeconds
        ? "CAST(sv.durationSeconds AS INTEGER) AS durationSeconds,"
        : "CAST(NULL AS INTEGER) AS durationSeconds,";
    const trimmed = term.trim();
    const limit = Math.max(1, Math.min(100, Math.trunc(limitInput)));
    if (!trimmed) {
        return { rows: [], total: 0, page: 1, limit, totalPages: 1 };
    }
    const escaped = escapeSqlLiteral(trimmed);
    const normalized = escapeSqlLiteral(trimmed.normalize("NFKC").toLowerCase());
    const where = `
      WHERE
        CAST(sv.versionName AS TEXT) ILIKE '%' || '${escaped}' || '%'
        OR lower(CAST(sv.versionName AS TEXT)) = '${normalized}'
    `;
    const baseQuery = `
      SELECT
        CAST(sv.songVersionId AS INTEGER) AS songVersionId,
        CAST(sv.songVersionType AS INTEGER) AS songVersionType,
        ${versionKindSelect}
        ${setlistEligibilitySelect}
        ${durationSecondsSelect}
        CAST(EXISTS (
          SELECT 1
          FROM album_tracks album_track
          JOIN albums a
            ON CAST(a.albumId AS INTEGER) = CAST(album_track.albumId AS INTEGER)
          WHERE CAST(album_track.songVersionId AS INTEGER) = CAST(sv.songVersionId AS INTEGER)
            AND CAST(a.category AS INTEGER) = 70
        ) AS INTEGER) AS isLiveAlbumVersion,
        CAST(sv.versionName AS TEXT) AS versionName,
        CAST(sv.songId AS INTEGER) AS songId,
        CAST(s.songName AS TEXT) AS songName,
        CAST(s.artistId AS INTEGER) AS songArtistId,
        CAST(song_artist.artistName AS TEXT) AS songArtistName,
        CAST(sv.artistId AS INTEGER) AS artistId,
        CAST(version_artist.artistName AS TEXT) AS artistName
      FROM song_versions sv
      LEFT JOIN songs s
        ON CAST(s.songId AS INTEGER) = CAST(sv.songId AS INTEGER)
      LEFT JOIN artist_profiles song_artist
        ON CAST(song_artist.artistId AS INTEGER) = CAST(s.artistId AS INTEGER)
      LEFT JOIN artist_profiles version_artist
        ON CAST(version_artist.artistId AS INTEGER) = CAST(sv.artistId AS INTEGER)
      ${where}
    `;
    const countResult = await conn.query(`
      SELECT COUNT(*) AS total
      FROM (${baseQuery}) base
    `);
    const total = Number((countResult.toArray()[0] as Record<string, unknown>)?.total ?? 0);
    const rowsResult = await conn.query(`
      SELECT *
      FROM (${baseQuery}) base
      ORDER BY
        CASE
          WHEN lower(CAST(versionName AS TEXT)) = '${normalized}' THEN 0
          ELSE 1
        END ASC,
        length(CAST(versionName AS TEXT)) ASC,
        songVersionId ASC
      LIMIT ${limit}
    `);
    const rows = (rowsResult.toArray() as Array<Record<string, unknown>>).map((row) => ({
        songVersionId: toInt(row.songVersionId),
        songVersionType: toInt(row.songVersionType),
        versionKind: row.versionKind ? toText(row.versionKind) : null,
        setlistEligibility: row.setlistEligibility
            ? toText(row.setlistEligibility)
            : null,
        durationSeconds:
            row.durationSeconds === null || row.durationSeconds === undefined
                ? null
                : toInt(row.durationSeconds),
        isLiveAlbumVersion: toInt(row.isLiveAlbumVersion) === 1,
        versionName: toText(row.versionName),
        songId:
            row.songId === null || row.songId === undefined
                ? null
                : toInt(row.songId),
        songName: toText(row.songName),
        songArtistId:
            row.songArtistId === null || row.songArtistId === undefined
                ? null
                : toInt(row.songArtistId),
        songArtistName: toText(row.songArtistName),
        artistId:
            row.artistId === null || row.artistId === undefined
                ? null
                : toInt(row.artistId),
        artistName: toText(row.artistName),
    }));
    return {
        rows,
        total,
        page: 1,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
    };
};

export const searchSongRanking = async (
    conn: duckdb.AsyncDuckDBConnection,
    request: SongRankingRequest,
): Promise<SongRankingResponse> => {
    const page = Math.max(1, request.page);
    const limit = Math.max(1, Math.min(100, request.limit));
    const offset = (page - 1) * limit;
    const conditionGroups = Array.isArray(request.conditionGroups)
        ? request.conditionGroups
        : [];
    const dateFrom = request.dateFrom.trim();
    const dateTo = request.dateTo.trim();
    const sortBy = request.sortBy;
    const sortOrder = request.sortOrder === "asc" ? "ASC" : "DESC";
    const rankingBy:
        | "artist"
        | "song"
        | "performer"
        | "venue"
        | "prefecture"
        | "lyricist"
        | "composer"
        | "arranger" =
        request.rankingBy === "artist" ||
        request.rankingBy === "performer" ||
        request.rankingBy === "venue" ||
        request.rankingBy === "prefecture" ||
        request.rankingBy === "lyricist" ||
        request.rankingBy === "composer" ||
        request.rankingBy === "arranger"
            ? request.rankingBy
            : "song";

    const filters: string[] = [
        "s.songId IS NOT NULL",
        "CAST(s.songId AS INTEGER) > 0",
    ];
    if (rankingBy === "venue") {
        filters.push("s.venueId IS NOT NULL", "CAST(COALESCE(s.venueId, 0) AS INTEGER) > 0");
    }
    if (rankingBy === "prefecture") {
        filters.push("s.prefectureId IS NOT NULL", "CAST(COALESCE(s.prefectureId, 0) AS INTEGER) > 0");
    }
    if (rankingBy === "lyricist") {
        filters.push("TRIM(COALESCE(CAST(s.lyricistName AS TEXT), '')) <> ''");
    }
    if (rankingBy === "composer") {
        filters.push("TRIM(COALESCE(CAST(s.composerName AS TEXT), '')) <> ''");
    }
    if (rankingBy === "arranger") {
        filters.push("TRIM(COALESCE(CAST(s.arrangerName AS TEXT), '')) <> ''");
    }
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
                const groupExpr = `(EXISTS (
                  SELECT 1
                  FROM setlist_entry_performers sep
                  WHERE CAST(sep.setlistEntryId AS INTEGER) = CAST(s.setlistId AS INTEGER)
                    AND (${sepGroupExpr})
                ) OR EXISTS (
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
                        return rankingBy === "song"
                            ? "COALESCE(CAST(ar_song.artistName AS TEXT), '')"
                            : "COALESCE(CAST(s.artistName AS TEXT), '')";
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
    const whereClause = filters.length > 0 ? `WHERE ${filters.join(" AND ")}` : "";
    const havingExprs: string[] = [];
    if (Number.isFinite(request.minPerformances) && Number(request.minPerformances) > 0) {
        havingExprs.push(`COUNT(*) >= ${Math.trunc(Number(request.minPerformances))}`);
    }
    if (Number.isFinite(request.minStages) && Number(request.minStages) > 0) {
        havingExprs.push(`COUNT(DISTINCT CAST(s.stageId AS INTEGER)) >= ${Math.trunc(Number(request.minStages))}`);
    }
    if (Number.isFinite(request.minEvents) && Number(request.minEvents) > 0) {
        havingExprs.push(`COUNT(DISTINCT CAST(s.eventId AS INTEGER)) >= ${Math.trunc(Number(request.minEvents))}`);
    }
    const havingClause = havingExprs.length > 0 ? `HAVING ${havingExprs.join(" AND ")}` : "";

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
    const songArtistIdExpr =
        "CAST(COALESCE(CAST(ar_song.artistId AS INTEGER), CAST(so.artistId AS INTEGER), 0) AS INTEGER)";
    const songArtistNameExpr =
        "CAST(COALESCE(CAST(ar_song.artistName AS TEXT), '') AS TEXT)";
    const rowArtistIdExpr = rankingBy === "song" ? songArtistIdExpr : resolvedArtistIdExpr;
    const rowArtistNameExpr =
        rankingBy === "song" ? songArtistNameExpr : resolvedArtistNameExpr;
    const joinSetlistArtistForGroupedRankingSql =
        rankingBy === "song"
            ? ""
            : "LEFT JOIN artist_profiles ar_set ON CAST(ar_set.artistId AS INTEGER) = CAST(s.artistId AS INTEGER)";
    const joinVersionArtistForGroupedRankingSql =
        rankingBy === "song" ? "" : joinVersionArtistSql;
    const joinPrefectureForGroupedRankingSql =
        rankingBy === "prefecture"
            ? "LEFT JOIN prefectures pr ON CAST(pr.prefectureId AS INTEGER) = CAST(s.prefectureId AS INTEGER)"
            : "";
    const versionFallbackKeyExpr =
        "CAST(COALESCE(CAST(s.artistName AS TEXT), '') AS TEXT) || '|' || CAST(COALESCE(CAST(s.songId AS INTEGER), 0) AS TEXT) || '|' || CAST(COALESCE(CAST(s.songName AS TEXT), '') AS TEXT)";
    const versionUnitKeyExpr = hasSetlistSongVersionId
        ? `CAST(COALESCE('sv:' || CAST(CAST(sv.songVersionId AS INTEGER) AS TEXT), 'sl:' || ${versionFallbackKeyExpr}) AS TEXT)`
        : `CAST('sl:' || ${versionFallbackKeyExpr} AS TEXT)`;

    const groupKeyExpr =
        rankingBy === "artist"
            ? resolvedArtistIdExpr
            : rankingBy === "performer"
              ? "COALESCE(CAST(s.displayPerformerName AS TEXT), '')"
              : rankingBy === "venue"
                ? "CAST(COALESCE(CAST(s.venueId AS INTEGER), 0) AS INTEGER)"
                : rankingBy === "prefecture"
                  ? "CAST(COALESCE(CAST(s.prefectureId AS INTEGER), 0) AS INTEGER)"
                : rankingBy === "lyricist"
                  ? "COALESCE(CAST(s.lyricistName AS TEXT), '')"
                  : rankingBy === "composer"
                    ? "COALESCE(CAST(s.composerName AS TEXT), '')"
                    : rankingBy === "arranger"
                      ? "COALESCE(CAST(s.arrangerName AS TEXT), '')"
              : "CAST(s.songId AS INTEGER)";
    const entityNameExpr =
        rankingBy === "artist"
            ? `CAST(COALESCE(MAX(${resolvedArtistNameExpr}), '') AS TEXT)`
            : rankingBy === "performer"
              ? "CAST(COALESCE(CAST(s.displayPerformerName AS TEXT), '') AS TEXT)"
              : rankingBy === "venue"
                ? `CAST(COALESCE(MAX(${duckdbVenueDisplayNameExpr("s.venueId", "s.date", "s.venueName")}), '') AS TEXT)`
                : rankingBy === "prefecture"
                  ? "CAST(COALESCE(MAX(CAST(pr.prefectureName AS TEXT)), '') AS TEXT)"
                : rankingBy === "lyricist"
                  ? "CAST(COALESCE(CAST(s.lyricistName AS TEXT), '') AS TEXT)"
                  : rankingBy === "composer"
                    ? "CAST(COALESCE(CAST(s.composerName AS TEXT), '') AS TEXT)"
                    : rankingBy === "arranger"
                      ? "CAST(COALESCE(CAST(s.arrangerName AS TEXT), '') AS TEXT)"
              : "CAST(COALESCE(MAX(CAST(so.songName AS TEXT)), MAX(CAST(s.songName AS TEXT))) AS TEXT)";
    const entityIdExpr =
        rankingBy === "artist"
            ? `CAST(COALESCE(MAX(${resolvedArtistIdExpr}), 0) AS INTEGER)`
            : rankingBy === "performer" ||
                rankingBy === "lyricist" ||
                rankingBy === "composer" ||
                rankingBy === "arranger"
              ? "NULL"
              : rankingBy === "venue"
                ? "CAST(COALESCE(MAX(CAST(s.venueId AS INTEGER)), 0) AS INTEGER)"
                : rankingBy === "prefecture"
                  ? "CAST(COALESCE(MAX(CAST(s.prefectureId AS INTEGER)), 0) AS INTEGER)"
              : "CAST(COALESCE(MAX(CAST(so.songId AS INTEGER)), MAX(CAST(s.songId AS INTEGER))) AS INTEGER)";
    const representativeSongIdExpr =
        rankingBy === "song"
            ? "CAST(COALESCE(MAX(CAST(so.songId AS INTEGER)), MAX(CAST(s.songId AS INTEGER))) AS INTEGER)"
            : "CAST(NULL AS INTEGER)";
    const representativeSongNameExpr =
        rankingBy === "song"
            ? "CAST(COALESCE(MAX(CAST(so.songName AS TEXT)), MAX(CAST(s.songName AS TEXT))) AS TEXT)"
            : "CAST(NULL AS TEXT)";
    const representativeArtistIdExpr =
        rankingBy === "song"
            ? `CAST(COALESCE(MAX(${rowArtistIdExpr}), 0) AS INTEGER)`
            : "CAST(NULL AS INTEGER)";
    const representativeArtistNameExpr =
        rankingBy === "song"
            ? `CAST(COALESCE(MAX(${rowArtistNameExpr}), '') AS TEXT)`
            : "CAST(NULL AS TEXT)";

    const orderBy = (() => {
        const nameCol = "entityName";
        const idCol = "entityId";
        if (sortBy === "song") {
            return `${nameCol} ${sortOrder}, totalPerformances DESC, ${idCol} ASC`;
        }
        if (sortBy === "artist") {
            if (rankingBy === "song") {
                return `artistName ${sortOrder}, ${nameCol} ASC, totalPerformances DESC, ${idCol} ASC`;
            }
            return `${nameCol} ${sortOrder}, totalPerformances DESC, ${idCol} ASC`;
        }
        if (sortBy === "stages") {
            return `totalStages ${sortOrder}, totalPerformances DESC, ${nameCol} ASC, ${idCol} ASC`;
        }
        if (sortBy === "events") {
            return `totalEvents ${sortOrder}, totalPerformances DESC, ${nameCol} ASC, ${idCol} ASC`;
        }
        if (sortBy === "lastDate") {
            return `lastPerformedDate ${sortOrder}, totalPerformances DESC, ${nameCol} ASC, ${idCol} ASC`;
        }
        return `totalPerformances ${sortOrder}, totalStages DESC, ${nameCol} ASC, ${idCol} ASC`;
    })();

    if (rankingBy === "artist") {
        const artistCountResult = await conn.query(`
          WITH ranked_source AS (
            SELECT
              ${resolvedArtistIdExpr} AS resolvedArtistId,
              ${resolvedArtistNameExpr} AS resolvedArtistName,
              ${versionUnitKeyExpr} AS versionUnitKey,
              CAST(s.stageId AS INTEGER) AS stageId,
              CAST(s.eventId AS INTEGER) AS eventId,
              CAST(s.date AS TEXT) AS playedDate
            FROM setlists s
            ${joinSongVersionSql}
            LEFT JOIN songs so ON CAST(so.songId AS INTEGER) = CAST(s.songId AS INTEGER)
            LEFT JOIN artist_profiles ar_set ON CAST(ar_set.artistId AS INTEGER) = CAST(s.artistId AS INTEGER)
            ${joinVersionArtistSql}
            LEFT JOIN artist_profiles ar_song ON CAST(ar_song.artistId AS INTEGER) = CAST(so.artistId AS INTEGER)
            ${whereClause}
          )
          SELECT COUNT(*) AS total
          FROM (
            SELECT resolvedArtistId
            FROM ranked_source
            GROUP BY resolvedArtistId
            ${havingExprs.length > 0
                ? `HAVING ${havingExprs
                      .map((expr) =>
                          expr
                              .replaceAll("s.stageId", "stageId")
                              .replaceAll("s.eventId", "eventId"),
                      )
                      .join(" AND ")}`
                : ""}
          ) t
        `);
        const total = toInt((artistCountResult.toArray()[0] as Record<string, unknown> | undefined)?.total);
        const totalPages = Math.max(1, Math.ceil(total / limit));

        const artistResult = await conn.query(`
          WITH ranked_source AS (
            SELECT
              ${resolvedArtistIdExpr} AS resolvedArtistId,
              ${resolvedArtistNameExpr} AS resolvedArtistName,
              ${versionUnitKeyExpr} AS versionUnitKey,
              CAST(s.stageId AS INTEGER) AS stageId,
              CAST(s.eventId AS INTEGER) AS eventId,
              CAST(s.date AS TEXT) AS playedDate
            FROM setlists s
            ${joinSongVersionSql}
            LEFT JOIN songs so ON CAST(so.songId AS INTEGER) = CAST(s.songId AS INTEGER)
            LEFT JOIN artist_profiles ar_set ON CAST(ar_set.artistId AS INTEGER) = CAST(s.artistId AS INTEGER)
            ${joinVersionArtistSql}
            LEFT JOIN artist_profiles ar_song ON CAST(ar_song.artistId AS INTEGER) = CAST(so.artistId AS INTEGER)
            ${whereClause}
          )
          SELECT
            CAST(resolvedArtistId AS INTEGER) AS entityId,
            CAST(MAX(resolvedArtistName) AS TEXT) AS entityName,
            CAST(NULL AS INTEGER) AS songId,
            CAST(NULL AS TEXT) AS songName,
            CAST(resolvedArtistId AS INTEGER) AS artistId,
            CAST(MAX(resolvedArtistName) AS TEXT) AS artistName,
            CAST(COUNT(*) AS INTEGER) AS totalPerformances,
            CAST(COUNT(DISTINCT eventId) AS INTEGER) AS totalEvents,
            CAST(COUNT(DISTINCT stageId) AS INTEGER) AS totalStages,
            CAST(MAX(playedDate) AS TEXT) AS lastPerformedDate
          FROM ranked_source
          GROUP BY resolvedArtistId
          ${havingExprs.length > 0
              ? `HAVING ${havingExprs
                    .map((expr) =>
                        expr
                            .replaceAll("s.stageId", "stageId")
                            .replaceAll("s.eventId", "eventId"),
                    )
                    .join(" AND ")}`
              : ""}
          ORDER BY ${orderBy}
          LIMIT ${limit}
          OFFSET ${offset}
        `);

        const rows = (artistResult.toArray() as Array<Record<string, unknown>>).map((row, index) => ({
            rank: offset + index + 1,
            entityType: rankingBy,
            entityId:
                row.entityId === null || row.entityId === undefined
                    ? null
                    : toInt(row.entityId),
            entityName: toText(row.entityName),
            songId: row.songId === null || row.songId === undefined ? null : toInt(row.songId),
            songName: row.songName === null || row.songName === undefined ? null : toText(row.songName),
            artistId:
                row.artistId === null || row.artistId === undefined ? null : toInt(row.artistId),
            artistName:
                row.artistName === null || row.artistName === undefined
                    ? null
                    : toText(row.artistName),
            totalPerformances: toInt(row.totalPerformances),
            totalStages: toInt(row.totalStages),
            totalEvents: toInt(row.totalEvents),
            lastPerformedDate: row.lastPerformedDate ? toText(row.lastPerformedDate) : null,
        }));

        return {
            rows,
            total,
            page,
            limit,
            totalPages,
        };
    }

    const countResult = await conn.query(`
      SELECT COUNT(*) AS total
      FROM (
        SELECT ${groupKeyExpr} AS groupKey
        FROM setlists s
        ${joinSongVersionSql}
        LEFT JOIN songs so ON CAST(so.songId AS INTEGER) = CAST(s.songId AS INTEGER)
        ${joinSetlistArtistForGroupedRankingSql}
        ${joinVersionArtistForGroupedRankingSql}
        ${joinPrefectureForGroupedRankingSql}
        LEFT JOIN artist_profiles ar_song ON CAST(ar_song.artistId AS INTEGER) = CAST(so.artistId AS INTEGER)
        ${whereClause}
        GROUP BY ${groupKeyExpr}
        ${havingClause}
      ) t
    `);
    const total = toInt((countResult.toArray()[0] as Record<string, unknown> | undefined)?.total);
    const totalPages = Math.max(1, Math.ceil(total / limit));

    const result = await conn.query(`
      SELECT
        ${entityIdExpr} AS entityId,
        ${entityNameExpr} AS entityName,
        ${representativeSongIdExpr} AS songId,
        ${representativeSongNameExpr} AS songName,
        ${representativeArtistIdExpr} AS artistId,
        ${representativeArtistNameExpr} AS artistName,
        CAST(COUNT(*) AS INTEGER) AS totalPerformances,
        CAST(COUNT(DISTINCT CAST(s.stageId AS INTEGER)) AS INTEGER) AS totalStages,
        CAST(COUNT(DISTINCT CAST(s.eventId AS INTEGER)) AS INTEGER) AS totalEvents,
        CAST(MAX(CAST(s.date AS TEXT)) AS TEXT) AS lastPerformedDate
      FROM setlists s
      ${joinSongVersionSql}
      LEFT JOIN songs so ON CAST(so.songId AS INTEGER) = CAST(s.songId AS INTEGER)
      ${joinSetlistArtistForGroupedRankingSql}
      ${joinVersionArtistForGroupedRankingSql}
      ${joinPrefectureForGroupedRankingSql}
      LEFT JOIN artist_profiles ar_song ON CAST(ar_song.artistId AS INTEGER) = CAST(so.artistId AS INTEGER)
      ${whereClause}
      GROUP BY ${groupKeyExpr}
      ${havingClause}
      ORDER BY ${orderBy}
      LIMIT ${limit}
      OFFSET ${offset}
    `);

    const rows = (result.toArray() as Array<Record<string, unknown>>).map((row, index) => ({
        rank: offset + index + 1,
        entityType: rankingBy,
        entityId:
            row.entityId === null || row.entityId === undefined
                ? null
                : toInt(row.entityId),
        entityName: toText(row.entityName),
        songId: row.songId === null || row.songId === undefined ? null : toInt(row.songId),
        songName: row.songName === null || row.songName === undefined ? null : toText(row.songName),
        artistId:
            row.artistId === null || row.artistId === undefined ? null : toInt(row.artistId),
        artistName:
            row.artistName === null || row.artistName === undefined
                ? null
                : toText(row.artistName),
        totalPerformances: toInt(row.totalPerformances),
        totalStages: toInt(row.totalStages),
        totalEvents: toInt(row.totalEvents),
        lastPerformedDate: row.lastPerformedDate ? toText(row.lastPerformedDate) : null,
    }));

    return {
        rows,
        total,
        page,
        limit,
        totalPages,
    };
};
