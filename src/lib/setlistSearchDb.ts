import {
  getAlbumDetail,
  getAlbumsBySong,
  getAlbumTracks,
  getArtistAlbums,
  getArtistsAlbums,
  getArtistDetail,
  getArtistSongs,
  getArtistsSongs,
  getCreatorDetail,
  getCreatorSongsByRole,
  getDetailLastUpdatedAt,
  getEventDetail,
  getEventSetlistStructure,
  getEventSongPerformanceTrends,
  getEventSetlistSongStageIds,
  getEventPerformers,
  getEventOfficialLiveVideoCues,
  getEventStages,
  getGroupArtists,
  getGroupAlbums,
  getGroupDetail,
  getGroupDetails,
  getGroupEventStages,
  getGroupEvents,
  getGroupMembers,
  getGroupSetlists,
  getGroupStages,
  getHomeDailyDigest,
  getMemberArtists,
  getMemberColors,
  getMemberDetail,
  getMemberEventStages,
  getMemberEvents,
  getMemberProfile,
  getMemberSongHistory,
  getMemberGroupRoles,
  getMemberGroups,
  getMemberSetlists,
  getMemberStages,
  getDashboardData,
  getReleaseDbChanges,
  getReleaseNote,
  getRelatedSetlistsBySong,
  listReleaseNotes,
  listExploreOverviewMembers,
  listExploreOverviewSongs,
  getSetlistDetail,
  getSongDetail,
  getSongOfficialLiveVideoCues,
  getSongTopPercentiles,
  getSongSetlists,
  getSongPerformerCounts,
  getSongVersions,
  getStagePerformers,
  getStageOfficialLiveVideoCues,
  getStageLiveRecordingReleases,
  getEventLiveRecordingReleases,
  getStageDetail,
  getStageRouteTarget,
  getStageSetlists,
  getVenueDetail,
  getVenueDetails,
  getVenueTopPercentiles,
  getVenuePerformerCounts,
  getVenueStages,
  getCalendarMonth,
  listEventTags,
  listGroups,
  listMemberColorNames,
  listPrefectures,
  searchMembers,
  searchStatsAttributeRanking,
  searchStatsSetlistDetails,
  searchSongRanking,
  searchSongVersions,
  searchSongs,
} from './setlistSearchDb/detailQueries'
import { initDuckDb } from './setlistSearchDb/initDuckdb'
import {
  createSearchTableLoader,
  startParquetPrefetch,
  PARQUET_TABLE_FILE_COUNT,
} from './setlistSearchDb/loadCsvTables'
import {
  searchEventStageRows,
  searchSetlistRows,
} from './setlistSearchDb/searchSetlistRows'
import { suggestSearchCandidates } from './setlistSearchDb/suggestQueries'

import type { DuckDbLoadProgress } from './setlistSearchDb/initDuckdb'
import type { ParquetLoadProgress, ParquetPrefetch } from './setlistSearchDb/loadCsvTables'
import type { DbLoadTarget, SearchRequest, SetlistSearchDb } from './setlistSearchDb/types'

type CreateSetlistSearchDbOptions = {
  loadTarget?: DbLoadTarget
  onLoadProgress?: (progress: {
    phase: 'start' | 'loading' | 'done'
    loadedFiles: number
    totalFiles: number
    fileName?: string
    loadedBytes?: number
    totalBytes?: number
  }) => void
}

const FALLBACK_DUCKDB_FILE_COUNT = 2

const clampProgressCount = (value: number, min: number, max: number): number => {
  if (!Number.isFinite(value)) return min
  return Math.max(min, Math.min(max, Math.floor(value)))
}

const afterReady = <Args extends unknown[], Result>(
  ensure: () => Promise<void>,
  query: (...args: Args) => Promise<Result>,
): ((...args: Args) => Promise<Result>) => async (...args) => {
  await ensure()
  return query(...args)
}

export const createSetlistSearchDb = async (
  options?: CreateSetlistSearchDbOptions,
): Promise<SetlistSearchDb> => {
  const parquetTotalFiles = PARQUET_TABLE_FILE_COUNT
  let duckdbTotalFiles = FALLBACK_DUCKDB_FILE_COUNT

  const emitDuckDbProgress = (progress: DuckDbLoadProgress): void => {
    duckdbTotalFiles = Math.max(
      FALLBACK_DUCKDB_FILE_COUNT,
      clampProgressCount(progress.totalFiles, 1, 10),
    )
    const totalFiles = duckdbTotalFiles + parquetTotalFiles
    const loadedFiles = clampProgressCount(progress.loadedFiles, 0, duckdbTotalFiles)
    options?.onLoadProgress?.({
      phase: progress.phase,
      loadedFiles,
      totalFiles,
      fileName: progress.fileName,
    })
  }

  const emitParquetProgress = (progress: ParquetLoadProgress): void => {
    const totalFiles = duckdbTotalFiles + parquetTotalFiles
    const loadedParquetFiles = clampProgressCount(progress.loadedFiles, 0, parquetTotalFiles)
    options?.onLoadProgress?.({
      phase: progress.phase,
      loadedFiles: duckdbTotalFiles + loadedParquetFiles,
      totalFiles,
      fileName: progress.fileName,
      loadedBytes: progress.loadedBytes,
      totalBytes: progress.totalBytes,
    })
  }

  const initialTarget = options?.loadTarget ?? 'core'

  // Start only the requested parquet tier in parallel with DuckDB WASM initialization.
  let prefetch: ParquetPrefetch | undefined
  if (initialTarget !== 'none' && typeof window !== 'undefined') {
    try {
      prefetch = startParquetPrefetch(initialTarget)
    } catch {
      prefetch = undefined
    }
  }

  const { conn, db, worker, persistent } = await initDuckDb({
    onProgress: emitDuckDbProgress,
  })

  const tableLoader = createSearchTableLoader(conn, db, {
    onProgress: emitParquetProgress,
    prefetch,
    persistentStorage: persistent,
  })
  const ensureExploreReady = () => tableLoader.ensure('explore')
  const ensureSearchReady = () => tableLoader.ensure('search')
  const ensureCoreReady = () => tableLoader.ensure('core')
  const ensureSuggestReady = () => tableLoader.ensure('suggest')
  const ensureDetailReady = () => tableLoader.ensure('detail')
  const ensureReady = () => tableLoader.ensure('full')
  const ensurePerformerSearchReady = () =>
    tableLoader.ensurePerformerSearch?.() ?? tableLoader.ensure('full')

  // `none` intentionally initializes no parquet tables. Other targets resolve only
  // after their requested tier is queryable.
  await tableLoader.ensure(initialTarget)

  const query = async (request: SearchRequest) => {
    await ensureCoreReady()
    if (request.normalizedPerformerKeys?.trim()) {
      await ensurePerformerSearchReady()
    }
    return searchSetlistRows(conn, request)
  }
  const queryEventStages = async (request: SearchRequest, eventId: number) => {
    await ensureCoreReady()
    return searchEventStageRows(conn, request, eventId)
  }
  const getCalendarMonthData = async (year: number, month: number) => {
    return getCalendarMonth(conn, year, month)
  }
  const suggestByRequest = async (request: Parameters<typeof suggestSearchCandidates>[1]) => {
    if (request.field === 'sectionName' || request.field === 'stagePattern') await ensureCoreReady()
    else await ensureSuggestReady()
    return suggestSearchCandidates(conn, request)
  }
  const getEventDetailById = async (eventId: number) => getEventDetail(conn, eventId)
  const getEventSetlistStructureById = async (eventId: number) =>
    getEventSetlistStructure(conn, eventId)
  const getEventSongPerformanceTrendsById = async (eventId: number) =>
    getEventSongPerformanceTrends(conn, eventId)
  const getEventSetlistSongStageIdsById = async (eventId: number, songId: number) =>
    getEventSetlistSongStageIds(conn, eventId, songId)
  const getEventPerformersById = async (eventId: number) => getEventPerformers(conn, eventId)
  const getEventStagesById = async (eventId: number) => getEventStages(conn, eventId)
  const getStageDetailById = async (stageId: number) => getStageDetail(conn, stageId)
  const getStageRouteTargetById = async (stageId: number) => getStageRouteTarget(conn, stageId)
  const getStageSetlistsById = async (stageId: number) => getStageSetlists(conn, stageId)
  const getStageOfficialLiveVideoCuesById = async (stageId: number) =>
    getStageOfficialLiveVideoCues(conn, stageId)
  const getEventOfficialLiveVideoCuesById = async (eventId: number) =>
    getEventOfficialLiveVideoCues(conn, eventId)
  const getSongOfficialLiveVideoCuesById = async (songId: number) =>
    getSongOfficialLiveVideoCues(conn, songId)
  const getStageLiveRecordingReleasesById = async (stageId: number) =>
    getStageLiveRecordingReleases(conn, stageId)
  const getEventLiveRecordingReleasesById = async (eventId: number) =>
    getEventLiveRecordingReleases(conn, eventId)
  const getSetlistDetailById = async (setlistId: number) => getSetlistDetail(conn, setlistId)
  const getRelatedSetlistsBySongId = async (songId: number, limit?: number) =>
    getRelatedSetlistsBySong(conn, songId, limit)
  const getSongDetailById = async (songId: number) => getSongDetail(conn, songId)
  const getSongTopPercentilesById = async (songId: number) => getSongTopPercentiles(conn, songId)
  const getSongSetlistsById = async (songId: number, limit?: number) => getSongSetlists(conn, songId, limit)
  const getSongPerformerCountsById = async (songId: number, limit?: number) =>
    getSongPerformerCounts(conn, songId, limit)
  const getSongVersionsById = async (songId: number) => getSongVersions(conn, songId)
  const getCreatorDetailById = async (creatorId: number) => getCreatorDetail(conn, creatorId)
  const getCreatorSongsByRoleById = async (
    creatorId: number,
    role: "lyricist" | "composer" | "arranger",
    limit?: number,
  ) => getCreatorSongsByRole(conn, creatorId, role, limit)
  const getArtistDetailById = async (artistId: number) => getArtistDetail(conn, artistId)
  const getArtistSongsById = async (artistId: number, limit?: number) => getArtistSongs(conn, artistId, limit)
  const getArtistAlbumsById = async (artistId: number, limit?: number) => getArtistAlbums(conn, artistId, limit)
  const getAlbumDetailById = async (albumId: number) => getAlbumDetail(conn, albumId)
  const getAlbumTracksById = async (albumId: number) => getAlbumTracks(conn, albumId)
  const getAlbumsBySongId = async (songId: number) => getAlbumsBySong(conn, songId)
  const getVenueDetailById = async (venueId: number) => getVenueDetail(conn, venueId)
  const getVenueDetailsByIds = async (venueIds: number[]) => getVenueDetails(conn, venueIds)
  const getVenueTopPercentilesById = async (venueId: number) => getVenueTopPercentiles(conn, venueId)
  const getVenuePerformerCountsById = async (venueId: number, limit?: number) =>
    getVenuePerformerCounts(conn, venueId, limit)
  const getVenueStagesById = async (venueId: number) => getVenueStages(conn, venueId)
  const searchSongsByRequest = async (request: Parameters<typeof searchSongs>[1]) => searchSongs(conn, request)
  const listExploreOverviewSongsData = async () => listExploreOverviewSongs(conn)
  // Song-version lookup joins album tables to exclude live-album versions. Those
  // tables are loaded with the detail dataset, whereas the submission modal is
  // available as soon as the core dataset is ready.
  const searchSongVersionsByTerm = async (term: string, limit?: number) => {
    await ensureDetailReady()
    return searchSongVersions(conn, term, limit)
  }
  const searchSongRankingByRequest = async (request: Parameters<typeof searchSongRanking>[1]) =>
    searchSongRanking(conn, request)
  const searchStatsAttributeRankingByRequest = async (request: Parameters<typeof searchStatsAttributeRanking>[1]) => {
    await ensureReady()
    return searchStatsAttributeRanking(conn, request)
  }
  const searchStatsSetlistDetailsByRequest = async (request: Parameters<typeof searchStatsSetlistDetails>[1]) => {
    await ensureReady()
    return searchStatsSetlistDetails(conn, request)
  }
  const searchMembersByRequest = async (request: Parameters<typeof searchMembers>[1]) => {
    await ensureExploreReady()
    return searchMembers(conn, request)
  }
  const listExploreOverviewMembersData = async () => listExploreOverviewMembers(conn)
  const getMemberDetailById = async (personId: number) => getMemberDetail(conn, personId)
  const getMemberProfileById = async (personId: number) => getMemberProfile(conn, personId)
  const getMemberGroupsById = async (personId: number, limit: number) => getMemberGroups(conn, personId, limit)
  const getMemberColorsById = async (personId: number, limit: number) => {
    await ensureReady()
    return getMemberColors(conn, personId, limit)
  }
  const getMemberArtistsById = async (personId: number, limit: number) => getMemberArtists(conn, personId, limit)
  const getMemberSetlistsById = async (personId: number, limit?: number) => getMemberSetlists(conn, personId, limit)
  const getMemberSongHistoryById = async (personId: number) => getMemberSongHistory(conn, personId)
  const getMemberEventsById = async (personId: number, limit?: number) => getMemberEvents(conn, personId, limit)
  const getMemberEventStagesById = async (personId: number, eventId: number) =>
    getMemberEventStages(conn, personId, eventId)
  const getMemberStagesById = async (personId: number) => getMemberStages(conn, personId)
  const getMemberGroupRolesById = async (personId: number, limit: number) => getMemberGroupRoles(conn, personId, limit)
  const getArtistsSongsByIds = async (artistIds: number[]) => getArtistsSongs(conn, artistIds)
  const getArtistsAlbumsByIds = async (artistIds: number[]) => getArtistsAlbums(conn, artistIds)
  const getGroupDetailById = async (groupId: number) => getGroupDetail(conn, groupId)
  const getGroupDetailsByIds = async (groupIds: number[]) => getGroupDetails(conn, groupIds)
  const getGroupMembersById = async (groupId: number, limit?: number) => getGroupMembers(conn, groupId, limit)
  const getGroupArtistsById = async (groupId: number, limit?: number) => getGroupArtists(conn, groupId, limit)
  const getGroupAlbumsById = async (groupId: number, limit?: number) => getGroupAlbums(conn, groupId, limit)
  const getGroupSetlistsById = async (groupId: number, limit?: number) => getGroupSetlists(conn, groupId, limit)
  const getGroupEventsById = async (groupId: number, limit?: number) => getGroupEvents(conn, groupId, limit)
  const getGroupEventStagesById = async (groupId: number, eventId: number) =>
    getGroupEventStages(conn, groupId, eventId)
  const getGroupStagesById = async (groupId: number) => getGroupStages(conn, groupId)
  const getStagePerformersById = async (stageId: number) => getStagePerformers(conn, stageId)
  const getDetailLastUpdated = async (
    detailType: "event" | "stage" | "venue" | "song" | "artist" | "album" | "member" | "group" | "creator",
    id: number,
  ) => getDetailLastUpdatedAt(conn, detailType, id)
  const listEventTagsData = async () => listEventTags(conn)
  const listGroupsData = async () => listGroups(conn)
  const listPrefecturesData = async () => listPrefectures(conn)
  const listMemberColorNamesData = async () => {
    await ensureReady()
    return listMemberColorNames(conn)
  }
  const listReleaseNotesData = async (limit = 120) => listReleaseNotes(conn, limit)
  const getReleaseNoteById = async (releaseId: number) => getReleaseNote(conn, releaseId)
  const getReleaseDbChangesById = async (releaseId: number, limit = 200) =>
    getReleaseDbChanges(conn, releaseId, limit)
  const getHomeDailyDigestByDate = async (referenceDate: string) =>
    getHomeDailyDigest(conn, referenceDate)
  const getDashboardDataFn = async () => getDashboardData(conn)

  const close = (): void => {
    void conn.close()
    void db.terminate()
    worker.terminate()
  }

  const result: SetlistSearchDb = {
    ensureExploreReady,
    ensureSearchReady,
    ensureCoreReady,
    ensureSuggestReady,
    ensureDetailReady,
    ensureReady,
    query,
    queryEventStages,
    suggest: suggestByRequest,
    getCalendarMonth: getCalendarMonthData,
    getEventDetail: getEventDetailById,
    getEventSetlistStructure: afterReady(ensureDetailReady, getEventSetlistStructureById),
    getEventSongPerformanceTrends: afterReady(ensureDetailReady, getEventSongPerformanceTrendsById),
    getEventSetlistSongStageIds: afterReady(ensureDetailReady, getEventSetlistSongStageIdsById),
    getEventPerformers: afterReady(ensureDetailReady, getEventPerformersById),
    getEventStages: afterReady(ensureDetailReady, getEventStagesById),
    getStageRouteTarget: afterReady(ensureDetailReady, getStageRouteTargetById),
    getStageDetail: afterReady(ensureDetailReady, getStageDetailById),
    getStagePerformers: afterReady(ensureDetailReady, getStagePerformersById),
    getStageSetlists: afterReady(ensureDetailReady, getStageSetlistsById),
    getStageOfficialLiveVideoCues: getStageOfficialLiveVideoCuesById,
    getEventOfficialLiveVideoCues: getEventOfficialLiveVideoCuesById,
    getSongOfficialLiveVideoCues: getSongOfficialLiveVideoCuesById,
    getStageLiveRecordingReleases: getStageLiveRecordingReleasesById,
    getEventLiveRecordingReleases: getEventLiveRecordingReleasesById,
    getSetlistDetail: getSetlistDetailById,
    getRelatedSetlistsBySong: getRelatedSetlistsBySongId,
    getSongDetail: getSongDetailById,
    getSongTopPercentiles: afterReady(ensureDetailReady, getSongTopPercentilesById),
    getSongSetlists: afterReady(ensureDetailReady, getSongSetlistsById),
    getSongPerformerCounts: afterReady(ensureDetailReady, getSongPerformerCountsById),
    getSongVersions: afterReady(ensureDetailReady, getSongVersionsById),
    getCreatorDetail: afterReady(ensureDetailReady, getCreatorDetailById),
    getCreatorSongsByRole: afterReady(ensureDetailReady, getCreatorSongsByRoleById),
    getArtistDetail: afterReady(ensureDetailReady, getArtistDetailById),
    getArtistSongs: afterReady(ensureDetailReady, getArtistSongsById),
    getArtistAlbums: afterReady(ensureDetailReady, getArtistAlbumsById),
    getArtistsSongs: afterReady(ensureDetailReady, getArtistsSongsByIds),
    getArtistsAlbums: afterReady(ensureDetailReady, getArtistsAlbumsByIds),
    getAlbumDetail: afterReady(ensureDetailReady, getAlbumDetailById),
    getAlbumTracks: afterReady(ensureDetailReady, getAlbumTracksById),
    getAlbumsBySong: afterReady(ensureDetailReady, getAlbumsBySongId),
    getVenueDetail: afterReady(ensureDetailReady, getVenueDetailById),
    getVenueDetails: afterReady(ensureDetailReady, getVenueDetailsByIds),
    getVenueTopPercentiles: afterReady(ensureDetailReady, getVenueTopPercentilesById),
    getVenuePerformerCounts: afterReady(ensureDetailReady, getVenuePerformerCountsById),
    getVenueStages: afterReady(ensureDetailReady, getVenueStagesById),
    listEventTags: listEventTagsData,
    listGroups: afterReady(ensureExploreReady, listGroupsData),
    listPrefectures: listPrefecturesData,
    listMemberColorNames: afterReady(ensureDetailReady, listMemberColorNamesData),
    searchSongs: afterReady(ensureExploreReady, searchSongsByRequest),
    listExploreOverviewSongs: afterReady(ensureExploreReady, listExploreOverviewSongsData),
    searchSongVersions: afterReady(ensureDetailReady, searchSongVersionsByTerm),
    searchSongRanking: afterReady(ensureDetailReady, searchSongRankingByRequest),
    searchStatsAttributeRanking: afterReady(ensureReady, searchStatsAttributeRankingByRequest),
    searchStatsSetlistDetails: afterReady(ensureReady, searchStatsSetlistDetailsByRequest),
    searchMembers: afterReady(ensureExploreReady, searchMembersByRequest),
    listExploreOverviewMembers: afterReady(ensureExploreReady, listExploreOverviewMembersData),
    getMemberDetail: afterReady(ensureDetailReady, getMemberDetailById),
    getMemberProfile: afterReady(ensureDetailReady, getMemberProfileById),
    getMemberGroups: afterReady(ensureDetailReady, getMemberGroupsById),
    getMemberColors: afterReady(ensureDetailReady, getMemberColorsById),
    getMemberArtists: afterReady(ensureDetailReady, getMemberArtistsById),
    getMemberSetlists: afterReady(ensureDetailReady, getMemberSetlistsById),
    getMemberSongHistory: afterReady(ensureDetailReady, getMemberSongHistoryById),
    getMemberEvents: afterReady(ensureDetailReady, getMemberEventsById),
    getMemberEventStages: afterReady(ensureDetailReady, getMemberEventStagesById),
    getMemberStages: afterReady(ensureDetailReady, getMemberStagesById),
    getGroupDetail: afterReady(ensureDetailReady, getGroupDetailById),
    getGroupDetails: afterReady(ensureExploreReady, getGroupDetailsByIds),
    getGroupMembers: afterReady(ensureDetailReady, getGroupMembersById),
    getGroupArtists: afterReady(ensureDetailReady, getGroupArtistsById),
    getGroupAlbums: afterReady(ensureDetailReady, getGroupAlbumsById),
    getGroupSetlists: afterReady(ensureDetailReady, getGroupSetlistsById),
    getGroupEvents: afterReady(ensureDetailReady, getGroupEventsById),
    getGroupEventStages: afterReady(ensureDetailReady, getGroupEventStagesById),
    getGroupStages: afterReady(ensureDetailReady, getGroupStagesById),
    getDetailLastUpdated: afterReady(ensureDetailReady, getDetailLastUpdated),
    getMemberGroupRoles: afterReady(ensureDetailReady, getMemberGroupRolesById),
    listReleaseNotes: listReleaseNotesData,
    getReleaseNote: getReleaseNoteById,
    getReleaseDbChanges: getReleaseDbChangesById,
    getHomeDailyDigest: getHomeDailyDigestByDate,
    getDashboardData: getDashboardDataFn,
    close,
  }
  // Keep legacy promise properties lazy: merely creating a core DB must not start
  // detail/background downloads, while existing consumers can still await them.
  // They must stay non-enumerable because devtools and object inspectors enumerate
  // the DB object and would otherwise invoke every getter, including `whenReady`.
  Object.defineProperties(result, {
    whenExploreReady: { enumerable: false, get: ensureExploreReady },
    whenDetailReady: { enumerable: false, get: ensureDetailReady },
    whenReady: { enumerable: false, get: ensureReady },
  })
  return result
}
