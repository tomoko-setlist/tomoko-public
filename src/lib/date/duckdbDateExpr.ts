// 先頭の LIKE は最適化用の短絡。'YYYY-MM-DD' ちょうど10文字なら以降の分岐と
// 必ず同じ結果になる（TIMESTAMP 解釈しても JST 加算で日付は変わらない）ため、
// 20万行規模の検索で TRY_CAST + strftime を全行評価するコストを避ける。
export const duckdbDateYmdExpr = (fieldRef: string): string => `
  CASE
    WHEN CAST(${fieldRef} AS TEXT) LIKE '____-__-__' THEN CAST(${fieldRef} AS TEXT)
    WHEN TRY_CAST(CAST(${fieldRef} AS TEXT) AS BIGINT) IS NOT NULL
    THEN
      CASE
        WHEN length(trim(CAST(${fieldRef} AS TEXT))) >= 13
        THEN strftime('%Y-%m-%d', CAST(to_timestamp(TRY_CAST(CAST(${fieldRef} AS TEXT) AS BIGINT) / 1000.0) AS TIMESTAMP) + INTERVAL 9 HOUR)
        ELSE strftime('%Y-%m-%d', CAST(to_timestamp(TRY_CAST(CAST(${fieldRef} AS TEXT) AS BIGINT)) AS TIMESTAMP) + INTERVAL 9 HOUR)
      END
    WHEN TRY_CAST(CAST(${fieldRef} AS TEXT) AS TIMESTAMP) IS NOT NULL
    THEN strftime('%Y-%m-%d', TRY_CAST(CAST(${fieldRef} AS TEXT) AS TIMESTAMP) + INTERVAL 9 HOUR)
    ELSE substr(CAST(${fieldRef} AS TEXT), 1, 10)
  END
`;
