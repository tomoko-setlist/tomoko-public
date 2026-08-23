import { escapeSqlLiteral, toInt, toText } from "./queryUtils";

import type { PerformerCountKind } from "./types";

export const SQL_ORDER_FALLBACK = 2147483647;
export const LIMIT_MIN = 1;
export const SONG_SETLIST_LIMIT_MAX = 400;
export const RELATED_EVENT_LIMIT_MAX = 200;
export const ARTIST_SONG_LIMIT_MAX = 5_000;
export const escapeSqlLikeLiteral = (value: string): string =>
    escapeSqlLiteral(value).replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");

export const normalizePerformerCountKind = (value: unknown): PerformerCountKind => {
    const kind = toText(value);
    return kind === "person" || kind === "group" ? kind : "text";
};

export const toNullableInt = (value: unknown): number | null =>
    value === null || value === undefined || value === "" ? null : toInt(value);
