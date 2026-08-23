import {
    invalidContract,
    isJsonObject,
    isOptionalNullableId,
    isOptionalString,
    validContract,
} from "./contractResult";

import type { ContractResult } from "./contractResult";

export const REPORT_TYPES = [
    "correction",
    "missing_info",
    "request",
    "other",
] as const;

export type ReportType = (typeof REPORT_TYPES)[number];

export type ReportIssuePayload = {
    message: string;
    pageUrl: string;
    pageTitle: string;
    routeName: string;
    routeId: number | null;
    reportType?: ReportType;
    contactName?: string;
    contactEmail?: string;
    sourceContext?: string;
};

/** Raw network shape. Required-field and length checks remain endpoint policy. */
export type ReportIssueRequest = {
    message?: string;
    pageUrl?: string;
    pageTitle?: string;
    routeName?: string;
    routeId?: string | number | null;
    reportType?: string;
    contactName?: string;
    contactEmail?: string;
    sourceContext?: string;
};

export type ReportIssueResponse = {
    ok: true;
    id: number;
};

export const parseReportIssueRequest = (
    value: unknown,
): ContractResult<ReportIssueRequest> => {
    if (!isJsonObject(value)) {
        return invalidContract("JSONオブジェクトを指定してください。");
    }
    const stringFields = [
        "message",
        "pageUrl",
        "pageTitle",
        "routeName",
        "reportType",
        "contactName",
        "contactEmail",
        "sourceContext",
    ] as const;
    if (stringFields.some((field) => !isOptionalString(value[field]))) {
        return invalidContract("文字列フィールドの形式が不正です。");
    }
    if (!isOptionalNullableId(value.routeId)) {
        return invalidContract("routeId の形式が不正です。");
    }
    return validContract(value as ReportIssueRequest);
};

export const parseReportIssueResponse = (
    value: unknown,
): ContractResult<ReportIssueResponse> => {
    if (
        !isJsonObject(value) ||
        value.ok !== true ||
        typeof value.id !== "number" ||
        !Number.isFinite(value.id)
    ) {
        return invalidContract("報告APIの応答形式が不正です。");
    }
    return validContract({ ok: true, id: value.id });
};
