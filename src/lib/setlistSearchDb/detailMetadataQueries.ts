import { toText } from "./queryUtils";
import { hasTableColumnAsync } from "./tableSchemaCache";

import type * as duckdb from "@duckdb/duckdb-wasm";

const hasColumn = hasTableColumnAsync;

const TIMESTAMP_COLUMN_CANDIDATES = [
    "updatedAt",
    "updated_at",
    "createdAt",
    "created_at",
    "date",
    "releaseDate",
    "firstDate",
    "lastDate",
] as const;

const getTableLatestTimestamp = async (
    conn: duckdb.AsyncDuckDBConnection,
    tableName: string,
    whereSql: string,
): Promise<string | null> => {
    for (const columnName of TIMESTAMP_COLUMN_CANDIDATES) {
        if (!(await hasColumn(conn, tableName, columnName))) continue;
        const result = await conn.query(`
          SELECT CAST(MAX(TRY_CAST(CAST(${columnName} AS TEXT) AS TIMESTAMP)) AS TEXT) AS ts
          FROM ${tableName}
          ${whereSql}
        `);
        const row = result.toArray()[0] as Record<string, unknown> | undefined;
        const timestamp = toText(row?.ts);
        if (timestamp) return timestamp;
    }
    return null;
};

const pickLatestTimestamp = (candidates: Array<string | null>): string | null => {
    let bestMs = Number.NEGATIVE_INFINITY;
    let best: string | null = null;
    for (const candidate of candidates) {
        if (!candidate) continue;
        const parsedMs = Date.parse(candidate);
        if (Number.isNaN(parsedMs)) continue;
        if (parsedMs > bestMs) {
            bestMs = parsedMs;
            best = candidate;
        }
    }
    if (best) return best;
    const fallback = candidates.filter((value): value is string => Boolean(value)).sort();
    return fallback.length > 0 ? fallback[fallback.length - 1] : null;
};

export const getDetailLastUpdatedAt = async (
    conn: duckdb.AsyncDuckDBConnection,
    detailType:
        | "event"
        | "stage"
        | "venue"
        | "song"
        | "artist"
        | "album"
        | "member"
        | "group"
        | "creator",
    id: number,
): Promise<string | null> => {
    const safeId = Math.trunc(id);
    if (!Number.isFinite(safeId) || safeId <= 0) return null;

    const specsByType: Record<
        typeof detailType,
        Array<{ tableName: string; whereSql: string }>
    > = {
        event: [
            { tableName: "events", whereSql: `WHERE CAST(eventId AS INTEGER) = ${safeId}` },
            { tableName: "stages", whereSql: `WHERE CAST(eventId AS INTEGER) = ${safeId}` },
            { tableName: "setlists", whereSql: `WHERE CAST(eventId AS INTEGER) = ${safeId}` },
        ],
        stage: [
            { tableName: "stages", whereSql: `WHERE CAST(stageId AS INTEGER) = ${safeId}` },
            { tableName: "setlists", whereSql: `WHERE CAST(stageId AS INTEGER) = ${safeId}` },
            {
                tableName: "events",
                whereSql: `WHERE CAST(eventId AS INTEGER) IN (
                  SELECT CAST(eventId AS INTEGER)
                  FROM stages
                  WHERE CAST(stageId AS INTEGER) = ${safeId}
                )`,
            },
        ],
        venue: [
            { tableName: "venues", whereSql: `WHERE CAST(venueId AS INTEGER) = ${safeId}` },
            { tableName: "stages", whereSql: `WHERE CAST(venueId AS INTEGER) = ${safeId}` },
            { tableName: "setlists", whereSql: `WHERE CAST(venueId AS INTEGER) = ${safeId}` },
        ],
        song: [
            { tableName: "songs", whereSql: `WHERE CAST(songId AS INTEGER) = ${safeId}` },
            { tableName: "setlists", whereSql: `WHERE CAST(songId AS INTEGER) = ${safeId}` },
            { tableName: "song_versions", whereSql: `WHERE CAST(songId AS INTEGER) = ${safeId}` },
            { tableName: "album_tracks", whereSql: `WHERE CAST(songId AS INTEGER) = ${safeId}` },
        ],
        artist: [
            { tableName: "artist_profiles", whereSql: `WHERE CAST(artistId AS INTEGER) = ${safeId}` },
            { tableName: "songs", whereSql: `WHERE CAST(artistId AS INTEGER) = ${safeId}` },
            { tableName: "song_versions", whereSql: `WHERE CAST(artistId AS INTEGER) = ${safeId}` },
            { tableName: "albums", whereSql: `WHERE CAST(artistId AS INTEGER) = ${safeId}` },
            { tableName: "setlists", whereSql: `WHERE CAST(artistId AS INTEGER) = ${safeId}` },
        ],
        album: [
            { tableName: "albums", whereSql: `WHERE CAST(albumId AS INTEGER) = ${safeId}` },
            { tableName: "album_tracks", whereSql: `WHERE CAST(albumId AS INTEGER) = ${safeId}` },
        ],
        member: [
            { tableName: "persons", whereSql: `WHERE CAST(personId AS INTEGER) = ${safeId}` },
            { tableName: "member_profiles", whereSql: `WHERE CAST(personId AS INTEGER) = ${safeId}` },
            { tableName: "group_memberships", whereSql: `WHERE CAST(personId AS INTEGER) = ${safeId}` },
            { tableName: "member_colors", whereSql: `WHERE CAST(personId AS INTEGER) = ${safeId}` },
        ],
        group: [
            { tableName: "groups", whereSql: `WHERE CAST(groupId AS INTEGER) = ${safeId}` },
            { tableName: "group_aliases", whereSql: `WHERE CAST(groupId AS INTEGER) = ${safeId}` },
            { tableName: "group_memberships", whereSql: `WHERE CAST(groupId AS INTEGER) = ${safeId}` },
            { tableName: "group_roles", whereSql: `WHERE CAST(groupId AS INTEGER) = ${safeId}` },
        ],
        creator: [
            {
                tableName: "creator_profiles",
                whereSql: `WHERE CAST(creatorId AS INTEGER) = ${safeId}`,
            },
        ],
    };

    const specs = specsByType[detailType];
    const candidates: Array<string | null> = [];
    for (const spec of specs) {
        candidates.push(
            await getTableLatestTimestamp(conn, spec.tableName, spec.whereSql),
        );
    }
    return pickLatestTimestamp(candidates);
};
