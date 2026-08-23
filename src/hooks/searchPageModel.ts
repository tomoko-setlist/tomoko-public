import {
    type AdvancedConditionField,
    type AdvancedConditionGroup,
    type FieldSearchMethods,
    type SearchMethod,
    type SearchRequest,
} from "../lib/setlistSearchDb/types";

import type { PersistedState } from "../lib/searchUiState";

export type NormalizedPerformerSelection = {
    key: string;
    label: string;
};

export const parseNormalizedPerformerSelections = (
    raw: string,
    persisted?: Array<{ key: string; label: string }>,
): NormalizedPerformerSelection[] =>
    raw
        .split(",")
        .map((item) => item.trim())
        .filter((item) => item.length > 0)
        .map((key) => {
            const matched = persisted?.find((item) => item.key === key);
            return { key, label: matched?.label ?? key };
        });

const nextConditionGroupId = (): string =>
    `cg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
const nextConditionRowId = (): string =>
    `cr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

export const isDropdownConditionField = (field: AdvancedConditionField): boolean =>
    field === "eventTag" || field === "prefectureId";

export const normalizeConditionMethod = (
    field: AdvancedConditionField,
    method: SearchMethod,
): SearchMethod => {
    if (!isDropdownConditionField(field)) return method;
    return method === "notContains" || method === "notExact" ? "notExact" : "exact";
};

export const conditionGroupsFromLegacy = (params: {
    personName: string;
    songName: string;
    artistName: string;
    lyricistName: string;
    composerName: string;
    arrangerName: string;
    eventName: string;
    venueName: string;
    stagePattern: string;
    eventTag: string;
    prefectureIds: string;
    fieldSearchMethods: FieldSearchMethods;
}): AdvancedConditionGroup[] => {
    const rows: Array<{ field: AdvancedConditionField; value: string }> = [
        { field: "songName", value: params.songName },
        { field: "personName", value: params.personName },
        { field: "artistName", value: params.artistName },
        { field: "lyricistName", value: params.lyricistName },
        { field: "composerName", value: params.composerName },
        { field: "arrangerName", value: params.arrangerName },
        { field: "eventName", value: params.eventName },
        { field: "venueName", value: params.venueName },
        { field: "stagePattern", value: params.stagePattern },
        { field: "eventTag", value: params.eventTag },
        { field: "prefectureId", value: params.prefectureIds },
    ];
    return rows.reduce<AdvancedConditionGroup[]>((groups, { field, value }) => {
        if (value.trim().length === 0) return groups;
        const method = isDropdownConditionField(field)
            ? "exact"
            : params.fieldSearchMethods[field as keyof FieldSearchMethods] ?? "contains";
        groups.push({
            id: nextConditionGroupId(),
            field,
            joinWithPrev: "and",
            values: [{ id: nextConditionRowId(), field, value: value.trim(), method }],
        });
        return groups;
    }, []);
};

export const normalizeConditionGroups = (
    groups: AdvancedConditionGroup[],
): AdvancedConditionGroup[] =>
    groups
        .map((group): AdvancedConditionGroup => ({
            ...group,
            conditionJoin: group.conditionJoin === "or" ? "or" : "and",
            joinWithPrev: group.joinWithPrev === "or" ? "or" : "and",
            values: group.values
                .map((value) => ({
                    id: value.id ?? nextConditionRowId(),
                    field: value.field ?? group.field,
                    value: value.value.trim(),
                    method: normalizeConditionMethod(value.field ?? group.field, value.method),
                }))
                .filter((value) => value.value.length > 0),
        }))
        .filter((group) => group.values.length > 0);

export const addConditionGroup = (
    groups: AdvancedConditionGroup[],
    field: AdvancedConditionField,
): AdvancedConditionGroup[] => [
    ...groups,
    {
        id: nextConditionGroupId(),
        field,
        joinWithPrev: "and",
        conditionJoin: "and",
        values: [
            {
                id: nextConditionRowId(),
                field,
                value: "",
                method: isDropdownConditionField(field) ? "exact" : "contains",
            },
        ],
    },
];

export const updateConditionGroupField = (
    groups: AdvancedConditionGroup[],
    groupId: string,
    field: AdvancedConditionField,
    rowId?: string,
): AdvancedConditionGroup[] =>
    groups.map((group) =>
        group.id !== groupId
            ? group
            : {
                  ...group,
                  field,
                  values: group.values.map((value) => {
                      if (rowId && value.id !== rowId) return value;
                      const typeChanged =
                          isDropdownConditionField(value.field) !== isDropdownConditionField(field);
                      return typeChanged
                          ? {
                                ...value,
                                field,
                                value: "",
                                method: isDropdownConditionField(field) ? "exact" : "contains",
                            }
                          : {
                                ...value,
                                field,
                                method: normalizeConditionMethod(field, value.method),
                            };
                  }),
              },
    );

export const addConditionValue = (
    groups: AdvancedConditionGroup[],
    groupId: string,
): AdvancedConditionGroup[] =>
    groups.map((group) =>
        group.id !== groupId
            ? group
            : {
                  ...group,
                  values: [
                      ...group.values,
                      {
                          id: nextConditionRowId(),
                          field: group.field,
                          value: "",
                          method: isDropdownConditionField(group.field) ? "exact" : "contains",
                      },
                  ],
              },
    );

export const groupConditionWithPrevious = (
    groups: AdvancedConditionGroup[],
    groupIndex: number,
): AdvancedConditionGroup[] => {
    if (groupIndex <= 0 || groupIndex >= groups.length) return groups;
    const current = groups[groupIndex];
    const previous = groups[groupIndex - 1];
    const next = [
        ...groups.slice(0, groupIndex - 1),
        { ...previous, values: [...previous.values, ...current.values] },
        ...groups.slice(groupIndex + 1),
    ];
    return next.map((group, index) => ({
        ...group,
        joinWithPrev: index === 0 ? "and" : group.joinWithPrev ?? "and",
    }));
};

export const ungroupConditionRow = (
    groups: AdvancedConditionGroup[],
    groupIndex: number,
    rowId: string,
): AdvancedConditionGroup[] => {
    const group = groups[groupIndex];
    if (!group || group.values.length <= 1) return groups;
    const row = group.values.find((value) => value.id === rowId);
    if (!row) return groups;
    const next = [
        ...groups.slice(0, groupIndex),
        { ...group, values: group.values.filter((value) => value.id !== rowId) },
        {
            id: nextConditionGroupId(),
            field: row.field,
            joinWithPrev: "and" as const,
            conditionJoin: "and" as const,
            values: [row],
        },
        ...groups.slice(groupIndex + 1),
    ];
    return next.map((nextGroup, index) => ({
        ...nextGroup,
        joinWithPrev: index === 0 ? "and" : nextGroup.joinWithPrev ?? "and",
    }));
};

export const buildSearchRequest = (state: PersistedState): SearchRequest => {
    const conditionGroups = normalizeConditionGroups(state.conditionGroups ?? []);
    const hasBuilder = conditionGroups.length > 0;
    return {
        searchUnit: state.searchUnit,
        groupByEvent: state.searchUnit === "stage",
        groupByEventSong: state.searchUnit === "setlist" && state.groupByEventSong,
        officialLiveVideoOnly: state.officialLiveVideoOnly,
        commercialRecordingOnly: state.commercialRecordingOnly,
        term: state.query,
        normalizedPerformerKeys: state.normalizedPerformerKeys,
        conditionGroups: hasBuilder ? conditionGroups : undefined,
        conditionTopLevelJoin: hasBuilder ? state.conditionTopLevelJoin : "and",
        personName: hasBuilder ? "" : state.personName,
        songName: hasBuilder ? "" : state.songName,
        artistName: hasBuilder ? "" : state.artistName,
        lyricistName: hasBuilder ? "" : state.lyricistName,
        composerName: hasBuilder ? "" : state.composerName,
        arrangerName: hasBuilder ? "" : state.arrangerName,
        eventName: hasBuilder ? "" : state.eventName,
        venueName: hasBuilder ? "" : state.venueName,
        eventTag: hasBuilder ? "" : state.eventTag,
        stagePattern: hasBuilder ? "" : state.stagePattern,
        prefectureIds: hasBuilder ? "" : state.prefectureIds,
        fieldSearchMethods: state.fieldSearchMethods,
        dateFrom: state.dateFrom,
        dateTo: state.dateTo,
        sortBy: state.sortBy,
        sortOrder: state.sortOrder,
        page: state.page,
        limit: state.pageSize,
    };
};

export const textSearchInputKey = (request: SearchRequest): string =>
    JSON.stringify({
        term: request.term,
        personName: request.personName,
        songName: request.songName,
        artistName: request.artistName,
        lyricistName: request.lyricistName,
        composerName: request.composerName,
        arrangerName: request.arrangerName,
        eventName: request.eventName,
        venueName: request.venueName,
        stagePattern: request.stagePattern,
        conditionValues: request.conditionGroups?.flatMap((group) =>
            group.values
                .filter((value) => !isDropdownConditionField(value.field))
                .map((value) => value.value),
        ),
    });
