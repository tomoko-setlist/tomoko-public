import { useRef, useState } from 'react'

import { AutocompleteTextInput } from './AutocompleteTextInput'
import { ConditionExpressionPreview } from './ConditionExpressionPreview'
import { SingleSelectDropdown } from './MultiSelectDropdown'
import { PrefectureSingleSelectDropdown } from './PrefectureSelectDropdowns'
import { SearchDateRangeControl } from './SearchDateRangeControl'
import { SearchDetailActions } from './SearchDetailActions'
import { useScrollVisibility } from '../../hooks/useScrollVisibility'
import { recordSuggestionAnalytics } from '../../lib/searchAnalytics'
import { DEFAULT_FIELD_SEARCH_METHODS } from '../../lib/setlistSearchDb/types'
import {
  ChevronUpIcon,
  FilterIcon,
  GroupIcon,
  IndentDecreaseIcon,
  IndentIncreaseIcon,
  PlayIcon,
  PlusIcon,
  ResetIcon,
  SelectField,
  SetlistIcon,
  StadiumIcon,
  TrashIcon,
  VideoWorkIcon,
} from '../ui'

import type {
  AdvancedConditionField,
  AdvancedConditionGroup,
  FieldSearchMethods,
  MasterOption,
  SearchDateMode,
  SearchMethod,
  SearchSuggestField,
  SearchSuggestVariant,
  SearchSuggestion,
  SearchUnit,
} from '../../lib/setlistSearchDb/types'
import type { ReactNode } from 'react'

type SearchFormPanelProps = {
  dbReady: boolean
  hasSearched: boolean
  modeLabels: Record<SearchUnit, string>
  searchUnit: SearchUnit
  groupByEventSong: boolean
  officialLiveVideoOnly?: boolean
  commercialRecordingOnly?: boolean
  query: string
  personName: string
  songName: string
  artistName: string
  lyricistName: string
  composerName: string
  arrangerName: string
  eventName: string
  venueName: string
  eventTag: string
  stagePattern: string
  conditionGroups?: AdvancedConditionGroup[]
  conditionTopLevelJoin?: 'and' | 'or'
  prefectureIds: string
  eventTagOptions: MasterOption[]
  prefectureOptions: MasterOption[]
  fieldSearchMethods: FieldSearchMethods
  dateMode: SearchDateMode
  dateFrom: string
  dateTo: string
  formCollapsed: boolean
  statusText: string
  suggestVariant?: SearchSuggestVariant
  onSearchUnitChange: (unit: SearchUnit) => void
  onQueryChange: (value: string) => void
  onGroupByEventSongChange: (value: boolean) => void
  onOfficialLiveVideoOnlyChange?: (value: boolean) => void
  onCommercialRecordingOnlyChange?: (value: boolean) => void
  onPersonNameChange: (value: string) => void
  onSongNameChange: (value: string) => void
  onArtistNameChange: (value: string) => void
  onLyricistNameChange: (value: string) => void
  onComposerNameChange: (value: string) => void
  onArrangerNameChange: (value: string) => void
  onEventNameChange: (value: string) => void
  onVenueNameChange: (value: string) => void
  onEventTagChange: (value: string) => void
  onStagePatternChange: (value: string) => void
  onConditionGroupAdd?: (field: AdvancedConditionField) => void
  onConditionTopLevelJoinChange?: (join: 'and' | 'or') => void
  onConditionGroupJoinChange?: (groupId: string, join: 'and' | 'or') => void
  onConditionGroupRemove?: (groupId: string) => void
  onConditionGroupFieldChange?: (groupId: string, field: AdvancedConditionField, rowId?: string) => void
  onConditionValueChange?: (
    groupId: string,
    index: number,
    value: { value?: string; method?: SearchMethod },
  ) => void
  onConditionValueRemove?: (groupId: string, index: number) => void
  onConditionGroupWithPrevious?: (groupIndex: number) => void
  onConditionUngroup?: (groupIndex: number, rowId: string) => void
  onPrefectureIdsChange: (value: string) => void
  onFieldSearchMethodChange: (field: keyof FieldSearchMethods, value: SearchMethod) => void
  onDateModeChange: (mode: SearchDateMode) => void
  onDateRangeChange: (range: { dateFrom: string; dateTo: string }) => void
  onUseTodayDateToDefault?: () => void
  onToggleForm: () => void
  onResetFilters: () => void
  onFetchSuggestions: (
    field: SearchSuggestField,
    term: string,
  ) => Promise<SearchSuggestion[]>
}

function FilterHelpItem({
  icon,
  label,
  children,
  className = '',
}: {
  icon: ReactNode
  label: string
  children: ReactNode
  className?: string
}) {
  return (
    <li className={`flex min-w-0 gap-2 border-t border-dashed border-ui-default pt-2 first:border-t-0 first:pt-0 md:min-h-[4.5rem] md:border-t-0 md:pt-0 md:[&:nth-child(n+3)]:border-t md:[&:nth-child(n+3)]:pt-2 xl:[&:nth-child(n+3)]:border-t-0 xl:[&:nth-child(n+3)]:pt-0 xl:[&:nth-child(n+4)]:border-t xl:[&:nth-child(n+4)]:pt-2 ${className}`}>
      <span className="flex h-8 w-8 shrink-0 items-center justify-center border-2 border-ui-strong bg-ui-surface text-ui-secondary shadow-[1px_1px_0px_0px_rgba(31,41,55,0.45)] [&>svg]:h-4 [&>svg]:w-4">
        {icon}
      </span>
      <div className="min-w-0">
        <p className="text-xs font-bold text-ui-secondary">{label}</p>
        <p className="mt-0.5 text-[11px] leading-4 text-ui-secondary">{children}</p>
      </div>
    </li>
  )
}

export function SearchFormPanel({
  dbReady,
  hasSearched,
  modeLabels,
  searchUnit,
  groupByEventSong,
  officialLiveVideoOnly = false,
  commercialRecordingOnly = false,
  query,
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
  conditionGroups = [],
  conditionTopLevelJoin = 'and',
  prefectureIds,
  eventTagOptions,
  prefectureOptions,
  fieldSearchMethods,
  dateMode,
  dateFrom,
  dateTo,
  formCollapsed,
  statusText,
  suggestVariant = 'A',
  onSearchUnitChange,
  onQueryChange,
  onGroupByEventSongChange,
  onOfficialLiveVideoOnlyChange,
  onCommercialRecordingOnlyChange,
  onConditionGroupAdd,
  onConditionTopLevelJoinChange,
  onConditionGroupJoinChange,
  onConditionGroupRemove,
  onConditionValueChange,
  onConditionValueRemove,
  onConditionGroupWithPrevious,
  onConditionUngroup,
  onDateModeChange,
  onDateRangeChange,
  onUseTodayDateToDefault,
  onToggleForm,
  onResetFilters,
  onFetchSuggestions,
}: SearchFormPanelProps) {
  const panelRef = useRef<HTMLElement | null>(null)
  const [filterHelpOpen, setFilterHelpOpen] = useState(false)
  const showEditFloating = useScrollVisibility(
    panelRef,
    !formCollapsed,
    !formCollapsed,
    180,
  )
  const showCloseFloating = !formCollapsed && !showEditFloating

  const searchUnitIcons: Record<SearchUnit, ReactNode> = {
    stage: <StadiumIcon className="h-4 w-4" />,
    setlist: <SetlistIcon className="h-4 w-4" />,
  }
  const searchUnitTabLabels: Record<SearchUnit, string> = {
    stage: 'イベント',
    setlist: '歌唱履歴',
  }
  const queryPlaceholder =
    !dbReady
      ? statusText
      : searchUnit === 'stage'
          ? 'イベント名・会場名・タグ・楽曲名・歌唱者'
          : '楽曲名・歌唱者・アーティスト・イベント名'
  const querySuggestEnabled = dbReady
  const detailSuggestEnabled = dbReady
  const groupingHelpText =
    '同じイベント（ツアー）タイトルでセトリが同じ公演が複数あった場合、検索結果を１件に集約して表示します。'
  const conditionFieldOptions: Array<{ value: AdvancedConditionField; label: string }> = [
    { value: 'eventTag', label: 'イベントタグ' },
    { value: 'songName', label: '楽曲名' },
    { value: 'personName', label: '歌唱者' },
    { value: 'artistName', label: 'アーティスト' },
    { value: 'eventName', label: 'イベント名' },
    { value: 'lyricistName', label: '作詞' },
    { value: 'composerName', label: '作曲' },
    { value: 'arrangerName', label: '編曲' },
    { value: 'venueName', label: '会場名' },
    { value: 'prefectureId', label: '開催地' },
    { value: 'stagePattern', label: 'ステージパターン' },
  ]
  const methodOptions: Array<{ value: SearchMethod; label: string }> = [
    { value: 'contains', label: '含む' },
    { value: 'startsWith', label: 'で始まる' },
    { value: 'endsWith', label: 'で終わる' },
    { value: 'exact', label: 'である' },
    { value: 'notContains', label: '含まない' },
    { value: 'notExact', label: 'でない' },
  ]
  const dropdownMethodOptions: Array<{ value: SearchMethod; label: string }> = [
    { value: 'exact', label: 'である' },
    { value: 'notExact', label: 'でない' },
  ]
  const conditionPreviewMethodLabels: Record<SearchMethod, string> = {
    contains: 'を含む',
    startsWith: 'で始まる',
    endsWith: 'で終わる',
    exact: 'である',
    notContains: 'を含まない',
    notExact: 'でない',
  }
  const dropdownConditionPreviewMethodLabels: Partial<Record<SearchMethod, string>> = {
    contains: 'である',
    exact: 'である',
    notContains: 'でない',
    notExact: 'でない',
  }
  const conditionSuggestFields: Partial<Record<AdvancedConditionField, SearchSuggestField>> = {
    songName: 'songName',
    personName: 'personName',
    artistName: 'artistName',
    lyricistName: 'lyricistName',
    composerName: 'composerName',
    arrangerName: 'arrangerName',
    eventName: 'eventName',
    venueName: 'venueName',
    stagePattern: 'stagePattern',
  }
  const recordSuggestionApply = (
    selected: SearchSuggestion,
    field?: SearchSuggestField,
  ) => {
    if (!field) return
    recordSuggestionAnalytics({
      field,
      value: selected.value,
      searchUnit,
      searchMode: 'advanced',
    })
  }
  const fieldLabelMap = new Map(conditionFieldOptions.map((option) => [option.value, option.label]))
  const canClearConditions =
    query.trim().length > 0 ||
    conditionGroups.some((group) => group.values.some((value) => value.value.trim().length > 0)) ||
    groupByEventSong ||
    officialLiveVideoOnly ||
    commercialRecordingOnly ||
    personName.trim().length > 0 ||
    songName.trim().length > 0 ||
    artistName.trim().length > 0 ||
    lyricistName.trim().length > 0 ||
    composerName.trim().length > 0 ||
    arrangerName.trim().length > 0 ||
    eventName.trim().length > 0 ||
    venueName.trim().length > 0 ||
    eventTag.trim().length > 0 ||
    stagePattern.trim().length > 0 ||
    prefectureIds.trim().length > 0 ||
    dateFrom.trim().length > 0 ||
    dateTo.trim().length > 0 ||
    fieldSearchMethods.personName !== DEFAULT_FIELD_SEARCH_METHODS.personName ||
    fieldSearchMethods.songName !== DEFAULT_FIELD_SEARCH_METHODS.songName ||
    fieldSearchMethods.artistName !== DEFAULT_FIELD_SEARCH_METHODS.artistName ||
    fieldSearchMethods.lyricistName !== DEFAULT_FIELD_SEARCH_METHODS.lyricistName ||
    fieldSearchMethods.composerName !== DEFAULT_FIELD_SEARCH_METHODS.composerName ||
    fieldSearchMethods.arrangerName !== DEFAULT_FIELD_SEARCH_METHODS.arrangerName ||
    fieldSearchMethods.eventName !== DEFAULT_FIELD_SEARCH_METHODS.eventName ||
    fieldSearchMethods.venueName !== DEFAULT_FIELD_SEARCH_METHODS.venueName ||
    fieldSearchMethods.stagePattern !== DEFAULT_FIELD_SEARCH_METHODS.stagePattern

  return (
    <section
      ref={panelRef}
      className="ui-panel p-3 md:p-4"
      onClickCapture={(event) => {
        const target = event.target
        if (!(target instanceof Element)) return
        const button = target.closest('button')
        if (button && button.dataset.helpToggle !== 'true') setFilterHelpOpen(false)
      }}
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <div
          role="radiogroup"
          aria-label="検索タイプ"
          className="inline-flex overflow-hidden rounded-none border-2 border-ui-strong bg-ui-surface shadow-[2px_2px_0px_0px_rgba(31,41,55,0.65)]"
        >
          {(['setlist', 'stage'] as SearchUnit[]).map((unit) => (
            <button
              key={unit}
              type="button"
              role="radio"
              aria-checked={searchUnit === unit}
              aria-label={modeLabels[unit]}
              title={modeLabels[unit]}
              className={`inline-flex h-9 items-center justify-center gap-1.5 border-r border-ui-strong px-2.5 text-xs font-semibold transition-colors last:border-r-0 md:px-3 ${
                searchUnit === unit
                  ? 'bg-red-600 text-white'
                  : 'bg-ui-surface text-ui-secondary hover:bg-ui-muted hover:text-ui-primary'
              }`}
              onClick={() => onSearchUnitChange(unit)}
              disabled={!dbReady}
            >
              {searchUnitIcons[unit]}
              <span>{searchUnitTabLabels[unit]}</span>
            </button>
          ))}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            aria-expanded={filterHelpOpen}
            aria-controls="search-filter-help"
            aria-label="検索の使い方"
            title="検索の使い方"
            className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-none border-2 text-base font-black shadow-[2px_2px_0px_0px_rgba(31,41,55,0.65)] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 ${
              filterHelpOpen
                ? 'border-yellow-700 bg-yellow-400 text-white hover:bg-yellow-300 focus-visible:outline-yellow-700'
                : 'border-ui-strong bg-ui-surface text-ui-secondary hover:bg-ui-subtle hover:text-ui-primary focus-visible:outline-gray-800'
            }`}
            data-help-toggle="true"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => setFilterHelpOpen((current) => !current)}
          >
            ?
          </button>
          <SearchDetailActions
            expanded={!formCollapsed}
            onToggle={onToggleForm}
            onClear={onResetFilters}
            clearDisabled={!canClearConditions}
            showClear={false}
          />
          <SearchDetailActions
            expanded={!formCollapsed}
            onToggle={onToggleForm}
            onClear={onResetFilters}
            clearDisabled={!canClearConditions}
            showToggle={false}
          />
        </div>
      </div>

      {filterHelpOpen ? (
        <section
          id="search-filter-help"
          aria-label="検索操作の説明"
          className="mb-3 border-b-2 border-ui-strong bg-ui-muted pb-1 pt-3"
        >
          <ul className="grid gap-x-5 gap-y-2 px-1 md:grid-cols-2 xl:grid-cols-3">
            <FilterHelpItem icon={<SetlistIcon className="h-4 w-4" />} label="歌唱履歴検索">
              セットリストを楽曲単位で検索・表示します。
            </FilterHelpItem>
            <FilterHelpItem icon={<StadiumIcon className="h-4 w-4" />} label="イベント検索">
              セットリストが含まれたイベントを表示します。セットリストが登録されていないイベントも表示対象となります。
            </FilterHelpItem>
            <FilterHelpItem icon={<FilterIcon className="h-4 w-4" />} label="詳細条件">
              イベントタグ、楽曲名、歌唱者名、作詞作曲者など、より詳細な検索条件を指定できます。
            </FilterHelpItem>
            <FilterHelpItem icon={<ResetIcon className="h-4 w-4" />} label="リセット">
              入力したキーワードと絞り込み条件をすべて初期状態に戻します。
            </FilterHelpItem>
            <FilterHelpItem icon={<PlayIcon className="h-4 w-4" />} label="ライブ動画">
              公式ライブ動画がある公演だけに絞り込みます。
            </FilterHelpItem>
            <FilterHelpItem icon={<VideoWorkIcon className="h-4 w-4" />} label="映像作品">
              映像作品に収録されている公演だけに絞り込みます。
            </FilterHelpItem>
            {searchUnit === 'setlist' ? (
              <FilterHelpItem
                icon={<GroupIcon className="h-4 w-4" />}
                label="イベントごとにまとめる"
                className="md:!min-h-0"
              >
                {groupingHelpText}
              </FilterHelpItem>
            ) : null}
          </ul>
        </section>
      ) : null}

      <label>
        <span className="sr-only">キーワード検索</span>
        <AutocompleteTextInput
          inputClassName="h-10 w-full rounded-none border-2 border-ui-strong px-3 py-0 pr-8 text-[11px] md:text-sm focus:outline-none"
          reservedButtonPadding="3.1rem"
          iconDensity="default"
          value={query}
          onChange={onQueryChange}
          disabled={!dbReady}
          placeholder={queryPlaceholder}
          ariaLabel="キーワード検索"
          onFetchSuggestions={(term) => onFetchSuggestions('query', term)}
          suggestField="query"
          suggestVariant={suggestVariant}
          suggestEnabled={querySuggestEnabled}
          onSuggestionApply={recordSuggestionApply}
        />
      </label>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-0.5 text-[11px] md:text-xs">
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            aria-pressed={officialLiveVideoOnly}
            aria-label="ライブ動画"
            title="公式ライブ動画がある公演だけを表示"
            className={`inline-flex h-7 w-7 items-center justify-center rounded-none border-2 transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50 md:w-auto md:gap-1 md:px-1.5 md:text-[11px] ${
              officialLiveVideoOnly
                ? 'border-red-700 bg-red-600 text-white shadow-[2px_2px_0px_0px_rgba(127,29,29,0.5)] hover:bg-red-700 hover:shadow-[1px_1px_0px_0px_rgba(127,29,29,0.5)] focus-visible:outline-red-700'
                : 'border-ui-strong bg-ui-surface text-red-700 shadow-[2px_2px_0px_0px_rgba(31,41,55,0.45)] hover:bg-red-50 hover:shadow-[1px_1px_0px_0px_rgba(31,41,55,0.45)] focus-visible:outline-gray-800'
            }`}
            onClick={() => onOfficialLiveVideoOnlyChange?.(!officialLiveVideoOnly)}
            disabled={!dbReady}
          >
            <PlayIcon className="h-4 w-4" />
            <span className="hidden md:inline">ライブ動画</span>
          </button>
          <button
            type="button"
            aria-pressed={commercialRecordingOnly}
            aria-label="映像作品"
            title="映像作品に収録された公演だけを表示"
            className={`inline-flex h-7 w-7 items-center justify-center rounded-none border-2 transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50 md:w-auto md:gap-1 md:px-1.5 md:text-[11px] ${
              commercialRecordingOnly
                ? 'border-violet-800 bg-violet-600 text-white shadow-[2px_2px_0px_0px_rgba(91,33,182,0.5)] hover:bg-violet-700 hover:shadow-[1px_1px_0px_0px_rgba(91,33,182,0.5)] focus-visible:outline-violet-800'
                : 'border-ui-strong bg-ui-surface text-violet-800 shadow-[2px_2px_0px_0px_rgba(31,41,55,0.45)] hover:bg-violet-50 hover:shadow-[1px_1px_0px_0px_rgba(31,41,55,0.45)] focus-visible:outline-gray-800'
            }`}
            onClick={() => onCommercialRecordingOnlyChange?.(!commercialRecordingOnly)}
            disabled={!dbReady}
          >
            <VideoWorkIcon className="h-4 w-4" />
            <span className="hidden md:inline">映像作品</span>
          </button>
          {searchUnit === 'setlist' ? (
            <button
              type="button"
              aria-pressed={groupByEventSong}
              aria-label="イベントごとにまとめる"
              title="イベントごとにまとめる"
              className={`order-first inline-flex h-7 w-7 items-center justify-center rounded-none border-2 transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50 md:w-auto md:gap-1 md:px-1.5 md:text-[11px] ${
                groupByEventSong
                  ? 'border-ui-strong bg-gray-800 text-white shadow-[2px_2px_0px_0px_rgba(31,41,55,0.7)] hover:bg-gray-900 hover:shadow-[1px_1px_0px_0px_rgba(31,41,55,0.7)] focus-visible:outline-gray-800'
                  : 'border-ui-strong bg-ui-surface text-ui-secondary shadow-[2px_2px_0px_0px_rgba(31,41,55,0.45)] hover:bg-ui-muted hover:shadow-[1px_1px_0px_0px_rgba(31,41,55,0.45)] focus-visible:outline-gray-800'
              }`}
              onClick={() => onGroupByEventSongChange(!groupByEventSong)}
              disabled={!dbReady}
            >
              <GroupIcon className="h-4 w-4" />
              <span className="hidden md:inline">イベントごとにまとめる</span>
            </button>
          ) : null}
      </div>
      </div>

      <div
        aria-hidden={formCollapsed}
        className={`transition-all duration-300 ease-out ${
          formCollapsed
            ? 'max-h-0 opacity-0 pointer-events-none overflow-hidden'
            : 'max-h-[1400px] opacity-100 overflow-visible'
        }`}
      >
        <div>
          <div className="mt-3 space-y-3">
              <div>
                <SearchDateRangeControl
                  mode={dateMode}
                  dateFrom={dateFrom}
                  dateTo={dateTo}
                  disabled={!dbReady}
                  onModeChange={onDateModeChange}
                  onDateRangeChange={onDateRangeChange}
                  onUseTodayDateToDefault={onUseTodayDateToDefault}
                />
              </div>
              <div className="border-y-2 border-ui-strong bg-ui-muted px-1 py-1">
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="text-[11px] font-semibold text-ui-secondary">検索条件を追加</span>
                  <div className="relative min-w-0 w-full">
                    <div className="grid min-w-0 grid-cols-3 gap-1 py-0.5 min-[420px]:grid-cols-4 md:flex md:flex-wrap">
                      {conditionFieldOptions.map((option) => (
                        <button
                          key={option.value}
                          type="button"
                          className="inline-flex h-6 min-w-0 w-full items-center justify-center gap-0.5 rounded-none border-2 border-ui-strong bg-ui-surface px-1 text-[10px] font-bold text-ui-secondary shadow-[1px_1px_0px_0px_rgba(31,41,55,0.55)] hover:bg-ui-subtle md:h-8 md:w-auto md:gap-1.5 md:px-3 md:text-xs"
                          onClick={() => onConditionGroupAdd?.(option.value)}
                          title={`${option.label}条件を追加`}
                        >
                          <PlusIcon className="h-2.5 w-2.5 md:h-3.5 md:w-3.5" />
                          {option.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
              <div className="space-y-2">
                {conditionGroups.length > 1 ? (
                  <div className="flex items-center">
                    <JoinModeToggle
                      value={conditionTopLevelJoin}
                      onChange={(next) => onConditionTopLevelJoinChange?.(next)}
                      title="条件間結合"
                    />
                  </div>
                ) : null}
                {conditionGroups.map((group, groupIndex) => {
                  const isGroupedBlock = group.values.length > 1
                  return (
                    <div key={group.id} className="space-y-1">
                      <div
                        className={
                          isGroupedBlock
                            ? "relative my-2 ml-1 rounded-none bg-ui-muted/70 py-1.5 pl-3 pr-2"
                            : "p-0"
                        }
                      >
                        {isGroupedBlock ? (
                          <span
                            aria-hidden="true"
                            className="absolute bottom-1 left-0 top-1 w-2 border-y-2 border-l-2 border-ui-strong"
                          />
                        ) : null}
                        <div className="space-y-1.5">
                          {isGroupedBlock ? (
                            <div className="flex items-center pl-1">
                              <JoinModeToggle
                                value={group.conditionJoin === 'and' ? 'and' : 'or'}
                                onChange={(next) => onConditionGroupJoinChange?.(group.id, next)}
                                title="グループ内結合"
                              />
                            </div>
                          ) : null}
                          {group.values.map((row, index) => {
                            const fieldLabel = conditionFieldOptions.find((option) => option.value === row.field)?.label ?? row.field
                            return (
                              <div key={row.id} className="space-y-0.5 md:space-y-1">
                                <div className="grid h-5 min-w-0 grid-cols-[22px_minmax(0,1fr)_52px] items-center gap-0 md:grid-cols-[24px_minmax(0,1fr)_60px]">
                                  <span aria-hidden="true" />
                                  <span className="min-w-0 truncate text-[11px] font-bold leading-none text-ui-secondary md:text-xs" title={fieldLabel}>
                                    {fieldLabel}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (group.values.length > 1) {
                                        onConditionValueRemove?.(group.id, index)
                                      } else {
                                        onConditionGroupRemove?.(group.id)
                                      }
                                    }}
                                    className="inline-flex h-5 w-full items-center justify-center gap-0.5 rounded-none border-0 bg-transparent px-1 text-[10px] font-semibold text-ui-secondary transition-colors hover:bg-ui-subtle hover:text-ui-primary"
                                    title="条件を削除"
                                    aria-label="条件を削除"
                                  >
                                    <TrashIcon className="h-3.5 w-3.5" />
                                    <span>削除</span>
                                  </button>
                                </div>
                                <div className="grid grid-cols-[22px_minmax(0,1fr)_72px] items-center gap-0 md:grid-cols-[24px_minmax(0,1fr)_96px]">
                                  <div className="flex h-10 items-center justify-center">
                                    {!isGroupedBlock && index === 0 && groupIndex > 0 ? (
                                      <button
                                        type="button"
                                        className="inline-flex h-10 w-5 shrink-0 items-center justify-center rounded-none text-ui-secondary hover:bg-ui-subtle hover:text-red-700 md:w-6"
                                        title="上の条件とグループ化"
                                        aria-label="上の条件とグループ化"
                                        onClick={() => onConditionGroupWithPrevious?.(groupIndex)}
                                      >
                                        <IndentIncreaseIcon className="h-3.5 w-3.5" />
                                      </button>
                                    ) : null}
                                    {isGroupedBlock ? (
                                      <button
                                        type="button"
                                        className="inline-flex h-10 w-5 shrink-0 items-center justify-center rounded-none text-ui-secondary hover:bg-ui-subtle hover:text-red-700 md:w-6"
                                        title="この条件をグループ解除"
                                        aria-label="この条件をグループ解除"
                                        onClick={() => onConditionUngroup?.(groupIndex, row.id)}
                                      >
                                        <IndentDecreaseIcon className="h-3.5 w-3.5" />
                                      </button>
                                    ) : null}
                                  </div>
                                  {row.field === 'eventTag' ? (
                                    <SingleSelectDropdown
                                      options={eventTagOptions.map((option) => ({
                                        value: option.name,
                                        label: option.name,
                                      }))}
                                      value={row.value}
                                      onChange={(value) => onConditionValueChange?.(group.id, index, { value })}
                                      placeholder="タグを選択"
                                      optionColumns={2}
                                      compact
                                    />
                                  ) : row.field === 'prefectureId' ? (
                                    <PrefectureSingleSelectDropdown
                                      prefectureOptions={prefectureOptions}
                                      value={row.value}
                                      onChange={(value) => onConditionValueChange?.(group.id, index, { value })}
                                      placeholder="開催地を選択"
                                      compact
                                    />
                                  ) : (
                                    <AutocompleteTextInput
                                      value={row.value}
                                      onChange={(value) => onConditionValueChange?.(group.id, index, { value })}
                                      className="min-w-0"
                                      inputClassName="h-10 w-full rounded-none border-2 border-ui-strong px-1.5 py-0 pr-14 text-[11px] shadow-[1px_1px_0px_0px_rgba(31,41,55,0.35)] focus:outline-none md:px-2 md:text-xs"
                                      reservedButtonPadding="1.35rem"
                                      iconDensity="compact"
                                      placeholder="キーワード"
                                      disabled={!dbReady}
                                      suggestionsPanelExtraWidthPx={98}
                                      onFetchSuggestions={
                                        conditionSuggestFields[row.field]
                                          ? (term) => onFetchSuggestions(conditionSuggestFields[row.field] as SearchSuggestField, term)
                                          : undefined
                                      }
                                      suggestField={conditionSuggestFields[row.field]}
                                      suggestVariant={suggestVariant}
                                      suggestEnabled={detailSuggestEnabled && Boolean(conditionSuggestFields[row.field])}
                                      onSuggestionApply={recordSuggestionApply}
                                    />
                                  )}
                                  <SelectField
                                    value={row.method}
                                    onChange={(event) =>
                                      onConditionValueChange?.(group.id, index, { method: event.target.value as SearchMethod })
                                    }
                                    className="h-10 border-2 border-ui-strong border-l-0 px-1 py-0 text-[11px] md:text-xs"
                                  >
                                    {((row.field === 'eventTag' || row.field === 'prefectureId')
                                      ? dropdownMethodOptions
                                      : methodOptions
                                    ).map((option) => (
                                      <option key={option.value} value={option.value}>{option.label}</option>
                                    ))}
                                  </SelectField>
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
          </div>
        </div>
      </div>

      <ConditionExpressionPreview
        groups={conditionGroups.map((group) => ({
          conditionJoin: group.conditionJoin === 'or' ? 'or' : 'and',
          conditions: group.values.map((value) => ({
            field: value.field,
            value: value.value,
            method: value.method,
          })),
        }))}
        topLevelJoin={conditionTopLevelJoin}
        dateFrom={dateFrom}
        dateTo={dateTo}
        groupByEventSong={groupByEventSong}
        officialLiveVideoOnly={officialLiveVideoOnly}
        commercialRecordingOnly={commercialRecordingOnly}
        getFieldLabel={(field) => fieldLabelMap.get(field as AdvancedConditionField) ?? field}
        getMethodLabel={(item) =>
          ((item.field === 'eventTag' || item.field === 'prefectureId')
            ? dropdownConditionPreviewMethodLabels[item.method as SearchMethod]
            : undefined) ??
          conditionPreviewMethodLabels[item.method as SearchMethod] ??
          item.method
        }
        isNegativeMethod={(method) => method === 'notContains' || method === 'notExact'}
        getDisplayValue={(item) =>
          item.field === 'prefectureId'
            ? (prefectureOptions.find((option) => String(option.id) === item.value.trim())?.name ?? item.value.trim())
            : item.value.trim()
        }
      />

      {showCloseFloating ? (
        <button
          type="button"
          onClick={onToggleForm}
          className="fixed bottom-5 left-1/2 z-40 inline-flex -translate-x-1/2 items-center gap-2 rounded-none border-2 border-ui-strong bg-ui-subtle px-4 py-2 text-sm font-semibold text-ui-secondary shadow-[3px_3px_0px_0px_rgba(31,41,55,0.8)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-ui-muted hover:shadow-[4px_4px_0px_0px_rgba(31,41,55,0.9)] active:translate-x-[-50%] active:translate-y-0.5 active:shadow-[1px_1px_0px_0px_rgba(31,41,55,0.8)] md:left-[calc(50%+8rem)]"
          aria-label="結果を表示"
          title="結果を表示"
        >
          <ChevronUpIcon className="h-4 w-4 shrink-0" />
          <span>結果を表示</span>
        </button>
      ) : null}
      {!hasSearched && dbReady ? <div className="mt-3 text-sm text-ui-secondary">{statusText}</div> : null}
    </section>
  )
}

function JoinModeToggle({
  value,
  onChange,
  title,
}: {
  value: 'and' | 'or'
  onChange: (value: 'and' | 'or') => void
  title: string
}) {
  const next = value === 'and' ? 'or' : 'and'
  const label = value.toUpperCase()
  return (
    <button
      type="button"
      onClick={() => onChange(next)}
      className={`inline-flex h-5 min-w-10 items-center justify-center rounded-none border border-ui-strong px-2 font-mono text-[10px] font-bold leading-none tracking-wide text-white shadow-[1px_1px_0px_0px_rgba(31,41,55,0.65)] hover:bg-red-700 ${
        value === 'and' ? 'bg-gray-900' : 'bg-red-600'
      }`}
      title={`${title}: ${label}`}
      aria-label={`${title}: ${label}`}
    >
      {label}
    </button>
  )
}
