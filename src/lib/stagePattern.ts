import type { EventSetlistDisplayTemplate } from "./eventSetlistStructure";

const STRUCTURAL_STAGE_PATTERN_VALUES = new Set<string>([
    "FIXED",
    "FIXED_SEQUENCE",
    "LOCAL_VARIATION",
    "MULTI_STRUCTURE",
    "PERFORMANCE_STATS",
    "ROTATION",
    "SUBSET",
] satisfies Array<EventSetlistDisplayTemplate | "FIXED" | "ROTATION" | "SUBSET">);

export const isStructuralStagePattern = (pattern: string): boolean =>
    STRUCTURAL_STAGE_PATTERN_VALUES.has(pattern.trim().toUpperCase());

const REDUNDANT_ORDINAL_STAGE_PATTERN = /^(?:\d+(?:公演目|回目)|公演番号0*\d+)$/u;

export const isRedundantOrdinalStagePattern = (
    pattern: string | null | undefined,
): boolean => {
    const normalized = pattern?.trim().normalize("NFKC");
    return Boolean(normalized && REDUNDANT_ORDINAL_STAGE_PATTERN.test(normalized));
};

export const normalizeRegisteredStagePattern = (
    pattern: string | null | undefined,
): string | null => {
    const trimmed = pattern?.trim();
    if (!trimmed || isStructuralStagePattern(trimmed)) return null;
    return trimmed;
};

export const hasRegisteredStagePattern = (
    pattern: string | null | undefined,
): boolean => normalizeRegisteredStagePattern(pattern) !== null;

export const toRegisteredStagePattern = (value: unknown): string | null => {
    if (typeof value !== "string") return null;
    return normalizeRegisteredStagePattern(value);
};
