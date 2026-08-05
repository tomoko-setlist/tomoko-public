import { duckdbDateYmdExpr } from "../date/duckdbDateExpr";

/**
 * 公演日時点の会場名を venue_name_histories から解決する。
 * 該当履歴が無い場合は stages / setlists に格納された名称（現在名）へフォールバックする。
 */
export const duckdbVenueDisplayNameExpr = (
    venueIdRef: string,
    performanceDateRef: string,
    fallbackVenueNameRef: string,
): string => {
    const perfYmd = duckdbDateYmdExpr(performanceDateRef);
    const startYmd = duckdbDateYmdExpr("vnh.startDate");
    const endYmd = duckdbDateYmdExpr("vnh.endDate");

    return `
    COALESCE(
      (
        SELECT CAST(vnh.historyName AS TEXT)
        FROM venue_name_histories vnh
        WHERE CAST(vnh.venueId AS INTEGER) = CAST(${venueIdRef} AS INTEGER)
          AND ${startYmd} <= ${perfYmd}
          AND (
            CAST(vnh.endDate AS TEXT) IS NULL
            OR TRIM(CAST(vnh.endDate AS TEXT)) = ''
            OR ${endYmd} >= ${perfYmd}
          )
        ORDER BY ${startYmd} DESC, CAST(vnh.venueNameHistoryId AS INTEGER) DESC
        LIMIT 1
      ),
      CAST(${fallbackVenueNameRef} AS TEXT)
    )
  `.trim();
};

export const duckdbStageVenueNameExpr = (stageAlias = "s"): string =>
    duckdbVenueDisplayNameExpr(
        `${stageAlias}.venueId`,
        `${stageAlias}.date`,
        `${stageAlias}.venueName`,
    );

export const duckdbSetlistVenueNameExpr = (setlistAlias = "sl"): string =>
    duckdbVenueDisplayNameExpr(
        `${setlistAlias}.venueId`,
        `${setlistAlias}.date`,
        `${setlistAlias}.venueName`,
    );

/** キーワード検索用: 現在名・履歴名のいずれかにマッチさせる */
export const duckdbVenueNameKeywordSql = (
    venueIdRef: string,
    fallbackVenueNameRef: string,
): string =>
    `COALESCE(CAST(${fallbackVenueNameRef} AS TEXT), '') || ' ' || COALESCE(
      (
        SELECT string_agg(CAST(vnh.historyName AS TEXT), ' ')
        FROM venue_name_histories vnh
        WHERE CAST(vnh.venueId AS INTEGER) = CAST(${venueIdRef} AS INTEGER)
      ),
      ''
    )`;
