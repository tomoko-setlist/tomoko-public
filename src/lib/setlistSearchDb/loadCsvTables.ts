
import {
  PARQUET_CATALOG,
  PARQUET_CATALOG_VERSION,
  PARQUET_TABLE_DEFINITIONS,
  tableHasTier,
} from './parquetCatalog'
import {
  createTaskLimiter,
  fetchParquetWithCache,
  getParquetFetchConcurrency,
  getTableAssetUrl,
  mapWithConcurrency,
  resolveReleaseMetadata,
  withCacheBust,
  RELEASE_CHECK_TIMEOUT_MS,
} from './parquetFetch'
import {
  PARQUET_CACHE_NAME,
  clearStoredParquetFileSizes,
  clearStoredParquetGeneratedAt,
  clearStoredSignature,
  clearStoredSnapshotSignature,
  consumeForceRefreshFlag,
  getLastReleaseCheckedAt,
  getReleaseCheckIntervalMs,
  getStoredParquetFileSizes,
  getStoredParquetGeneratedAt,
  getStoredSignature,
  getStoredSnapshotSignature,
  setLastReleaseCheckedAt,
  setStoredParquetFileSizes,
  setStoredParquetGeneratedAt,
  setStoredSignature,
  setStoredSnapshotSignature,
} from './parquetStorage'
import { refreshTableSchemaCache } from './tableSchemaCache'

import type { DbLoadTarget } from './types'
import type { AsyncDuckDB, AsyncDuckDBConnection } from '@duckdb/duckdb-wasm'

export type { DbLoadTarget } from './types'

export {
  getStoredParquetGeneratedAt,
  requestParquetForceRefresh,
} from './parquetStorage'

const SNAPSHOT_SCHEMA_VERSION = String(PARQUET_CATALOG_VERSION)
const SNAPSHOT_META_TABLE = 'app_snapshot_meta'
const DB_LOAD_DEBUG_STORAGE_KEY = 'tomoko:debugDbLoad'

export type ParquetLoadProgress = {
  phase: 'start' | 'loading' | 'done'
  loadedFiles: number
  totalFiles: number
  fileName?: string
  loadedBytes?: number
  totalBytes?: number
}

type LoadSearchTablesOptions = {
  target?: DbLoadTarget
  onProgress?: (progress: ParquetLoadProgress) => void
  // Fired once the core tables (home screen + setlist search) are queryable.
  onCoreReady?: () => void
  // Fired once detail-page tables are queryable (before search-alias / member-index tables).
  onDetailReady?: () => void
  // Bytes prefetched in parallel with DuckDB initialization.
  prefetch?: ParquetPrefetch
  // Whether the DuckDB database is OPFS-backed (snapshot survives reloads).
  persistentStorage?: boolean
}

type TableDefinition = (typeof PARQUET_TABLE_DEFINITIONS)[number]

const TABLE_DEFINITIONS: readonly TableDefinition[] = PARQUET_TABLE_DEFINITIONS
const CORE_TABLE_DEFINITIONS = TABLE_DEFINITIONS.filter((definition) =>
  tableHasTier(definition, 'core'),
)
const EXPLORE_TABLE_DEFINITIONS = TABLE_DEFINITIONS.filter((definition) =>
  tableHasTier(definition, 'explore'),
)
// Search and suggestion startup intentionally share one compact tier. Search
// needs the suggestion masters immediately, so splitting these would add a
// second fetch phase without reducing the first interactive payload.
const SEARCH_SUGGEST_TABLE_DEFINITIONS = TABLE_DEFINITIONS.filter(
  (definition) => tableHasTier(definition, 'search') || tableHasTier(definition, 'suggest'),
)
const SEARCH_TABLE_DEFINITIONS = PARQUET_CATALOG.sharedSearchSuggestTier
  ? SEARCH_SUGGEST_TABLE_DEFINITIONS
  : TABLE_DEFINITIONS.filter((definition) => tableHasTier(definition, 'search'))
const SUGGEST_TABLE_DEFINITIONS = PARQUET_CATALOG.sharedSearchSuggestTier
  ? SEARCH_SUGGEST_TABLE_DEFINITIONS
  : TABLE_DEFINITIONS.filter((definition) => tableHasTier(definition, 'suggest'))
const DETAIL_TABLE_DEFINITIONS = TABLE_DEFINITIONS.filter((definition) =>
  tableHasTier(definition, 'detail'),
)
const PERFORMER_SEARCH_TABLE_DEFINITIONS = TABLE_DEFINITIONS.filter((definition) =>
  tableHasTier(definition, 'performerSearch'),
)
const BACKGROUND_TABLE_DEFINITIONS = TABLE_DEFINITIONS.filter(
  (definition) => !tableHasTier(definition, 'core') && !tableHasTier(definition, 'detail'),
)
// Core → detail → background so home and detail pages unlock as early as possible.
const PREFETCH_ORDERED_DEFINITIONS = [
  ...CORE_TABLE_DEFINITIONS,
  ...DETAIL_TABLE_DEFINITIONS,
  ...BACKGROUND_TABLE_DEFINITIONS,
]

export const PARQUET_TABLE_FILE_COUNT = TABLE_DEFINITIONS.length
export const PARQUET_CORE_FILE_NAMES = CORE_TABLE_DEFINITIONS.map(({ fileName }) => fileName)
export const PARQUET_SEARCH_FILE_NAMES = SEARCH_TABLE_DEFINITIONS.map(({ fileName }) => fileName)
export const PARQUET_SUGGEST_FILE_NAMES = SUGGEST_TABLE_DEFINITIONS.map(
  ({ fileName }) => fileName,
)
export const PARQUET_SEARCH_AND_SUGGEST_SHARE_TIER =
  PARQUET_CATALOG.sharedSearchSuggestTier
const SNAPSHOT_REQUIRED_TABLES = TABLE_DEFINITIONS.map(({ viewName }) => viewName)

const escapeSqlLiteral = (value: string): string => `'${value.replace(/'/g, "''")}'`

const getPerfNow = (): number =>
  typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now()

const isDbLoadDebugEnabled = (): boolean => {
  const isDev = Boolean(import.meta.env.DEV)
  if (isDev) return true
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(DB_LOAD_DEBUG_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

const debugDbLoad = (label: string, startedAt: number, extra?: Record<string, unknown>) => {
  if (!isDbLoadDebugEnabled()) return
  const elapsedMs = Math.round(getPerfNow() - startedAt)
  console.debug('[setlistSearchDb] loadSearchTables', {
    label,
    elapsedMs,
    ...extra,
  })
}

const hasRelationColumn = async (
  conn: AsyncDuckDBConnection,
  relationName: string,
  columnName: string,
): Promise<boolean> => {
  const result = await conn.query(`
    SELECT COUNT(*) AS cnt
    FROM pragma_table_info('${relationName}')
    WHERE lower(name) = lower('${columnName}')
  `)
  const row = result.toArray()[0] as Record<string, unknown> | undefined
  return Number(row?.cnt ?? 0) > 0
}

const ensureSnapshotMetaTable = async (conn: AsyncDuckDBConnection): Promise<void> => {
  await conn.query(`
    CREATE TABLE IF NOT EXISTS ${SNAPSHOT_META_TABLE} (
      key TEXT PRIMARY KEY,
      value TEXT
    );
  `)
}

const readSnapshotMeta = async (
  conn: AsyncDuckDBConnection,
): Promise<Record<string, string>> => {
  await ensureSnapshotMetaTable(conn)
  const result = await conn.query(`
    SELECT CAST(key AS TEXT) AS key, CAST(value AS TEXT) AS value
    FROM ${SNAPSHOT_META_TABLE}
  `)
  const out: Record<string, string> = {}
  for (const row of result.toArray() as Array<Record<string, unknown>>) {
    const key = typeof row.key === 'string' ? row.key : null
    const value = typeof row.value === 'string' ? row.value : null
    if (key && value !== null) {
      out[key] = value
    }
  }
  return out
}

const writeSnapshotMeta = async (
  conn: AsyncDuckDBConnection,
  values: Record<string, string>,
): Promise<void> => {
  await ensureSnapshotMetaTable(conn)
  const entries = Object.entries(values)
  if (entries.length === 0) {
    return
  }
  const sql = entries
    .map(
      ([key, value]) =>
        `INSERT OR REPLACE INTO ${SNAPSHOT_META_TABLE}(key, value) VALUES (${escapeSqlLiteral(
          key,
        )}, ${escapeSqlLiteral(value)});`,
    )
    .join('\n')
  await conn.query(sql)
}

const hasAllSnapshotTables = async (conn: AsyncDuckDBConnection): Promise<boolean> => {
  const tableNames = SNAPSHOT_REQUIRED_TABLES.map((tableName) => escapeSqlLiteral(tableName)).join(', ')
  const result = await conn.query(`
    SELECT lower(table_name) AS table_name
    FROM information_schema.tables
    WHERE lower(table_schema) = 'main'
      AND lower(table_name) IN (${tableNames})
  `)
  const existing = new Set(
    (result.toArray() as Array<Record<string, unknown>>)
      .map((row) =>
        typeof row.table_name === 'string' ? row.table_name.toLowerCase() : '',
      ),
  )
  return SNAPSHOT_REQUIRED_TABLES.every((tableName) => existing.has(tableName.toLowerCase()))
}

const dropSnapshotTables = async (conn: AsyncDuckDBConnection): Promise<void> => {
  const sql = SNAPSHOT_REQUIRED_TABLES.map((tableName) => `DROP TABLE IF EXISTS ${tableName};`).join(
    '\n',
  )
  await conn.query(sql)
}

const syncCacheWithRelease = async (baseUrl: string, forceCheck: boolean): Promise<void> => {
  const now = Date.now()
  if (!forceCheck && now - getLastReleaseCheckedAt() < getReleaseCheckIntervalMs()) {
    return
  }

  try {
    const cacheBustToken = forceCheck ? String(Date.now()) : undefined
    const timeoutMs = forceCheck ? undefined : RELEASE_CHECK_TIMEOUT_MS
    const { signature, generatedAt, fileSizes } = await resolveReleaseMetadata(
      baseUrl,
      cacheBustToken,
      timeoutMs,
    )
    if (generatedAt) {
      setStoredParquetGeneratedAt(generatedAt)
    }
    if (fileSizes) {
      setStoredParquetFileSizes(fileSizes)
    }
    if (!signature) {
      setLastReleaseCheckedAt(now)
      return
    }
    const stored = getStoredSignature()
    if (stored && stored !== signature) {
      await clearParquetCache()
      setStoredSignature(signature)
    } else if (!stored) {
      // Storage may be unavailable in some environments. Avoid repeated cache wipe
      // when we cannot persist signature and continue with best-effort reuse.
      setStoredSignature(signature)
    }
    setLastReleaseCheckedAt(now)
  } catch {
    // If release signature check fails, keep existing cache and continue.
  }
}

export type ParquetPrefetch = {
  forceNetwork: boolean
  ready: Promise<void>
  ensure: (target: DbLoadTarget) => Promise<void>
  getBytes: (fileName: string) => Promise<Uint8Array> | undefined
  release?: (fileName: string) => void
}

let activeParquetPrefetch: ParquetPrefetch | null = null

// Starts downloading parquet assets in parallel with DuckDB WASM initialization.
// Skips downloading when the OPFS snapshot is very likely reusable.
// Safe to call multiple times; returns the same in-flight prefetch.
const definitionsForTarget = (target: DbLoadTarget): readonly TableDefinition[] => {
  switch (target) {
    case 'none':
      return []
    case 'explore':
      return EXPLORE_TABLE_DEFINITIONS
    case 'search':
      return SEARCH_TABLE_DEFINITIONS
    case 'core':
      return CORE_TABLE_DEFINITIONS
    case 'suggest':
      return SUGGEST_TABLE_DEFINITIONS
    case 'detail':
      return [...CORE_TABLE_DEFINITIONS, ...DETAIL_TABLE_DEFINITIONS]
    case 'full':
      return PREFETCH_ORDERED_DEFINITIONS
  }
}

export const startParquetPrefetch = (target: DbLoadTarget = 'full'): ParquetPrefetch => {
  if (activeParquetPrefetch) {
    void activeParquetPrefetch.ensure(target)
    return activeParquetPrefetch
  }
  const baseUrl = typeof window !== 'undefined' ? window.location.origin : ''
  const forceNetwork = consumeForceRefreshFlag()
  const byteMap = new Map<string, Promise<Uint8Array>>()
  const startedFiles = new Set<string>()
  const limit = createTaskLimiter(getParquetFetchConcurrency())
  let releaseReady: Promise<void> | null = null

  const ensure = async (requestedTarget: DbLoadTarget): Promise<void> => {
    if (!releaseReady) {
      releaseReady = (async () => {
    await syncCacheWithRelease(baseUrl, forceNetwork)
    if (!forceNetwork) {
      const expectedSignature = getStoredSignature()
      const snapshotSignature = getStoredSnapshotSignature()
      if (expectedSignature && snapshotSignature === expectedSignature) {
        return
      }
    }
      })()
    }
    await releaseReady
    if (!forceNetwork) {
      const expectedSignature = getStoredSignature()
      const snapshotSignature = getStoredSnapshotSignature()
      if (expectedSignature && snapshotSignature === expectedSignature) return
    }
    const cacheBustToken = forceNetwork ? String(Date.now()) : undefined
    for (const definition of definitionsForTarget(requestedTarget)) {
      if (startedFiles.has(definition.fileName)) continue
      startedFiles.add(definition.fileName)
      const assetUrl = getTableAssetUrl(baseUrl, definition.fileName)
      const requestUrl = withCacheBust(assetUrl, cacheBustToken)
      const promise = limit(() => fetchParquetWithCache(requestUrl, forceNetwork, assetUrl))
      // Errors are surfaced when the table loader consumes the promise.
      promise.catch(() => {})
      byteMap.set(definition.fileName, promise)
    }
  }

  const ready = ensure(target)
  ready.catch(() => {})

  activeParquetPrefetch = {
    forceNetwork,
    ready,
    ensure,
    getBytes: (fileName) => byteMap.get(fileName),
    release: (fileName) => {
      byteMap.delete(fileName)
    },
  }
  return activeParquetPrefetch
}

type ProgressTracker = {
  start: () => void
  advance: (fileName: string) => void
  done: () => void
}

const createProgressTracker = (
  onProgress: LoadSearchTablesOptions['onProgress'],
): ProgressTracker => {
  const totalFiles = TABLE_DEFINITIONS.length
  const sizes = getStoredParquetFileSizes()
  let totalBytes: number | null = null
  if (sizes) {
    let sum = 0
    let allKnown = true
    for (const definition of TABLE_DEFINITIONS) {
      const size = sizes[definition.fileName]
      if (typeof size !== 'number') {
        allKnown = false
        break
      }
      sum += size
    }
    totalBytes = allKnown ? sum : null
  }

  let loadedFiles = 0
  let loadedBytes = 0
  const byteFields = (): Pick<ParquetLoadProgress, 'loadedBytes' | 'totalBytes'> =>
    totalBytes !== null ? { loadedBytes, totalBytes } : {}

  return {
    start: () => {
      onProgress?.({ phase: 'start', loadedFiles: 0, totalFiles, ...byteFields() })
    },
    advance: (fileName: string) => {
      loadedFiles += 1
      if (totalBytes !== null && sizes) {
        loadedBytes += sizes[fileName] ?? 0
      }
      onProgress?.({
        phase: 'loading',
        loadedFiles,
        totalFiles,
        fileName,
        ...byteFields(),
      })
    },
    done: () => {
      loadedFiles = totalFiles
      if (totalBytes !== null) {
        loadedBytes = totalBytes
      }
      onProgress?.({ phase: 'done', loadedFiles: totalFiles, totalFiles, ...byteFields() })
    },
  }
}

const COMPATIBILITY_COLUMN_SQL: Readonly<Record<string, readonly string[]>> = {
  live_recording_releases: [
    'ALTER TABLE live_recording_releases ADD COLUMN IF NOT EXISTS retailUrlsJson TEXT;',
    'ALTER TABLE live_recording_releases ADD COLUMN IF NOT EXISTS coverageSourceKey TEXT;',
    'ALTER TABLE live_recording_releases ADD COLUMN IF NOT EXISTS officialEditionAnchorIndex BIGINT;',
    "ALTER TABLE live_recording_releases ADD COLUMN IF NOT EXISTS distributionKind TEXT DEFAULT 'GENERAL_RETAIL';",
    'ALTER TABLE live_recording_releases ADD COLUMN IF NOT EXISTS announcedAt TEXT;',
    'ALTER TABLE live_recording_releases ADD COLUMN IF NOT EXISTS salesDeadline TEXT;',
  ],
  group_memberships: [
    'ALTER TABLE group_memberships ADD COLUMN IF NOT EXISTS isHelloProject BOOLEAN DEFAULT true;',
  ],
}

const ensureCompatibilityColumns = async (
  conn: AsyncDuckDBConnection,
  relationNames: Iterable<string>,
): Promise<void> => {
  const sql = [...relationNames]
    .flatMap((relationName) => COMPATIBILITY_COLUMN_SQL[relationName] ?? [])
    .join('\n')
  if (sql) await conn.query(sql)
}

const registerAndCreateTables = async (
  conn: AsyncDuckDBConnection,
  db: AsyncDuckDB,
  baseUrl: string,
  forceNetwork: boolean,
  definitions: readonly TableDefinition[],
  tracker: ProgressTracker,
  getPrefetchedBytes?: ParquetPrefetch['getBytes'],
  releasePrefetchedBytes?: ParquetPrefetch['release'],
) => {
  const concurrency = getParquetFetchConcurrency()
  const cacheBustToken = forceNetwork ? String(Date.now()) : undefined

  const loadedTables = await mapWithConcurrency(
    definitions,
    concurrency,
    async (definition) => {
      const assetUrl = getTableAssetUrl(baseUrl, definition.fileName)
      const requestUrl = withCacheBust(assetUrl, cacheBustToken)
      let virtualFilePath: string | null = null
      try {
        let bytes: Uint8Array
        const prefetched = getPrefetchedBytes?.(definition.fileName)
        if (prefetched) {
          try {
            bytes = await prefetched
          } catch {
            bytes = await fetchParquetWithCache(requestUrl, forceNetwork, assetUrl)
          }
        } else {
          bytes = await fetchParquetWithCache(requestUrl, forceNetwork, assetUrl)
        }
        virtualFilePath = `cache/parquet/${definition.fileName}`
        await db.registerFileBuffer(virtualFilePath, bytes)
      } catch (error) {
        if (!definition.optional) {
          throw error
        }
      }
      tracker.advance(definition.fileName)
      return { ...definition, virtualFilePath }
    },
  )

  const createTableSql = loadedTables
    .map(
      ({ viewName, virtualFilePath, emptyTableSql }) =>
        virtualFilePath
          ? `CREATE OR REPLACE TABLE ${viewName} AS SELECT * FROM read_parquet('${virtualFilePath}');`
          : emptyTableSql,
    )
    .filter((sql): sql is string => Boolean(sql))
    .join('\n')

  const registeredFiles = loadedTables
    .map(({ fileName, virtualFilePath }) => ({ fileName, virtualFilePath }))
    .filter(
      (entry): entry is { fileName: string; virtualFilePath: string } =>
        entry.virtualFilePath !== null,
    )
  try {
    await conn.query(createTableSql)
    // Old parquet files may not have newly introduced columns. Apply all
    // compatibility DDL for this tier in a single worker round trip.
    await ensureCompatibilityColumns(
      conn,
      definitions.map(({ viewName }) => viewName),
    )
  } finally {
    // CREATE TABLE AS has copied all data into DuckDB. Keeping the registered
    // parquet buffers would retain a second copy in WASM memory.
    await Promise.all(
      registeredFiles.map(async ({ fileName, virtualFilePath }) => {
        releasePrefetchedBytes?.(fileName)
        if (typeof db.dropFile === 'function') {
          await db.dropFile(virtualFilePath)
        }
      }),
    )
  }
}

const tryReuseSnapshotTables = async (
  conn: AsyncDuckDBConnection,
  expectedSignature: string | null,
  onProgress?: LoadSearchTablesOptions['onProgress'],
): Promise<boolean> => {
  const meta = await readSnapshotMeta(conn)
  if (meta.schemaVersion !== SNAPSHOT_SCHEMA_VERSION) {
    return false
  }
  const snapshotSignature = meta.parquetSignature ?? null
  // If release signature cannot be resolved in current environment (timeout/storage),
  // still allow local snapshot reuse to avoid repeated full parquet downloads.
  if (expectedSignature && snapshotSignature && snapshotSignature !== expectedSignature) {
    return false
  }
  if (expectedSignature && !snapshotSignature) {
    return false
  }
  if (!(await hasAllSnapshotTables(conn))) {
    return false
  }
  const hasYoutubeId = await hasRelationColumn(conn, 'song_versions', 'youtubeId')
  if (!hasYoutubeId) {
    return false
  }

  if (meta.parquetGeneratedAt) {
    setStoredParquetGeneratedAt(meta.parquetGeneratedAt)
  }
  onProgress?.({
    phase: 'start',
    loadedFiles: SNAPSHOT_REQUIRED_TABLES.length,
    totalFiles: SNAPSHOT_REQUIRED_TABLES.length,
  })
  onProgress?.({
    phase: 'done',
    loadedFiles: SNAPSHOT_REQUIRED_TABLES.length,
    totalFiles: SNAPSHOT_REQUIRED_TABLES.length,
  })
  return true
}

export type SearchTableLoader = {
  ensure: (target: DbLoadTarget) => Promise<void>
  ensurePerformerSearch?: () => Promise<void>
}

export const createSearchTableLoader = (
  conn: AsyncDuckDBConnection,
  db: AsyncDuckDB,
  options?: LoadSearchTablesOptions,
): SearchTableLoader => {
  const startedAt = getPerfNow()
  const baseUrl = typeof window !== 'undefined' ? window.location.origin : ''
  const prefetch = options?.prefetch
  const forceNetwork = prefetch ? prefetch.forceNetwork : consumeForceRefreshFlag()
  const onProgress = options?.onProgress
  const persistentStorage = options?.persistentStorage ?? false
  let coreAnnounced = false
  let detailAnnounced = false
  let initialized = false
  let reusedSnapshot = false
  let forceRemainingNetwork = false
  const loadedTableNames = new Set<string>()
  let tracker: ProgressTracker | null = null
  let queue = Promise.resolve()
  const announceCoreReady = () => {
    if (coreAnnounced) return
    coreAnnounced = true
    options?.onCoreReady?.()
  }
  const announceDetailReady = () => {
    if (detailAnnounced) return
    detailAnnounced = true
    options?.onDetailReady?.()
  }

  const initialize = async (target: DbLoadTarget): Promise<void> => {
    if (initialized) return
    if (prefetch) {
      // Prefetch performs the release check before the snapshot decision.
      await prefetch.ensure(target)
    } else {
      await syncCacheWithRelease(baseUrl, forceNetwork)
    }
    debugDbLoad('release-check', startedAt, { forceNetwork, target })

    const expectedSignature = getStoredSignature()
    if (!forceNetwork) {
      try {
        reusedSnapshot = await tryReuseSnapshotTables(conn, expectedSignature, onProgress)
        if (reusedSnapshot) {
          if (persistentStorage && expectedSignature) setStoredSnapshotSignature(expectedSignature)
          await ensureCompatibilityColumns(conn, SNAPSHOT_REQUIRED_TABLES)
          await refreshTableSchemaCache(conn)
          for (const definition of TABLE_DEFINITIONS) {
            loadedTableNames.add(definition.viewName)
          }
          announceCoreReady()
          announceDetailReady()
          debugDbLoad('snapshot-reused', startedAt, { expectedSignature })
        }
      } catch {
        // Snapshot reuse failure should not block regular parquet loading.
      }
    }
    if (!reusedSnapshot) await dropSnapshotTables(conn)
    initialized = true
  }

  const loadStage = async (
    target: Exclude<DbLoadTarget, 'none'>,
    definitions: readonly TableDefinition[],
  ): Promise<boolean> => {
    const missingDefinitions = definitions.filter(
      ({ viewName }) => !loadedTableNames.has(viewName),
    )
    if (missingDefinitions.length === 0) return false
    if (prefetch && !forceRemainingNetwork) await prefetch.ensure(target)
    if (!tracker) {
      tracker = createProgressTracker(onProgress)
      tracker.start()
    }
    await registerAndCreateTables(
      conn,
      db,
      baseUrl,
      forceNetwork || forceRemainingNetwork,
      missingDefinitions,
      tracker,
      forceRemainingNetwork ? undefined : prefetch?.getBytes,
      forceRemainingNetwork ? undefined : prefetch?.release,
    )
    for (const definition of missingDefinitions) {
      loadedTableNames.add(definition.viewName)
    }
    return true
  }

  const finishFullLoad = async (): Promise<void> => {
    // Recover automatically from stale cached parquet (older schema without youtubeId).
    let tableSignature = getStoredSignature()
    if (!forceNetwork) {
      const hasYoutubeId = await hasRelationColumn(conn, 'song_versions', 'youtubeId')
      if (!hasYoutubeId) {
        const recoverySignature = tableSignature
        await clearParquetCache()
        await dropSnapshotTables(conn)
        tracker = createProgressTracker(onProgress)
        tracker.start()
        await registerAndCreateTables(conn, db, baseUrl, true, CORE_TABLE_DEFINITIONS, tracker)
        await registerAndCreateTables(conn, db, baseUrl, true, DETAIL_TABLE_DEFINITIONS, tracker)
        await registerAndCreateTables(conn, db, baseUrl, true, BACKGROUND_TABLE_DEFINITIONS, tracker)
        if (recoverySignature) setStoredSignature(recoverySignature)
        tableSignature = recoverySignature
        debugDbLoad('parquet-reloaded-for-schema', startedAt)
      }
    }
    await refreshTableSchemaCache(conn)
    tracker?.done()
    const generatedAt = getStoredParquetGeneratedAt()
    await writeSnapshotMeta(conn, {
      schemaVersion: SNAPSHOT_SCHEMA_VERSION,
      ...(tableSignature ? { parquetSignature: tableSignature } : {}),
      ...(generatedAt ? { parquetGeneratedAt: generatedAt } : {}),
    })
    if (persistentStorage && tableSignature) setStoredSnapshotSignature(tableSignature)
    else clearStoredSnapshotSignature()
    debugDbLoad('snapshot-meta-written', startedAt, { tableSignature, generatedAt })
  }

  const recoverStaleDetailSchema = async (): Promise<void> => {
    if (forceNetwork) return
    const hasYoutubeId = await hasRelationColumn(conn, 'song_versions', 'youtubeId')
    if (hasYoutubeId) return
    const recoverySignature = getStoredSignature()
    await clearParquetCache()
    if (recoverySignature) setStoredSignature(recoverySignature)
    forceRemainingNetwork = true
    await dropSnapshotTables(conn)
    tracker = createProgressTracker(onProgress)
    tracker.start()
    await registerAndCreateTables(conn, db, baseUrl, true, CORE_TABLE_DEFINITIONS, tracker)
    await registerAndCreateTables(conn, db, baseUrl, true, DETAIL_TABLE_DEFINITIONS, tracker)
    debugDbLoad('parquet-detail-reloaded-for-schema', startedAt)
  }

  const loadThrough = async (target: DbLoadTarget): Promise<void> => {
    if (target === 'none') return
    await initialize(target)
    if (reusedSnapshot) return
    if (target === 'explore') {
      if (await loadStage('explore', EXPLORE_TABLE_DEFINITIONS)) {
        await refreshTableSchemaCache(conn)
      }
      return
    }
    if (target === 'search') {
      if (await loadStage('search', SEARCH_TABLE_DEFINITIONS)) {
        await refreshTableSchemaCache(conn)
      }
      return
    }
    if (target === 'suggest') {
      if (await loadStage('suggest', SUGGEST_TABLE_DEFINITIONS)) {
        await refreshTableSchemaCache(conn)
      }
      return
    }
    if (target === 'core' || target === 'detail' || target === 'full') {
      const loadedCoreTables = await loadStage('core', CORE_TABLE_DEFINITIONS)
      if (loadedCoreTables) await refreshTableSchemaCache(conn)
      announceCoreReady()
    }
    if (target === 'detail' || target === 'full') {
      const loadedDetailTables = await loadStage('detail', DETAIL_TABLE_DEFINITIONS)
      await recoverStaleDetailSchema()
      if (loadedDetailTables) await refreshTableSchemaCache(conn)
      announceDetailReady()
    }
    if (target === 'full') {
      await loadStage('full', BACKGROUND_TABLE_DEFINITIONS)
      await finishFullLoad()
      debugDbLoad('parquet-loaded', startedAt, { forceNetwork })
    }
  }

  return {
    ensure: (target) => {
      const next = queue.then(() => loadThrough(target))
      queue = next.catch(() => {})
      return next
    },
    ensurePerformerSearch: () => {
      const next = queue.then(async () => {
        await initialize('core')
        if (reusedSnapshot) return
        const loadedCoreTables = await loadStage('core', CORE_TABLE_DEFINITIONS)
        if (loadedCoreTables) await refreshTableSchemaCache(conn)
        announceCoreReady()
        const loadedPerformerTables = await loadStage(
          'core',
          PERFORMER_SEARCH_TABLE_DEFINITIONS,
        )
        if (loadedPerformerTables) await refreshTableSchemaCache(conn)
      })
      queue = next.catch(() => {})
      return next
    },
  }
}

// Compatibility helper for callers that intentionally load a complete database.
export const loadSearchTables = async (
  conn: AsyncDuckDBConnection,
  db: AsyncDuckDB,
  options?: LoadSearchTablesOptions,
): Promise<void> => createSearchTableLoader(conn, db, options).ensure(options?.target ?? 'full')

export const clearParquetCache = async (): Promise<void> => {
  activeParquetPrefetch = null
  if (typeof window !== 'undefined' && 'caches' in window) {
    await caches.delete(PARQUET_CACHE_NAME)
    const cacheKeys = await caches.keys()
    const parquetUrls = TABLE_DEFINITIONS.map(({ fileName }) =>
      getTableAssetUrl(window.location.origin, fileName),
    )
    parquetUrls.push(`${window.location.origin}/data/parquet/manifest.json`)

    await Promise.all(
      cacheKeys.map(async (cacheName) => {
        // Runtime caches managed by service worker can keep stale parquet payloads.
        if (cacheName.startsWith('runtime-tomoko-pwa-')) {
          await caches.delete(cacheName)
          return
        }
        const cache = await caches.open(cacheName)
        await Promise.all(parquetUrls.map((url) => cache.delete(url)))
      }),
    )
  }
  clearStoredSignature()
  clearStoredParquetGeneratedAt()
  clearStoredSnapshotSignature()
  clearStoredParquetFileSizes()
  setLastReleaseCheckedAt(0)
}
