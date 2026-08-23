type EditionRecord = Record<string, unknown>;

const editionText = (value: unknown): string | null => {
    if (value == null) return null;
    if (typeof value === "string") return value;
    if (typeof value === "number" || typeof value === "boolean") return String(value);
    return null;
};

export const normalizeEditionLookupKey = (value: string): string =>
    value
        .normalize("NFKC")
        .replace(/\s+/g, "")
        .replace(/[^\p{Letter}\p{Number}]+/gu, "-")
        .replace(/^-+|-+$/g, "")
        .toLowerCase();

export const extractDiscNumber = (value: string): number | null => {
    const match = value.match(/(?:disc|ディスク)\s*(\d+)/iu);
    return match ? Number(match[1]) : null;
};

export const sourceKeyEditionTail = (sourceKey: string): string =>
    sourceKey
        .replace(/^edition:/iu, "")
        .toLowerCase()
        .replace(/^(?:bd|dvd|cd\+bd|cd\+dvd)-/iu, "");

export const findEditionForCoverage = <T extends EditionRecord>(
    editions: T[],
    coverage: { sourceKey: string },
): T | null => {
    if (editions.length === 0) return null;

    const sourceKey = String(coverage.sourceKey ?? "").toLowerCase();
    const tail = sourceKeyEditionTail(sourceKey);
    const sourceDisc = extractDiscNumber(sourceKey);

    const bySourceKey = editions.find((edition) => {
        const editionSourceKey = editionText(edition.sourceKey);
        return editionSourceKey != null && sourceKey === editionSourceKey.toLowerCase();
    });
    if (bySourceKey) return bySourceKey;

    const byPerformanceDate = editions.find((edition) => {
        const performanceDate = editionText(edition.performanceDate);
        return performanceDate != null && sourceKey.includes(performanceDate);
    });
    if (byPerformanceDate) return byPerformanceDate;

    const byCatalog = editions.find((edition) => {
        const catalogNumber = editionText(edition.catalogNumber);
        return catalogNumber != null && sourceKey.includes(catalogNumber.toLowerCase());
    });
    if (byCatalog) return byCatalog;

    if (tail) {
        const byTail = editions.find((edition) => {
            const label = editionText(edition.label);
            if (!label) return false;
            const normalizedLabel = normalizeEditionLookupKey(label);
            if (!normalizedLabel) return false;
            return (
                tail === normalizedLabel ||
                tail.includes(normalizedLabel) ||
                normalizedLabel.includes(tail)
            );
        });
        if (byTail) return byTail;
    }

    if (sourceDisc != null) {
        const discMatches = editions.filter((edition) => {
            const label = editionText(edition.label);
            return label != null && extractDiscNumber(label) === sourceDisc;
        });
        if (discMatches.length === 1) return discMatches[0];
    }

    return editions.length === 1 ? editions[0] : null;
};
