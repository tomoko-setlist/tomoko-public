export const LIVE_RECORDING_RELEASE_REVIEW_STATUSES = [
    "PENDING",
    "APPROVED",
    "REJECTED",
] as const;

export const LIVE_RECORDING_DISTRIBUTION_KINDS = [
    "GENERAL_RETAIL",
    "FC_LIMITED",
    "VENUE_LIMITED",
] as const;

export const LIVE_RECORDING_COVERAGE_MATCH_STATUSES = [
    "CANDIDATE",
    "CONFIRMED",
    "REJECTED",
] as const;

export const LIVE_RECORDING_COVERAGE_KINDS = ["FULL", "PARTIAL", "DIGEST", "UNKNOWN"] as const;

export const LIVE_RECORDING_PACKAGE_KINDS = [
    "DVD",
    "BD",
    "CD+DVD",
    "CD+BD",
] as const;

export const LIVE_RECORDING_VIDEO_PLACEMENTS = ["MAIN", "BONUS"] as const;

export type LiveRecordingReleaseReviewStatus =
    (typeof LIVE_RECORDING_RELEASE_REVIEW_STATUSES)[number];
export type LiveRecordingDistributionKind =
    (typeof LIVE_RECORDING_DISTRIBUTION_KINDS)[number];
export type LiveRecordingCoverageMatchStatus =
    (typeof LIVE_RECORDING_COVERAGE_MATCH_STATUSES)[number];
export type LiveRecordingCoverageKind = (typeof LIVE_RECORDING_COVERAGE_KINDS)[number];
export type LiveRecordingPackageKind = (typeof LIVE_RECORDING_PACKAGE_KINDS)[number];
export type LiveRecordingVideoPlacement =
    (typeof LIVE_RECORDING_VIDEO_PLACEMENTS)[number];

/** Distinguishes multiple Event/Stage links that share one disc sourceKey. */
export const buildLiveRecordingCoverageLinkKey = (input: {
    eventId?: number | null;
    stageId?: number | null;
}): string => {
    if (input.stageId != null) return `stage:${input.stageId}`;
    if (input.eventId != null) return `event:${input.eventId}`;
    return "unresolved";
};

export type LiveRecordingRelevantEdition = {
    label: string;
    catalogNumber?: string | null;
    packageKind: LiveRecordingPackageKind;
    videoPlacement: LiveRecordingVideoPlacement;
    sourceKey?: string | null;
    /** 0-based index matching official page `#edition-N` anchors. */
    officialEditionIndex?: number | null;
    liveEventTitle?: string | null;
    performanceDate?: string | null;
    venueName?: string | null;
    editionDescription?: string | null;
    tracks?: string[];
};

export const parseOfficialEditionIndex = (value: unknown): number | null => {
    if (value == null || value === "") return null;
    const number = typeof value === "number" ? value : Number(value);
    if (!Number.isFinite(number) || number < 0) return null;
    return Math.trunc(number);
};

export const getEditionAnchorIndex = (
    editions: LiveRecordingRelevantEdition[],
    edition?: LiveRecordingRelevantEdition | null,
): number => {
    if (editions.length === 0) return 0;

    const officialIndex = parseOfficialEditionIndex(edition?.officialEditionIndex);
    if (officialIndex != null) return officialIndex;

    if (edition) {
        const sourceKey = edition.sourceKey?.toLowerCase();
        if (sourceKey) {
            const matchedIndex = editions.findIndex(
                (item) => item.sourceKey?.toLowerCase() === sourceKey,
            );
            if (matchedIndex >= 0) return matchedIndex;
        }
    }

    const mainEdition = editions.find((item) => item.videoPlacement === "MAIN");
    const mainOfficialIndex = parseOfficialEditionIndex(mainEdition?.officialEditionIndex);
    if (mainOfficialIndex != null) return mainOfficialIndex;

    const mainIndex = editions.findIndex((item) => item.videoPlacement === "MAIN");
    if (mainIndex >= 0) return mainIndex;

    if (editions.length === 1) {
        const onlyOfficialIndex = parseOfficialEditionIndex(editions[0]?.officialEditionIndex);
        if (onlyOfficialIndex != null) return onlyOfficialIndex;
        return 0;
    }

    return 0;
};

/** @deprecated Use getEditionAnchorIndex with a specific edition instead. */
export const getMainEditionIndex = (editions: LiveRecordingRelevantEdition[]): number =>
    getEditionAnchorIndex(editions);

export const withEditionAnchor = (
    url: string | null | undefined,
    editions: LiveRecordingRelevantEdition[],
    edition?: LiveRecordingRelevantEdition | null,
): string | undefined => {
    if (!url) return undefined;
    if (url.includes("#")) return url;
    const index = getEditionAnchorIndex(editions, edition);
    return `${url}#edition-${index}`;
};

export type LiveRecordingRetailUrl = {
    label: string;
    url: string;
};

export type LiveRecordingReleaseSort =
    | "releaseDateDesc"
    | "releaseDateAsc"
    | "titleAsc"
    | "titleDesc";

export const formatDistributionKindLabel = (
    value: string,
): string => {
    if (value === "FC_LIMITED") return "FC会員限定";
    if (value === "VENUE_LIMITED") return "会場限定";
    return "一般販売";
};

export const parseLiveRecordingReleaseSort = (
    value: unknown,
): LiveRecordingReleaseSort | null =>
    ["releaseDateDesc", "releaseDateAsc", "titleAsc", "titleDesc"].includes(String(value))
        ? (value as LiveRecordingReleaseSort)
        : null;

export const parseLiveRecordingReleaseReviewStatus = (
    value: unknown,
): LiveRecordingReleaseReviewStatus | null => {
    if (typeof value !== "string") return null;
    const normalized = value.trim().toUpperCase();
    return LIVE_RECORDING_RELEASE_REVIEW_STATUSES.includes(
        normalized as LiveRecordingReleaseReviewStatus,
    )
        ? (normalized as LiveRecordingReleaseReviewStatus)
        : null;
};

export const parseLiveRecordingCoverageMatchStatus = (
    value: unknown,
): LiveRecordingCoverageMatchStatus | null => {
    if (typeof value !== "string") return null;
    const normalized = value.trim().toUpperCase();
    return LIVE_RECORDING_COVERAGE_MATCH_STATUSES.includes(
        normalized as LiveRecordingCoverageMatchStatus,
    )
        ? (normalized as LiveRecordingCoverageMatchStatus)
        : null;
};

export const parseLiveRecordingCoverageKind = (
    value: unknown,
): LiveRecordingCoverageKind | null => {
    if (typeof value !== "string") return null;
    const normalized = value.trim().toUpperCase();
    return LIVE_RECORDING_COVERAGE_KINDS.includes(normalized as LiveRecordingCoverageKind)
        ? (normalized as LiveRecordingCoverageKind)
        : null;
};

const jsonFieldText = (value: unknown): string => {
    if (typeof value === "string") return value;
    if (typeof value === "number" || typeof value === "boolean") return String(value);
    return "";
};

const jsonFieldNullableText = (value: unknown): string | null => {
    if (value === null || value === undefined) return null;
    const normalized = jsonFieldText(value).trim();
    return normalized || null;
};

export const parseRelevantEditionsJson = (
    value: unknown,
): { editions: LiveRecordingRelevantEdition[]; errors: string[] } => {
    const errors: string[] = [];
    if (typeof value !== "string" || !value.trim()) {
        return { editions: [], errors: ["relevantEditionsJson is required"] };
    }
    let parsed: unknown;
    try {
        parsed = JSON.parse(value);
    } catch {
        return { editions: [], errors: ["relevantEditionsJson must be valid JSON"] };
    }
    if (!Array.isArray(parsed)) {
        return { editions: [], errors: ["relevantEditionsJson must be an array"] };
    }
    const editions: LiveRecordingRelevantEdition[] = [];
    parsed.forEach((item, index) => {
        if (!item || typeof item !== "object") {
            errors.push(`edition[${index}] must be an object`);
            return;
        }
        const record = item as Record<string, unknown>;
        const label = jsonFieldText(record.label).trim();
        if (!label) {
            errors.push(`edition[${index}].label is required`);
            return;
        }
        const packageKind = jsonFieldText(record.packageKind).trim().toUpperCase();
        if (!LIVE_RECORDING_PACKAGE_KINDS.includes(packageKind as LiveRecordingPackageKind)) {
            errors.push(
                `edition[${index}].packageKind must be one of: ${LIVE_RECORDING_PACKAGE_KINDS.join(", ")}`,
            );
            return;
        }
        const videoPlacement = jsonFieldText(record.videoPlacement).trim().toUpperCase();
        if (
            !LIVE_RECORDING_VIDEO_PLACEMENTS.includes(
                videoPlacement as LiveRecordingVideoPlacement,
            )
        ) {
            errors.push(
                `edition[${index}].videoPlacement must be one of: ${LIVE_RECORDING_VIDEO_PLACEMENTS.join(", ")}`,
            );
            return;
        }
        const catalogNumberRaw = record.catalogNumber;
        const catalogNumber = jsonFieldNullableText(catalogNumberRaw);
        const tracks = Array.isArray(record.tracks)
            ? record.tracks
                  .map((track) => jsonFieldText(track).trim())
                  .filter(Boolean)
            : undefined;
        const officialEditionIndexRaw = record.officialEditionIndex;
        const officialEditionIndex = parseOfficialEditionIndex(officialEditionIndexRaw);
        editions.push({
            label,
            catalogNumber,
            packageKind: packageKind as LiveRecordingPackageKind,
            videoPlacement: videoPlacement as LiveRecordingVideoPlacement,
            sourceKey: jsonFieldNullableText(record.sourceKey),
            officialEditionIndex,
            liveEventTitle: jsonFieldNullableText(record.liveEventTitle),
            performanceDate: jsonFieldNullableText(record.performanceDate),
            venueName: jsonFieldNullableText(record.venueName),
            editionDescription: jsonFieldNullableText(record.editionDescription),
            ...(tracks && tracks.length > 0 ? { tracks } : {}),
        });
    });
    return { editions, errors };
};

export const parseRetailUrlsJson = (
    value: unknown,
): { retailUrls: LiveRecordingRetailUrl[]; errors: string[] } => {
    const errors: string[] = [];
    if (value === null || value === undefined || (typeof value === "string" && !value.trim())) {
        return { retailUrls: [], errors: [] };
    }
    if (typeof value !== "string") {
        return { retailUrls: [], errors: ["retailUrlsJson must be a JSON string or empty"] };
    }
    let parsed: unknown;
    try {
        parsed = JSON.parse(value);
    } catch {
        return { retailUrls: [], errors: ["retailUrlsJson must be valid JSON"] };
    }
    if (!Array.isArray(parsed)) {
        return { retailUrls: [], errors: ["retailUrlsJson must be an array"] };
    }
    const retailUrls: LiveRecordingRetailUrl[] = [];
    parsed.forEach((item, index) => {
        if (!item || typeof item !== "object") {
            errors.push(`retailUrl[${index}] must be an object`);
            return;
        }
        const record = item as Record<string, unknown>;
        const label = jsonFieldText(record.label).trim();
        if (!label) {
            errors.push(`retailUrl[${index}].label is required`);
            return;
        }
        const url = jsonFieldText(record.url).trim();
        if (!url) {
            errors.push(`retailUrl[${index}].url is required`);
            return;
        }
        try {
            new URL(url);
        } catch {
            errors.push(`retailUrl[${index}].url is not a valid URL`);
            return;
        }
        retailUrls.push({ label, url });
    });
    return { retailUrls, errors };
};

export const formatCoverageKindLabel = (kind: LiveRecordingCoverageKind): string => {
    switch (kind) {
        case "FULL":
            return "全編";
        case "PARTIAL":
            return "一部";
        case "DIGEST":
            return "ダイジェスト";
        case "UNKNOWN":
            return "収録範囲未確認";
        default:
            return kind;
    }
};

export const formatVideoPlacementLabel = (
    placement: LiveRecordingVideoPlacement,
): string => (placement === "BONUS" ? "特典映像" : "本編");

export const formatPackageKindLabel = (kind: LiveRecordingPackageKind): string => kind;

export const formatReviewStatusLabel = (
    status: LiveRecordingReleaseReviewStatus,
): string => {
    switch (status) {
        case "PENDING":
            return "要確認";
        case "APPROVED":
            return "公開中";
        case "REJECTED":
            return "対象外";
        default:
            return status;
    }
};

export const formatMatchStatusLabel = (
    status: LiveRecordingCoverageMatchStatus,
): string => {
    switch (status) {
        case "CANDIDATE":
            return "候補";
        case "CONFIRMED":
            return "確定";
        case "REJECTED":
            return "対象外";
        default:
            return status;
    }
};

export const reviewStatusTone = (status: LiveRecordingReleaseReviewStatus): string => {
    if (status === "APPROVED") return "bg-emerald-100 text-emerald-900";
    if (status === "REJECTED") return "bg-rose-100 text-rose-900";
    return "bg-amber-100 text-amber-900";
};

export const matchStatusTone = (status: LiveRecordingCoverageMatchStatus): string => {
    if (status === "CONFIRMED") return "bg-emerald-100 text-emerald-900";
    if (status === "REJECTED") return "bg-rose-100 text-rose-900";
    return "bg-amber-100 text-amber-900";
};
