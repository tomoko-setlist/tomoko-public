import {
    useCallback,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
} from "react";

import {
    LatestSearchQueue,
    readSearchBootstrapCache,
    readStoredParquetSignature,
    resolveSuggestVariant,
    SearchResultCache,
    writeSearchBootstrapCache,
} from "./searchPageExecution";
import {
    addConditionGroup as appendConditionGroup,
    addConditionValue as appendConditionValue,
    buildSearchRequest,
    conditionGroupsFromLegacy,
    groupConditionWithPrevious,
    normalizeConditionGroups,
    normalizeConditionMethod,
    parseNormalizedPerformerSelections,
    textSearchInputKey,
    ungroupConditionRow,
    updateConditionGroupField as replaceConditionGroupField,
    type NormalizedPerformerSelection,
} from "./searchPageModel";
import { persistSearchPageState, replaceSearchPageUrl } from "./searchPagePersistence";
import { useDbSuggestions } from "./useDbSuggestions";
import { isDbSearchUsable } from "./useSetlistSearchDb";
import {
    DEFAULT_PAGE,
    DEFAULT_PAGE_SIZE,
    normalizePageSize,
    SEARCH_INPUT_DEBOUNCE_MS,
} from "../lib/constants/searchDefaults";
import { DB_REFRESH_EVENT } from "../lib/dbRefreshEvent";
import { sortEventTagsByPriority } from "../lib/eventTagPriority";
import { recordSearchAnalytics } from "../lib/searchAnalytics";
import {
    coerceDateRangeForMode,
    formatDateRangeLabel,
    formatYmd,
} from "../lib/searchDateRange";
import {
    DEFAULT_STATE,
    STORAGE_KEY,
    applyLiveSearchTodayDateDefault,
    loadPersistedState,
    loadStateFromUrl,
    type PersistedState,
    type SearchMode,
} from "../lib/searchUiState";
import {
    type AdvancedConditionField,
    type AdvancedConditionGroup,
    type AdvancedConditionValue,
    DEFAULT_FIELD_SEARCH_METHODS,
    type FieldSearchMethods,
    type SearchDateMode,
    type SearchMethod,
    type SearchRequest,
    type SearchSuggestVariant,
    type SearchResponse,
    type SearchUnit,
    type SetlistSearchDb,
    type SortBy,
    type SortOrder,
    type MasterOption,
} from "../lib/setlistSearchDb/types";


import type { DbState } from "./useSetlistSearchDb";

type SearchTag = {
    key: string;
    label: string;
    clear: () => void;
};

// State is already hydrated synchronously from the URL/storage, so delaying
// the first result query only adds a visible pause after a screen transition.
const INITIAL_SEARCH_DEBOUNCE_MS = 0;
const LIVE_SEARCH_UNIT: SearchUnit = "stage";
const ADVANCED_CONDITION_FIELD_LABELS: Record<AdvancedConditionField, string> = {
    songName: "楽曲名",
    personName: "歌唱者",
    artistName: "アーティスト",
    lyricistName: "作詞",
    composerName: "作曲",
    arrangerName: "編曲",
    eventName: "イベント名",
    venueName: "会場名",
    stagePattern: "ステージパターン",
    eventTag: "イベントタグ",
    prefectureId: "開催地",
};

const SORT_OPTIONS: Record<SearchUnit, Array<{ value: SortBy; label: string }>> = {
    stage: [
        { value: "event", label: "イベント名" },
        { value: "date", label: "開催日" },
        { value: "venue", label: "会場名" },
    ],
    setlist: [
        { value: "title", label: "楽曲名" },
        { value: "performer", label: "歌唱者" },
        { value: "artist", label: "アーティスト" },
        { value: "event", label: "イベント名" },
        { value: "date", label: "開催日" },
        { value: "venue", label: "会場名" },
    ],
};

export type SearchResultTableHeader = {
    label: string;
    sortBy?: SortBy;
};

const TABLE_HEADERS_BY_UNIT: Record<SearchUnit, SearchResultTableHeader[]> = {
    stage: [
        { label: "イベント", sortBy: "event" },
        { label: "セトリ" },
        { label: "開催日", sortBy: "date" },
        { label: "開演時間" },
        { label: "会場", sortBy: "venue" },
        { label: "開催地" },
        { label: "タグ" },
    ],
    setlist: [
        { label: "セトリ" },
        { label: "楽曲", sortBy: "title" },
        { label: "歌唱者", sortBy: "performer" },
        { label: "アーティスト", sortBy: "artist" },
        { label: "パターン" },
        { label: "イベント", sortBy: "event" },
        { label: "開催日", sortBy: "date" },
        { label: "会場", sortBy: "venue" },
    ],
};

export function getTableHeaders(searchUnit: SearchUnit): SearchResultTableHeader[] {
    return TABLE_HEADERS_BY_UNIT[searchUnit].map((header) => ({ ...header }));
}

const EMPTY_RESULT: SearchResponse = {
    rows: [],
    total: 0,
    page: DEFAULT_PAGE,
    limit: DEFAULT_PAGE_SIZE,
    totalPages: DEFAULT_PAGE,
};

export function useSearchPageState({
    db,
    dbState,
    navigateHome,
    syncUrlWithSearchState,
}: {
    db: SetlistSearchDb | null;
    dbState: DbState;
    navigateHome: () => void;
    syncUrlWithSearchState: boolean;
}) {
    const initial = useMemo(() => {
        const persisted = loadPersistedState();
        const url = loadStateFromUrl();
        const merged = {
            ...persisted,
            ...url,
        };
        const hasDateInUrl = url.dateFrom !== undefined || url.dateTo !== undefined;
        return applyLiveSearchTodayDateDefault(merged, { hasDateInUrl });
    }, []);

    const [searchMode, setSearchMode] = useState<SearchMode>(initial.searchMode);
    const [searchUnit, setSearchUnit] = useState<SearchUnit>(initial.searchUnit);
    const [groupByEvent, setGroupByEvent] = useState<boolean>(initial.groupByEvent);
    const [groupByEventSong, setGroupByEventSong] = useState<boolean>(
        initial.groupByEventSong,
    );
    const [officialLiveVideoOnly, setOfficialLiveVideoOnly] = useState<boolean>(
        initial.officialLiveVideoOnly,
    );
    const [commercialRecordingOnly, setCommercialRecordingOnly] = useState<boolean>(
        initial.commercialRecordingOnly,
    );
    const [query, setQuery] = useState<string>(initial.query);
    const [normalizedPerformerSelections, setNormalizedPerformerSelections] =
        useState<NormalizedPerformerSelection[]>(() =>
            parseNormalizedPerformerSelections(
                initial.normalizedPerformerKeys ?? "",
                initial.normalizedPerformerSelections,
            ),
        );
    const [personName, setPersonName] = useState<string>(initial.personName);
    const [songName, setSongName] = useState<string>(initial.songName);
    const [artistName, setArtistName] = useState<string>(initial.artistName);
    const [lyricistName, setLyricistName] = useState<string>(initial.lyricistName);
    const [composerName, setComposerName] = useState<string>(initial.composerName);
    const [arrangerName, setArrangerName] = useState<string>(initial.arrangerName);
    const [eventName, setEventName] = useState<string>(initial.eventName);
    const [venueName, setVenueName] = useState<string>(initial.venueName);
    const [eventTag, setEventTag] = useState<string>(initial.eventTag);
    const [stagePattern, setStagePattern] = useState<string>(initial.stagePattern);
    const [conditionGroups, setConditionGroups] = useState<AdvancedConditionGroup[]>(() => {
        if (Array.isArray(initial.conditionGroups) && initial.conditionGroups.length > 0) {
            return normalizeConditionGroups(initial.conditionGroups);
        }
        return conditionGroupsFromLegacy({
            personName: initial.personName,
            songName: initial.songName,
            artistName: initial.artistName,
            lyricistName: initial.lyricistName,
            composerName: initial.composerName,
            arrangerName: initial.arrangerName,
            eventName: initial.eventName,
            venueName: initial.venueName,
            stagePattern: initial.stagePattern,
            eventTag: initial.eventTag,
            prefectureIds: initial.prefectureIds,
            fieldSearchMethods:
                initial.fieldSearchMethods ?? DEFAULT_FIELD_SEARCH_METHODS,
        });
    });
    const [conditionTopLevelJoin, setConditionTopLevelJoin] = useState<"and" | "or">(
        initial.conditionTopLevelJoin === "or" ? "or" : "and",
    );
    const [prefectureIds, setPrefectureIds] = useState<string>(initial.prefectureIds);
    const [fieldSearchMethods, setFieldSearchMethods] = useState<FieldSearchMethods>(
        initial.fieldSearchMethods ?? DEFAULT_FIELD_SEARCH_METHODS,
    );
    const initialDateMode: SearchDateMode = initial.dateMode === "date" ? "date" : "year";
    const initialDateRange = coerceDateRangeForMode(initialDateMode, {
        dateFrom: initial.dateFrom,
        dateTo: initial.dateTo,
    });
    const [dateMode, setDateMode] = useState<SearchDateMode>(initialDateMode);
    const [dateFrom, setDateFrom] = useState<string>(initialDateRange.dateFrom);
    const [dateTo, setDateTo] = useState<string>(initialDateRange.dateTo);
    const [dateToUsesTodayDefault, setDateToUsesTodayDefault] = useState<boolean>(
        initial.dateToUsesTodayDefault === true,
    );
    const [liveSearchDateDefaultInitialized, setLiveSearchDateDefaultInitialized] =
        useState<boolean>(initial.liveSearchDateDefaultInitialized === true);
    const [sortBy, setSortBy] = useState<SortBy>(initial.sortBy);
    const [sortOrder, setSortOrder] = useState<SortOrder>(initial.sortOrder);
    const [page, setPage] = useState<number>(initial.page);
    const [pageSize, setPageSize] = useState<number>(initial.pageSize ?? DEFAULT_PAGE_SIZE);
    const [pageInput, setPageInput] = useState<string>(String(initial.page));
    const [formCollapsed, setFormCollapsed] = useState<boolean>(initial.formCollapsed);
    const [result, setResult] = useState<SearchResponse>(EMPTY_RESULT);
    const [runningSearch, setRunningSearch] = useState<boolean>(false);
    const [hasSearched, setHasSearched] = useState<boolean>(true);
    const [eventTagOptions, setEventTagOptions] = useState<MasterOption[]>([]);
    const [prefectureOptions, setPrefectureOptions] = useState<MasterOption[]>([]);
    const dbRef = useRef<SetlistSearchDb | null>(db);
    const dbStatusRef = useRef<DbState["status"]>(dbState.status);
    const searchQueueRef = useRef(new LatestSearchQueue());
    const searchTimerRef = useRef<number | null>(null);
    const searchResultCacheRef = useRef(new SearchResultCache());
    const latestSearchRequestKeyRef = useRef("");
    const [suggestVariant] = useState<SearchSuggestVariant>(() => resolveSuggestVariant());
    const hydratedBootstrapCacheRef = useRef(false);
    const skipInitialSearchRef = useRef(false);
    const hasStartedSearchRef = useRef(false);
    const previousTextSearchInputKeyRef = useRef<string | null>(null);
    const normalizedPerformerKeys = "";

    const clearSearchResultCache = useCallback(() => {
        searchResultCacheRef.current.clear();
    }, []);

    const cacheSearchResult = useCallback((requestKey: string, response: SearchResponse) => {
        searchResultCacheRef.current.set(requestKey, response);
    }, []);

    useEffect(() => {
        dbRef.current = db;
    }, [db]);

    useEffect(() => {
        clearSearchResultCache();
        searchQueueRef.current.clear();
    }, [clearSearchResultCache, db]);

    useEffect(() => {
        if (isDbSearchUsable(dbState.status)) {
            return;
        }
        clearSearchResultCache();
        searchQueueRef.current.clear();
    }, [clearSearchResultCache, dbState.status]);

    useEffect(() => {
        dbStatusRef.current = dbState.status;
    }, [dbState.status]);

    useEffect(() => {
        if (!isDbSearchUsable(dbState.status) || !db) {
            return;
        }
        let cancelled = false;
        const loadMasters = async () => {
            const [tags, prefectures] = await Promise.all([
                db.listEventTags(),
                db.listPrefectures(),
            ]);
            if (!cancelled) {
                setEventTagOptions(sortEventTagsByPriority(tags));
                setPrefectureOptions(prefectures);
            }
        };
        void loadMasters();
        return () => {
            cancelled = true;
        };
    }, [dbState.status, db]);

    const searchUiSnapshot = useMemo<PersistedState>(
        () => ({
            searchUnit,
            groupByEvent,
            groupByEventSong,
            officialLiveVideoOnly,
            commercialRecordingOnly,
            searchMode,
            query,
            normalizedPerformerKeys,
            normalizedPerformerSelections,
            conditionGroups,
            conditionTopLevelJoin,
            personName,
            songName,
            artistName,
            lyricistName,
            composerName,
            arrangerName,
            eventName,
            venueName,
            eventTag,
            stagePattern,
            prefectureIds,
            fieldSearchMethods,
            dateMode,
            dateFrom,
            dateTo,
            dateToUsesTodayDefault,
            liveSearchDateDefaultInitialized,
            sortBy,
            sortOrder,
            page,
            pageSize,
            formCollapsed,
            hasSearched,
        }),
        [
            searchUnit,
            groupByEvent,
            groupByEventSong,
            officialLiveVideoOnly,
            commercialRecordingOnly,
            searchMode,
            query,
            normalizedPerformerKeys,
            normalizedPerformerSelections,
            conditionGroups,
            conditionTopLevelJoin,
            personName,
            songName,
            artistName,
            lyricistName,
            composerName,
            arrangerName,
            eventName,
            venueName,
            eventTag,
            stagePattern,
            prefectureIds,
            fieldSearchMethods,
            dateMode,
            dateFrom,
            dateTo,
            dateToUsesTodayDefault,
            liveSearchDateDefaultInitialized,
            sortBy,
            sortOrder,
            page,
            pageSize,
            formCollapsed,
            hasSearched,
        ],
    );

    useEffect(() => {
        persistSearchPageState(searchUiSnapshot);
    }, [searchUiSnapshot]);

    useEffect(() => {
        replaceSearchPageUrl(searchUiSnapshot, syncUrlWithSearchState);
    }, [searchUiSnapshot, syncUrlWithSearchState]);

    const searchRequest = useMemo<SearchRequest>(
        () => buildSearchRequest(searchUiSnapshot),
        [searchUiSnapshot],
    );
    const searchRequestKey = useMemo(() => JSON.stringify(searchRequest), [searchRequest]);
    useLayoutEffect(() => {
        latestSearchRequestKeyRef.current = searchRequestKey;
    }, [searchRequestKey]);
    const loadEventStages = useCallback(
        async (eventId: number) => {
            if (!db?.queryEventStages) return [];
            return db.queryEventStages(searchRequest, eventId);
        },
        [db, searchRequest],
    );

    useEffect(() => {
        if (hydratedBootstrapCacheRef.current) {
            return;
        }
        const signature = readStoredParquetSignature();
        if (!signature) {
            return;
        }
        const cached = readSearchBootstrapCache();
        if (!cached) {
            return;
        }
        if (cached.signature !== signature || cached.requestKey !== searchRequestKey) {
            return;
        }
        hydratedBootstrapCacheRef.current = true;
        skipInitialSearchRef.current = true;
        cacheSearchResult(searchRequestKey, cached.response);
        setResult(cached.response);
        setPageInput(String(cached.response.page));
        setHasSearched(true);
    }, [cacheSearchResult, dbState.status, db, searchRequestKey]);

    const drainSearchQueue = useCallback(async () => {
        if (!isDbSearchUsable(dbStatusRef.current) || !dbRef.current) {
            return;
        }
        const queue = searchQueueRef.current;
        if (!queue.hasPending() || !queue.start()) return;

        setRunningSearch(true);
        try {
            let nextRequest = queue.take();
            while (nextRequest && dbRef.current && isDbSearchUsable(dbStatusRef.current)) {
                const requestKey = JSON.stringify(nextRequest);
                const cached = searchResultCacheRef.current.get(requestKey);
                if (cached) {
                    if (latestSearchRequestKeyRef.current === requestKey) {
                        setResult(cached);
                        setPageInput(String(cached.page));
                        recordSearchAnalytics(nextRequest, cached, searchMode);
                    }
                    nextRequest = queue.take();
                    continue;
                }

                const next = await dbRef.current.query(nextRequest);
                cacheSearchResult(requestKey, next);
                if (latestSearchRequestKeyRef.current === requestKey) {
                    setResult(next);
                    setPageInput(String(next.page));
                    recordSearchAnalytics(nextRequest, next, searchMode);
                    const signature = readStoredParquetSignature();
                    if (signature) {
                        writeSearchBootstrapCache({
                            signature,
                            requestKey,
                            response: next,
                            savedAt: Date.now(),
                        });
                    }
                }
                nextRequest = queue.take();
            }
        } finally {
            queue.finish();
            setRunningSearch(false);
            if (queue.hasPending()) {
                void drainSearchQueue();
            }
        }
    }, [cacheSearchResult, searchMode]);

    useEffect(() => {
        if (!isDbSearchUsable(dbState.status) || !db) {
            return;
        }
        const currentTextSearchInputKey = textSearchInputKey(searchRequest);
        const textInputChanged =
            previousTextSearchInputKeyRef.current !== null &&
            previousTextSearchInputKeyRef.current !== currentTextSearchInputKey;
        previousTextSearchInputKeyRef.current = currentTextSearchInputKey;
        if (skipInitialSearchRef.current) {
            skipInitialSearchRef.current = false;
            hasStartedSearchRef.current = true;
            return;
        }
        if (searchTimerRef.current !== null) {
            clearTimeout(searchTimerRef.current);
        }
        const delay = hasStartedSearchRef.current
            ? textInputChanged
                ? SEARCH_INPUT_DEBOUNCE_MS
                : 0
            : INITIAL_SEARCH_DEBOUNCE_MS;
        searchTimerRef.current = window.setTimeout(() => {
            hasStartedSearchRef.current = true;
            searchQueueRef.current.enqueue(searchRequest);
            void drainSearchQueue();
        }, delay);

        return () => {
            if (searchTimerRef.current !== null) {
                clearTimeout(searchTimerRef.current);
                searchTimerRef.current = null;
            }
        };
    }, [dbState.status, db, searchRequest, drainSearchQueue]);

    const sortOptions = useMemo(() => SORT_OPTIONS[searchUnit], [searchUnit]);

    const tableHeaders = useMemo(() => getTableHeaders(searchUnit), [searchUnit]);

    const goToPage = useCallback(
        (nextPage: number) => {
            const clamped = Math.max(1, Math.min(result.totalPages, nextPage));
            setPage(clamped);
            setPageInput(String(clamped));
        },
        [result.totalPages],
    );

    const handlePageSizeChange = useCallback(
        (nextPageSize: number) => {
            const normalized = normalizePageSize(nextPageSize);
            const currentOffset = (page - 1) * pageSize;
            const recalculatedPage = Math.floor(currentOffset / normalized) + 1;
            const nextTotalPages = Math.max(
                1,
                Math.ceil((result.total || 0) / normalized),
            );
            const clampedPage = Math.min(recalculatedPage, nextTotalPages);

            setPageSize(normalized);
            setPage(clampedPage);
            setPageInput(String(clampedPage));
        },
        [page, pageSize, result.total],
    );

    const handleSearchUnitChange = useCallback(
        (unit: SearchUnit) => {
            const nextSortOptions = SORT_OPTIONS[unit];
            const sortAllowed = nextSortOptions.some((option) => option.value === sortBy);

            setSearchUnit(unit);
            if (unit === LIVE_SEARCH_UNIT) {
                if (dateToUsesTodayDefault) {
                    setDateMode("date");
                    setDateTo(formatYmd(new Date()));
                } else if (!liveSearchDateDefaultInitialized && !dateFrom && !dateTo) {
                    setDateMode("date");
                    setDateTo(formatYmd(new Date()));
                    setDateToUsesTodayDefault(true);
                    setLiveSearchDateDefaultInitialized(true);
                }
            }
            setPage(DEFAULT_PAGE);
            setPageInput(String(DEFAULT_PAGE));

            if (!sortAllowed) {
                setSortBy("date");
                setSortOrder("desc");
            }

            navigateHome();
        },
        [
            dateFrom,
            dateTo,
            dateToUsesTodayDefault,
            liveSearchDateDefaultInitialized,
            navigateHome,
            sortBy,
        ],
    );

    const handleDateModeChange = useCallback((mode: SearchDateMode) => {
        setDateMode(mode);
        setDateToUsesTodayDefault(false);
    }, []);

    const handleDateRangeChange = useCallback((range: { dateFrom: string; dateTo: string }) => {
        setDateFrom(range.dateFrom);
        setDateTo(range.dateTo);
        setDateToUsesTodayDefault(false);
    }, []);

    const applyTodayDateToDefault = useCallback(() => {
        setDateMode("date");
        setDateFrom("");
        setDateTo(formatYmd(new Date()));
        setDateToUsesTodayDefault(true);
        setLiveSearchDateDefaultInitialized(true);
    }, []);

    const resetFilters = useCallback(() => {
        setQuery("");
        setNormalizedPerformerSelections([]);
        setGroupByEventSong(false);
        setOfficialLiveVideoOnly(false);
        setCommercialRecordingOnly(false);
        setPersonName("");
        setSongName("");
        setArtistName("");
        setLyricistName("");
        setComposerName("");
        setArrangerName("");
        setEventName("");
        setVenueName("");
        setEventTag("");
        setStagePattern("");
        setConditionGroups([]);
        setConditionTopLevelJoin("and");
        setPrefectureIds("");
        setFieldSearchMethods(DEFAULT_FIELD_SEARCH_METHODS);
        setDateMode(DEFAULT_STATE.dateMode);
        setDateFrom("");
        if (searchUnit === LIVE_SEARCH_UNIT) {
            setDateMode("date");
            setDateTo(formatYmd(new Date()));
            setDateToUsesTodayDefault(true);
            setLiveSearchDateDefaultInitialized(true);
        } else {
            setDateTo("");
            setDateToUsesTodayDefault(false);
        }
        setSortBy("date");
        setSortOrder("desc");
        setPage(DEFAULT_PAGE);
        setPageSize(DEFAULT_PAGE_SIZE);
        setPageInput(String(DEFAULT_PAGE));
        setHasSearched(true);
        setResult(EMPTY_RESULT);
    }, [searchUnit]);

    const clearSession = useCallback(() => {
        if (typeof window !== "undefined") {
            window.localStorage.removeItem(STORAGE_KEY);
        }
        setSearchMode("advanced");
        setSearchUnit("setlist");
        setGroupByEvent(true);
        setGroupByEventSong(false);
        setOfficialLiveVideoOnly(false);
        setCommercialRecordingOnly(false);
        setFormCollapsed(false);
        setHasSearched(true);
        setResult(EMPTY_RESULT);
        setQuery("");
        setNormalizedPerformerSelections([]);
        setPersonName("");
        setSongName("");
        setArtistName("");
        setLyricistName("");
        setComposerName("");
        setArrangerName("");
        setEventName("");
        setVenueName("");
        setEventTag("");
        setStagePattern("");
        setConditionGroups([]);
        setConditionTopLevelJoin("and");
        setPrefectureIds("");
        setFieldSearchMethods(DEFAULT_FIELD_SEARCH_METHODS);
        setDateFrom("");
        setDateTo("");
        setDateToUsesTodayDefault(false);
        setLiveSearchDateDefaultInitialized(false);
        setSortBy("date");
        setSortOrder("desc");
        setPage(DEFAULT_PAGE);
        setPageSize(DEFAULT_PAGE_SIZE);
        setPageInput(String(DEFAULT_PAGE));
        navigateHome();
    }, [navigateHome]);

    const resetAllSearchConditions = useCallback(() => {
        setSearchMode(DEFAULT_STATE.searchMode);
        setSearchUnit(DEFAULT_STATE.searchUnit);
        setGroupByEvent(DEFAULT_STATE.groupByEvent);
        setGroupByEventSong(DEFAULT_STATE.groupByEventSong);
        setOfficialLiveVideoOnly(DEFAULT_STATE.officialLiveVideoOnly);
        setCommercialRecordingOnly(DEFAULT_STATE.commercialRecordingOnly);
        setFormCollapsed(DEFAULT_STATE.formCollapsed);
        setHasSearched(true);
        setResult(EMPTY_RESULT);
        setQuery(DEFAULT_STATE.query);
        setNormalizedPerformerSelections([]);
        setPersonName(DEFAULT_STATE.personName);
        setSongName(DEFAULT_STATE.songName);
        setArtistName(DEFAULT_STATE.artistName);
        setLyricistName(DEFAULT_STATE.lyricistName);
        setComposerName(DEFAULT_STATE.composerName);
        setArrangerName(DEFAULT_STATE.arrangerName);
        setEventName(DEFAULT_STATE.eventName);
        setVenueName(DEFAULT_STATE.venueName);
        setEventTag(DEFAULT_STATE.eventTag);
        setStagePattern(DEFAULT_STATE.stagePattern);
        setConditionGroups([]);
        setConditionTopLevelJoin("and");
        setPrefectureIds(DEFAULT_STATE.prefectureIds);
        setFieldSearchMethods(DEFAULT_STATE.fieldSearchMethods);
        setDateMode(DEFAULT_STATE.dateMode);
        setDateFrom(DEFAULT_STATE.dateFrom);
        setDateTo(DEFAULT_STATE.dateTo);
        setDateToUsesTodayDefault(false);
        setLiveSearchDateDefaultInitialized(false);
        setSortBy(DEFAULT_STATE.sortBy);
        setSortOrder(DEFAULT_STATE.sortOrder);
        setPage(DEFAULT_STATE.page);
        setPageSize(DEFAULT_STATE.pageSize);
        setPageInput(String(DEFAULT_STATE.page));
        clearSearchResultCache();
        searchQueueRef.current.clear();
        navigateHome();
    }, [clearSearchResultCache, navigateHome]);

    useEffect(() => {
        if (typeof window === "undefined") return;
        const handleDbRefresh = () => {
            resetAllSearchConditions();
        };
        window.addEventListener(DB_REFRESH_EVENT, handleDbRefresh);
        return () => {
            window.removeEventListener(DB_REFRESH_EVENT, handleDbRefresh);
        };
    }, [resetAllSearchConditions]);

    const addConditionGroup = useCallback((field: AdvancedConditionField) => {
        setConditionGroups((previous) => appendConditionGroup(previous, field));
    }, []);

    const removeConditionGroup = useCallback((groupId: string) => {
        setConditionGroups((prev) => prev.filter((group) => group.id !== groupId));
    }, []);

    const updateConditionGroupField = useCallback(
        (groupId: string, field: AdvancedConditionField, rowId?: string) => {
            setConditionGroups((previous) =>
                replaceConditionGroupField(previous, groupId, field, rowId),
            );
        },
        [],
    );

    const addConditionValue = useCallback((groupId: string) => {
        setConditionGroups((previous) => appendConditionValue(previous, groupId));
    }, []);

    const updateConditionValue = useCallback(
        (groupId: string, index: number, nextValue: Partial<AdvancedConditionValue>) => {
            setConditionGroups((prev) =>
                prev.map((group) => {
                    if (group.id !== groupId) return group;
                    const values = group.values.map((value, i) => {
                        if (i !== index) return value;
                        const merged = { ...value, ...nextValue };
                        return {
                            ...merged,
                            method: normalizeConditionMethod(merged.field, merged.method),
                        };
                    });
                    return { ...group, values };
                }),
            );
        },
        [],
    );

    const removeConditionValue = useCallback((groupId: string, index: number) => {
        setConditionGroups((prev) =>
            prev
                .map((group) => {
                    if (group.id !== groupId) return group;
                    const values = group.values.filter((_, i) => i !== index);
                    return { ...group, values };
                })
                .filter((group) => group.values.length > 0),
        );
    }, []);

    const groupBlockWithPrevious = useCallback((groupIndex: number) => {
        setConditionGroups((previous) => groupConditionWithPrevious(previous, groupIndex));
    }, []);

    const ungroupCondition = useCallback((groupIndex: number, rowId: string) => {
        setConditionGroups((previous) => ungroupConditionRow(previous, groupIndex, rowId));
    }, []);

    const updateConditionTopLevelJoin = useCallback((join: "and" | "or") => {
        setConditionTopLevelJoin(join);
    }, []);

    const updateGroupConditionJoin = useCallback((groupId: string, join: "and" | "or") => {
        setConditionGroups((prev) =>
            prev.map((group) =>
                group.id === groupId ? { ...group, conditionJoin: join } : group,
            ),
        );
    }, []);

    const tags = useMemo(() => {
        const nextTags: SearchTag[] = [];
        if (query) {
            nextTags.push({ key: "query", label: `キーワード: ${query}`, clear: () => setQuery("") });
        }
        const normalizedGroups = normalizeConditionGroups(conditionGroups);
        if (normalizedGroups.length > 0) {
            normalizedGroups.forEach((group) => {
                const valuesText = group.values
                    .map((value) => `${value.value}(${value.method})`)
                    .join(" OR ");
                nextTags.push({
                    key: `cg-${group.id}`,
                    label: `${ADVANCED_CONDITION_FIELD_LABELS[group.field]}: ${valuesText}`,
                    clear: () => removeConditionGroup(group.id),
                });
            });
        } else if (personName) {
            nextTags.push({ key: "personName", label: `歌唱者: ${personName}`, clear: () => setPersonName("") });
        }
        if (searchUnit !== "setlist" && songName) {
            nextTags.push({ key: "songName", label: `楽曲: ${songName}`, clear: () => setSongName("") });
        }
        if (searchUnit !== "setlist" && artistName) {
            nextTags.push({ key: "artistName", label: `アーティスト: ${artistName}`, clear: () => setArtistName("") });
        }
        if (searchUnit !== "setlist" && lyricistName) {
            nextTags.push({
                key: "lyricistName",
                label: `作詞: ${lyricistName}`,
                clear: () => setLyricistName(""),
            });
        }
        if (searchUnit !== "setlist" && composerName) {
            nextTags.push({
                key: "composerName",
                label: `作曲: ${composerName}`,
                clear: () => setComposerName(""),
            });
        }
        if (searchUnit !== "setlist" && arrangerName) {
            nextTags.push({
                key: "arrangerName",
                label: `編曲: ${arrangerName}`,
                clear: () => setArrangerName(""),
            });
        }
        if (searchUnit !== "setlist" && eventName) {
            nextTags.push({ key: "eventName", label: `イベント: ${eventName}`, clear: () => setEventName("") });
        }
        if (searchUnit !== "setlist" && venueName) {
            nextTags.push({ key: "venueName", label: `会場: ${venueName}`, clear: () => setVenueName("") });
        }
        if (eventTag) {
            nextTags.push({ key: "eventTag", label: `タグ: ${eventTag}`, clear: () => setEventTag("") });
        }
        if (searchUnit !== "setlist" && stagePattern) {
            nextTags.push({ key: "stagePattern", label: `ステージパターン: ${stagePattern}`, clear: () => setStagePattern("") });
        }
        if (prefectureIds) {
            const names = prefectureIds
                .split(",")
                .map((id) => Number(id.trim()))
                .filter((id) => Number.isFinite(id) && id > 0)
                .map((id) => prefectureOptions.find((option) => option.id === id)?.name ?? `ID:${id}`);
            nextTags.push({
                key: "prefecture",
                label: `開催地: ${names.length > 0 ? names.join(", ") : prefectureIds}`,
                clear: () => setPrefectureIds(""),
            });
        }
        if (dateFrom || dateTo) {
            nextTags.push({
                key: "date",
                label: `期間: ${formatDateRangeLabel({ dateFrom, dateTo })}`,
                clear: () => {
                    setDateFrom("");
                    setDateTo("");
                },
            });
        }
        return nextTags;
    }, [
        artistName,
        dateFrom,
        dateTo,
        lyricistName,
        composerName,
        conditionGroups,
        arrangerName,
        eventName,
        eventTag,
        personName,
        prefectureIds,
        query,
        removeConditionGroup,
        searchUnit,
        stagePattern,
        songName,
        venueName,
        prefectureOptions,
    ]);

    const dbLoadProgressText =
        dbState.status === "loading" &&
        typeof dbState.progressLoadedFiles === "number" &&
        typeof dbState.progressTotalFiles === "number" &&
        dbState.progressTotalFiles > 0
            ? ` (${Math.max(0, dbState.progressLoadedFiles)}/${dbState.progressTotalFiles})`
            : "";
    const statusCoreText =
        dbState.status === "loading"
            ? `データを読み込み中…${dbLoadProgressText}`
            : dbState.status === "error"
              ? `初期化失敗: ${dbState.error}`
              : runningSearch
                ? "検索中…"
                : `${result.total}件 / ${result.page} / ${result.totalPages}ページ`;
    const statusText = statusCoreText;

    const suggest = useDbSuggestions({
        db,
        searchUnit,
        // The compact search tier makes the form and autocomplete usable before
        // the larger result tables finish warming in the background.
        enabled: isDbSearchUsable(dbState.status),
        blocked: runningSearch,
        variant: suggestVariant,
    });

    return {
        searchMode,
        searchUnit,
        groupByEvent,
        groupByEventSong,
        officialLiveVideoOnly,
        commercialRecordingOnly,
        query,
        normalizedPerformerSelections,
        conditionGroups,
        conditionTopLevelJoin,
        personName,
        songName,
        artistName,
        lyricistName,
        composerName,
        arrangerName,
        eventName,
        venueName,
        eventTag,
        stagePattern,
        prefectureIds,
        fieldSearchMethods,
        dateMode,
        dateFrom,
        dateTo,
        sortBy,
        sortOrder,
        page,
        pageSize,
        pageInput,
        formCollapsed,
        result,
        hasSearched,
        isLoading: dbState.status === "loading" || runningSearch,
        sortOptions,
        tableHeaders,
        tags,
        statusText,
        suggest,
        suggestVariant,
        eventTagOptions,
        prefectureOptions,
        setSearchMode,
        setGroupByEvent,
        setGroupByEventSong,
        setOfficialLiveVideoOnly,
        setCommercialRecordingOnly,
        setQuery,
        setNormalizedPerformerSelections,
        setConditionGroups,
        setConditionTopLevelJoin,
        updateConditionTopLevelJoin,
        updateGroupConditionJoin,
        addConditionGroup,
        removeConditionGroup,
        updateConditionGroupField,
        groupBlockWithPrevious,
        ungroupCondition,
        addConditionValue,
        updateConditionValue,
        removeConditionValue,
        setPersonName,
        setSongName,
        setArtistName,
        setLyricistName,
        setComposerName,
        setArrangerName,
        setEventName,
        setVenueName,
        setEventTag,
        setStagePattern,
        setPrefectureIds,
        setFieldSearchMethods,
        setDateMode,
        setDateFrom,
        setDateTo,
        handleDateModeChange,
        handleDateRangeChange,
        applyTodayDateToDefault,
        setSortBy,
        setSortOrder,
        setPage,
        setPageSize,
        setPageInput,
        setFormCollapsed,
        handleSearchUnitChange,
        goToPage,
        handlePageSizeChange,
        resetFilters,
        clearSession,
        setHasSearched,
        setResult,
        loadEventStages,
    };
}

export type UseSearchPageState = ReturnType<typeof useSearchPageState>;

export const MODE_LABELS: Record<SearchUnit, string> = {
    stage: "イベント検索",
    setlist: "歌唱履歴検索",
};

export function updateFieldSearchMethod(
    setFieldSearchMethods: (updater: (prev: FieldSearchMethods) => FieldSearchMethods) => void,
    field: keyof FieldSearchMethods,
    value: SearchMethod,
) {
    setFieldSearchMethods((prev) => ({
        ...prev,
        [field]: value,
    }));
}
