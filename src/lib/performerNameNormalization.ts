const PROTECTED_PERFORMER_NAMES = [
    "L!PP (from Hello! Project Dance Team)",
    "月島きらり starring 久住小春(モーニング娘。)",
    "月島きらり starring 久住小春（モーニング娘。）",
    "ハロー!プロジェクト・キッズ",
    "ストューカス・ロビン・翔子",
    "カントリー・ガールズ",
    "ともいき・木を植えたい",
    "かみいしなか かな",
    "エイプリル・ババラン",
    "チェルシー・チン",
    "Bitter & Sweet",
    "Bitter&Sweet",
    "GREEN FIELDS",
    "OCHA NORMA",
    "雨ノ森 川海",
    "続・美勇伝",
].sort((a, b) => b.length - a.length);

const TOKEN_PREFIX = "\u0000PERFORMER:";
const TOKEN_SUFFIX = "\u0000";
const CONNECTOR_TOKEN = "\u0001";

export const isPerformerSeparatorToken = (value: string): boolean =>
    /^(?:with|and)$/iu.test(value.trim()) ||
    /^[・･、,，/／&＆×✕+＋→—-]+$/u.test(value.trim());

const maskProtectedNames = (
    raw: string,
    extraProtectedNames: readonly string[],
): { masked: string; restore: (value: string) => string } => {
    let masked = raw;
    const names = [...new Set([...PROTECTED_PERFORMER_NAMES, ...extraProtectedNames])]
        .filter(Boolean)
        .sort((a, b) => b.length - a.length);
    const tokens: string[] = [];
    for (const name of names) {
        if (!masked.includes(name)) continue;
        const token = `${TOKEN_PREFIX}${tokens.length}${TOKEN_SUFFIX}`;
        tokens.push(name);
        masked = masked.split(name).join(token);
    }
    return {
        masked,
        restore: (value) => {
            let restored = value;
            for (let index = 0; index < tokens.length; index += 1) {
                restored = restored
                    .split(`${TOKEN_PREFIX}${index}${TOKEN_SUFFIX}`)
                    .join(tokens[index]);
            }
            return restored;
        },
    };
};

export const splitPerformerDisplayNames = (
    raw: string,
    options: {
        splitSpaces?: boolean;
        extraProtectedNames?: readonly string[];
        customDelimiterPattern?: RegExp;
    } = {},
): string[] => {
    const { masked, restore } = maskProtectedNames(
        String(raw ?? ""),
        options.extraProtectedNames ?? [],
    );
    const connectorsNormalized = masked
        .replace(/\b(?:with|and)\b/giu, CONNECTOR_TOKEN)
        .replace(/[&＆×✕+＋→]/gu, CONNECTOR_TOKEN);
    const delimiterPattern =
        options.customDelimiterPattern ??
        (options.splitSpaces ? /[・、,，/／\s]+/u : /[・、,，/／]+/u);

    return [...new Set(
        connectorsNormalized
            .split(CONNECTOR_TOKEN)
            .flatMap((part) => part.split(delimiterPattern))
            .map((value) => restore(value.trim()))
            .filter(
                (value) =>
                    value.length > 0 &&
                    value !== "歌唱者名" &&
                    !isPerformerSeparatorToken(value),
            ),
    )];
};
