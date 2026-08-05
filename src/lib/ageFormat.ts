import { parseYmd } from "./date/standards";
import { jstYmdFormatter, parseJstYmdText } from "./uiFormat";

const getTodayJstYmdParts = (): { year: number; month: number; day: number } => {
    const parts = parseYmd(jstYmdFormatter.format(new Date()));
    if (!parts) {
        const now = new Date();
        return {
            year: now.getFullYear(),
            month: now.getMonth() + 1,
            day: now.getDate(),
        };
    }
    return parts;
};

export const calculateAgeYears = (
    birthday: string | null | undefined,
    asOf: string | null | undefined = undefined,
): number | null => {
    const birth = parseJstYmdText(birthday);
    if (!birth) return null;

    const reference = asOf ? parseJstYmdText(asOf) : getTodayJstYmdParts();
    if (!reference) return null;

    let age = reference.year - birth.year;
    if (
        reference.month < birth.month ||
        (reference.month === birth.month && reference.day < birth.day)
    ) {
        age -= 1;
    }

    return age >= 0 ? age : null;
};

export const formatAgeYears = (
    birthday: string | null | undefined,
    asOf?: string | null,
): string => {
    const age = calculateAgeYears(birthday, asOf);
    return age === null ? "-" : String(age);
};

export const formatMemberAgeLabel = (
    birthday: string | null | undefined,
    deathday?: string | null,
): string => {
    if (deathday) {
        const age = calculateAgeYears(birthday, deathday);
        return age === null ? "-" : `享年${age}歳`;
    }
    const age = calculateAgeYears(birthday);
    return age === null ? "-" : `${age}歳`;
};
