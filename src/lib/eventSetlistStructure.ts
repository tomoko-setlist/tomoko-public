export const EVENT_SETLIST_STRUCTURE_SCHEMA_VERSION = 3 as const;

export type EventSetlistPublicationStatus = "AUTO_PUBLISHED" | "STATS_PUBLISHED";
export type EventSetlistAnalysisStatus = "READY" | "LOW_CONFIDENCE" | "INSUFFICIENT_DATA";
export type EventSetlistDisplayTemplate =
    | "FIXED_SEQUENCE"
    | "LOCAL_VARIATION"
    | "MULTI_STRUCTURE"
    | "PERFORMANCE_STATS";
export type EventSetlistSlotClassification = "FIXED" | "ROTATION" | "SUBSET";

export type EventSetlistCoverage = {
    totalStages: number;
    cancelledStages: number;
    stagesWithEntries: number;
    analyzedStages: number;
};

export type EventSetlistOccurrence = {
    stageId: number;
    setlistEntryId?: number;
    musicOrder?: number;
};

export type EventSetlistPerformerRef = {
    personId: number | null;
    groupId: number | null;
    name: string;
    role: string | null;
};

export type EventSetlistVariant = {
    key: string;
    songId: number;
    songVersionId: number | null;
    songName: string;
    performerName: string | null;
    performers: EventSetlistPerformerRef[];
    section: string | null;
    remarks: string | null;
    occurrences: EventSetlistOccurrence[];
};

export type EventSetlistSlot = {
    displayKey: string;
    displayOrder: number;
    classification: EventSetlistSlotClassification;
    variants: EventSetlistVariant[];
};

export type EventSetlistProgram = {
    key: string;
    label: string;
    displayOrder: number;
    confidence: number;
    stageIds: number[];
    slots: EventSetlistSlot[];
};

export type EventSetlistSongStatistic = {
    songId: number;
    songName: string;
    performances: number;
    firstDate: string;
    lastDate: string;
    minOrder: number;
    maxOrder: number;
};

export type EventSetlistPerformanceStatistics = {
    stageCount: number;
    songs: EventSetlistSongStatistic[];
};

export type EventSetlistStructure = {
    schemaVersion: typeof EVENT_SETLIST_STRUCTURE_SCHEMA_VERSION;
    algorithmVersion: string;
    inputFingerprint: string;
    eventId: number;
    status: EventSetlistPublicationStatus;
    analysisStatus: EventSetlistAnalysisStatus;
    template: EventSetlistDisplayTemplate;
    confidence: number;
    coverage: EventSetlistCoverage;
    publicNote: string | null;
    warnings: string[];
    programs: EventSetlistProgram[];
    statistics: EventSetlistPerformanceStatistics;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value);

const isFiniteInt = (value: unknown): value is number =>
    typeof value === "number" && Number.isFinite(value) && Number.isInteger(value);

const isNonNegativeInt = (value: unknown): value is number =>
    isFiniteInt(value) && value >= 0;

const isPositiveInt = (value: unknown): value is number =>
    isFiniteInt(value) && value > 0;

const isNullableString = (value: unknown): value is string | null =>
    value === null || typeof value === "string";

const parseOccurrence = (value: unknown): EventSetlistOccurrence | null => {
    if (!isRecord(value) || !isPositiveInt(value.stageId)) return null;
    if (value.setlistEntryId !== undefined && !isPositiveInt(value.setlistEntryId)) {
        return null;
    }
    if (value.musicOrder !== undefined && !isNonNegativeInt(value.musicOrder)) return null;
    return {
        stageId: value.stageId,
        ...(value.setlistEntryId !== undefined
            ? { setlistEntryId: value.setlistEntryId }
            : {}),
        ...(value.musicOrder !== undefined ? { musicOrder: value.musicOrder } : {}),
    };
};

const parsePerformer = (value: unknown): EventSetlistPerformerRef | null => {
    if (
        !isRecord(value) ||
        (value.personId !== null && !isPositiveInt(value.personId)) ||
        (value.groupId !== null && !isPositiveInt(value.groupId)) ||
        typeof value.name !== "string" ||
        !value.name ||
        !isNullableString(value.role)
    ) {
        return null;
    }
    return {
        personId: value.personId,
        groupId: value.groupId,
        name: value.name,
        role: value.role,
    };
};

const parseVariant = (value: unknown): EventSetlistVariant | null => {
    if (
        !isRecord(value) ||
        typeof value.key !== "string" ||
        !value.key ||
        !isPositiveInt(value.songId) ||
        (value.songVersionId !== null && !isPositiveInt(value.songVersionId)) ||
        typeof value.songName !== "string" ||
        !value.songName ||
        !isNullableString(value.performerName) ||
        !Array.isArray(value.performers) ||
        !isNullableString(value.section) ||
        !isNullableString(value.remarks) ||
        !Array.isArray(value.occurrences)
    ) {
        return null;
    }
    const occurrences = value.occurrences.map(parseOccurrence);
    const performers = value.performers.map(parsePerformer);
    if (occurrences.some((row) => row === null) || performers.some((row) => row === null)) {
        return null;
    }
    return {
        key: value.key,
        songId: value.songId,
        songVersionId: value.songVersionId,
        songName: value.songName,
        performerName: value.performerName,
        performers: performers as EventSetlistPerformerRef[],
        section: value.section,
        remarks: value.remarks,
        occurrences: occurrences as EventSetlistOccurrence[],
    };
};

const parseSlot = (value: unknown): EventSetlistSlot | null => {
    if (
        !isRecord(value) ||
        typeof value.displayKey !== "string" ||
        !value.displayKey ||
        !isPositiveInt(value.displayOrder) ||
        (value.classification !== "FIXED" &&
            value.classification !== "ROTATION" &&
            value.classification !== "SUBSET") ||
        !Array.isArray(value.variants)
    ) {
        return null;
    }
    const variants = value.variants.map(parseVariant);
    if (variants.length === 0 || variants.some((row) => row === null)) return null;
    return {
        displayKey: value.displayKey,
        displayOrder: value.displayOrder,
        classification: value.classification,
        variants: variants as EventSetlistVariant[],
    };
};

const parseProgram = (value: unknown): EventSetlistProgram | null => {
    if (
        !isRecord(value) ||
        typeof value.key !== "string" ||
        !value.key ||
        typeof value.label !== "string" ||
        !value.label ||
        !isPositiveInt(value.displayOrder) ||
        typeof value.confidence !== "number" ||
        !Number.isFinite(value.confidence) ||
        value.confidence < 0 ||
        value.confidence > 1 ||
        !Array.isArray(value.stageIds) ||
        value.stageIds.some((stageId) => !isPositiveInt(stageId)) ||
        !Array.isArray(value.slots)
    ) {
        return null;
    }
    const slots = value.slots.map(parseSlot);
    if (value.stageIds.length === 0 || slots.length === 0 || slots.some((row) => row === null)) {
        return null;
    }
    return {
        key: value.key,
        label: value.label,
        displayOrder: value.displayOrder,
        confidence: value.confidence,
        stageIds: value.stageIds as number[],
        slots: slots as EventSetlistSlot[],
    };
};

const isDirectStageComparison = (programs: EventSetlistProgram[]): boolean =>
    programs.length === 2 &&
    programs.every((program, index) =>
        program.key === `comparison-${String(index + 1).padStart(2, "0")}` &&
        program.label === `第${index + 1}公演` &&
        program.stageIds.length === 1,
    ) &&
    new Set(programs.flatMap((program) => program.stageIds)).size === 2;

const parseSongStatistic = (value: unknown): EventSetlistSongStatistic | null => {
    if (
        !isRecord(value) ||
        !isPositiveInt(value.songId) ||
        typeof value.songName !== "string" ||
        !value.songName ||
        !isPositiveInt(value.performances) ||
        typeof value.firstDate !== "string" ||
        typeof value.lastDate !== "string" ||
        !isNonNegativeInt(value.minOrder) ||
        !isNonNegativeInt(value.maxOrder)
    ) {
        return null;
    }
    return {
        songId: value.songId,
        songName: value.songName,
        performances: value.performances,
        firstDate: value.firstDate,
        lastDate: value.lastDate,
        minOrder: value.minOrder,
        maxOrder: value.maxOrder,
    };
};

const parseStatistics = (value: unknown): EventSetlistPerformanceStatistics | null => {
    if (!isRecord(value) || !isNonNegativeInt(value.stageCount) || !Array.isArray(value.songs)) {
        return null;
    }
    const songs = value.songs.map(parseSongStatistic);
    if (songs.some((song) => song === null)) return null;
    return { stageCount: value.stageCount, songs: songs as EventSetlistSongStatistic[] };
};

export const parseEventSetlistStructure = (
    value: unknown,
    expectedEventId?: number,
): EventSetlistStructure | null => {
    if (
        !isRecord(value) ||
        value.schemaVersion !== EVENT_SETLIST_STRUCTURE_SCHEMA_VERSION ||
        typeof value.algorithmVersion !== "string" ||
        !value.algorithmVersion ||
        typeof value.inputFingerprint !== "string" ||
        !value.inputFingerprint ||
        !isPositiveInt(value.eventId) ||
        (value.status !== "AUTO_PUBLISHED" && value.status !== "STATS_PUBLISHED") ||
        (value.analysisStatus !== "READY" &&
            value.analysisStatus !== "LOW_CONFIDENCE" &&
            value.analysisStatus !== "INSUFFICIENT_DATA") ||
        (value.template !== "FIXED_SEQUENCE" &&
            value.template !== "LOCAL_VARIATION" &&
            value.template !== "MULTI_STRUCTURE" &&
            value.template !== "PERFORMANCE_STATS") ||
        typeof value.confidence !== "number" ||
        !Number.isFinite(value.confidence) ||
        value.confidence < 0 ||
        value.confidence > 1 ||
        !isRecord(value.coverage) ||
        !isNonNegativeInt(value.coverage.totalStages) ||
        !isNonNegativeInt(value.coverage.cancelledStages) ||
        !isNonNegativeInt(value.coverage.stagesWithEntries) ||
        !isNonNegativeInt(value.coverage.analyzedStages) ||
        !isNullableString(value.publicNote) ||
        !Array.isArray(value.warnings) ||
        value.warnings.some((warning) => typeof warning !== "string") ||
        !Array.isArray(value.programs) ||
        !isRecord(value.statistics)
    ) {
        return null;
    }
    if (expectedEventId !== undefined && value.eventId !== expectedEventId) return null;
    const programs =
        value.template === "PERFORMANCE_STATS" ? [] : value.programs.map(parseProgram);
    const statistics = parseStatistics(value.statistics);
    const hasMalformedProgram = programs.some((row) => row === null);
    const parsedPrograms = hasMalformedProgram ? [] : programs as EventSetlistProgram[];
    const hasUnsupportedSingletonProgram =
        parsedPrograms.some((program) => program.stageIds.length < 2) &&
        !(value.template === "MULTI_STRUCTURE" && isDirectStageComparison(parsedPrograms));
    if (
        hasMalformedProgram ||
        !statistics ||
        hasUnsupportedSingletonProgram ||
        (value.template !== "PERFORMANCE_STATS" && programs.length === 0) ||
        (value.template === "PERFORMANCE_STATS" && statistics.songs.length === 0)
    ) {
        return null;
    }
    return {
        schemaVersion: EVENT_SETLIST_STRUCTURE_SCHEMA_VERSION,
        algorithmVersion: value.algorithmVersion,
        inputFingerprint: value.inputFingerprint,
        eventId: value.eventId,
        status: value.status,
        analysisStatus: value.analysisStatus,
        template: value.template,
        confidence: value.confidence,
        coverage: {
            totalStages: value.coverage.totalStages,
            cancelledStages: value.coverage.cancelledStages,
            stagesWithEntries: value.coverage.stagesWithEntries,
            analyzedStages: value.coverage.analyzedStages,
        },
        publicNote: value.publicNote,
        warnings: value.warnings as string[],
        programs: parsedPrograms,
        statistics,
    };
};

export const parseEventSetlistStructureJson = (
    raw: string,
    expectedEventId?: number,
): EventSetlistStructure | null => {
    try {
        return parseEventSetlistStructure(JSON.parse(raw), expectedEventId);
    } catch {
        return null;
    }
};
