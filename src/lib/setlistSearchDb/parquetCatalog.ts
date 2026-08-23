import rawCatalog from './parquetCatalog.json'

export type ParquetTier =
  | 'explore'
  | 'search'
  | 'core'
  | 'suggest'
  | 'detail'
  | 'performerSearch'

export type ParquetTableDefinition = {
  viewName: string
  fileName: string
  tiers: readonly ParquetTier[]
  optional?: boolean
  emptyTableSql?: string
}

export type ParquetCatalog = {
  version: number
  sharedSearchSuggestTier: boolean
  tables: readonly ParquetTableDefinition[]
}

// JSON is shared with the Node parquet builder, so both producer and browser
// loader derive file names, tiers, and optional-table fallbacks from one source.
export const PARQUET_CATALOG = rawCatalog as ParquetCatalog
export const PARQUET_CATALOG_VERSION = PARQUET_CATALOG.version
export const PARQUET_TABLE_DEFINITIONS = PARQUET_CATALOG.tables

export const tableHasTier = (
  definition: ParquetTableDefinition,
  tier: ParquetTier,
): boolean => definition.tiers.includes(tier)
