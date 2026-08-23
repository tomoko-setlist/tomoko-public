import {
    invalidContract,
    isJsonObject,
    isOptionalBoolean,
    isOptionalNullableId,
    isOptionalString,
    validContract,
} from "./contractResult.ts";

import type { ContractResult } from "./contractResult.ts";

export type SetlistSubmissionPerformerPayload = {
    performerName: string;
    personId: number | null;
    groupId: number | null;
};

export type SetlistSubmissionEntryPayload = {
    lineOrder: number;
    musicOrder: number | null;
    section?: string;
    displayName?: string;
    isMc?: boolean;
    isMedley?: boolean;
    note?: string;
    songName: string;
    songId?: number | null;
    songVersionId?: number | null;
    artistName?: string;
    performers: string;
    performersNormalized?: SetlistSubmissionPerformerPayload[];
};

export type SetlistSubmissionPayload = {
    submitterName: string;
    eventName: string;
    stageDate: string;
    startTime: string;
    venueName: string;
    pattern: string;
    stageId: number | null;
    eventId: number | null;
    pageUrl: string;
    entries: SetlistSubmissionEntryPayload[];
};

export type SetlistSubmissionPerformerRequest = {
    performerName?: string;
    personId?: string | number | null;
    groupId?: string | number | null;
};

export type SetlistSubmissionEntryRequest = {
    lineOrder?: string | number | null;
    musicOrder?: string | number | null;
    section?: string;
    displayName?: string;
    isMc?: boolean;
    isMedley?: boolean;
    note?: string;
    songName?: string;
    songId?: string | number | null;
    songVersionId?: string | number | null;
    artistName?: string;
    performers?: string;
    performersNormalized?: SetlistSubmissionPerformerRequest[];
};

export type SetlistSubmissionRequest = {
    submitterName?: string;
    eventName?: string;
    stageDate?: string;
    startTime?: string;
    venueName?: string;
    pattern?: string;
    stageId?: string | number | null;
    eventId?: string | number | null;
    pageUrl?: string;
    entries?: SetlistSubmissionEntryRequest[];
};

export type SetlistSubmissionResponse = {
    ok: true;
    id: number;
    lineCount: number;
    musicCount: number;
};

const isValidPerformer = (value: unknown): value is SetlistSubmissionPerformerRequest => {
    if (!isJsonObject(value)) return false;
    return (
        isOptionalString(value.performerName) &&
        isOptionalNullableId(value.personId) &&
        isOptionalNullableId(value.groupId)
    );
};

const isValidEntry = (value: unknown): value is SetlistSubmissionEntryRequest => {
    if (!isJsonObject(value)) return false;
    const stringFields = [
        "section",
        "displayName",
        "note",
        "songName",
        "artistName",
        "performers",
    ] as const;
    return (
        stringFields.every((field) => isOptionalString(value[field])) &&
        isOptionalBoolean(value.isMc) &&
        isOptionalBoolean(value.isMedley) &&
        isOptionalNullableId(value.lineOrder) &&
        isOptionalNullableId(value.musicOrder) &&
        isOptionalNullableId(value.songId) &&
        isOptionalNullableId(value.songVersionId) &&
        (value.performersNormalized === undefined ||
            (Array.isArray(value.performersNormalized) &&
                value.performersNormalized.every(isValidPerformer)))
    );
};

export const parseSetlistSubmissionRequest = (
    value: unknown,
): ContractResult<SetlistSubmissionRequest> => {
    if (!isJsonObject(value)) {
        return invalidContract("JSONオブジェクトを指定してください。");
    }
    const stringFields = [
        "submitterName",
        "eventName",
        "stageDate",
        "startTime",
        "venueName",
        "pattern",
        "pageUrl",
    ] as const;
    if (stringFields.some((field) => !isOptionalString(value[field]))) {
        return invalidContract("文字列フィールドの形式が不正です。");
    }
    if (
        !isOptionalNullableId(value.stageId) ||
        !isOptionalNullableId(value.eventId)
    ) {
        return invalidContract("stageId/eventId の形式が不正です。");
    }
    if (
        value.entries !== undefined &&
        (!Array.isArray(value.entries) || !value.entries.every(isValidEntry))
    ) {
        return invalidContract("entries の形式が不正です。");
    }
    return validContract(value as SetlistSubmissionRequest);
};

export const parseSetlistSubmissionResponse = (
    value: unknown,
): ContractResult<SetlistSubmissionResponse> => {
    if (
        !isJsonObject(value) ||
        value.ok !== true ||
        typeof value.id !== "number" ||
        typeof value.lineCount !== "number" ||
        typeof value.musicCount !== "number" ||
        !Number.isFinite(value.id) ||
        !Number.isFinite(value.lineCount) ||
        !Number.isFinite(value.musicCount)
    ) {
        return invalidContract("セットリスト投稿APIの応答形式が不正です。");
    }
    return validContract({
        ok: true,
        id: value.id,
        lineCount: value.lineCount,
        musicCount: value.musicCount,
    });
};
