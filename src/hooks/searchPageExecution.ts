import type {
    SearchRequest,
    SearchResponse,
    SearchSuggestVariant,
} from "../lib/setlistSearchDb/types";

const SEARCH_BOOTSTRAP_CACHE_KEY = "tomoko-duc.search-bootstrap-cache.v1";
const PARQUET_RELEASE_SIGNATURE_KEY = "tomoko-duc-parquet-release-signature-v1";
const SUGGEST_AB_KEY = "tomoko-duc.suggest-ab-variant.v1";
const SEARCH_BOOTSTRAP_CACHE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

type SearchBootstrapCache = {
    signature: string;
    requestKey: string;
    response: SearchResponse;
    savedAt: number;
};

const isSearchResponse = (value: unknown): value is SearchResponse => {
    if (!value || typeof value !== "object") return false;
    const record = value as Record<string, unknown>;
    return (
        Array.isArray(record.rows) &&
        typeof record.total === "number" &&
        typeof record.page === "number" &&
        typeof record.limit === "number" &&
        typeof record.totalPages === "number"
    );
};

export const readStoredParquetSignature = (): string | null => {
    if (typeof window === "undefined") return null;
    try {
        return window.localStorage.getItem(PARQUET_RELEASE_SIGNATURE_KEY)?.trim() || null;
    } catch {
        return null;
    }
};

export const readSearchBootstrapCache = (): SearchBootstrapCache | null => {
    if (typeof window === "undefined") return null;
    try {
        const raw = window.localStorage.getItem(SEARCH_BOOTSTRAP_CACHE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as unknown;
        if (!parsed || typeof parsed !== "object") return null;
        const record = parsed as Record<string, unknown>;
        if (
            typeof record.signature !== "string" ||
            typeof record.requestKey !== "string" ||
            typeof record.savedAt !== "number" ||
            !isSearchResponse(record.response) ||
            Date.now() - record.savedAt > SEARCH_BOOTSTRAP_CACHE_MAX_AGE_MS
        ) {
            return null;
        }
        return {
            signature: record.signature,
            requestKey: record.requestKey,
            response: record.response,
            savedAt: record.savedAt,
        };
    } catch {
        return null;
    }
};

export const writeSearchBootstrapCache = (cache: SearchBootstrapCache): void => {
    if (typeof window === "undefined") return;
    try {
        window.localStorage.setItem(SEARCH_BOOTSTRAP_CACHE_KEY, JSON.stringify(cache));
    } catch {
        // Search still works when storage is unavailable.
    }
};

export const resolveSuggestVariant = (): SearchSuggestVariant => {
    if (typeof window === "undefined") return "A";
    try {
        const current = window.localStorage.getItem(SUGGEST_AB_KEY);
        if (current === "A" || current === "B") return current;
        const assigned: SearchSuggestVariant = Math.random() < 0.5 ? "A" : "B";
        window.localStorage.setItem(SUGGEST_AB_KEY, assigned);
        return assigned;
    } catch {
        return "A";
    }
};

export class SearchResultCache {
    private readonly responses = new Map<string, SearchResponse>();
    private readonly sizes = new Map<string, number>();
    private totalBytes = 0;

    constructor(
        private readonly maxEntries = 60,
        private readonly maxBytes = 8 * 1024 * 1024,
    ) {}

    clear(): void {
        this.responses.clear();
        this.sizes.clear();
        this.totalBytes = 0;
    }

    get(requestKey: string): SearchResponse | undefined {
        const response = this.responses.get(requestKey);
        if (!response) return undefined;
        this.responses.delete(requestKey);
        this.responses.set(requestKey, response);
        return response;
    }

    set(requestKey: string, response: SearchResponse): void {
        const previousSize = this.sizes.get(requestKey) ?? 0;
        if (this.responses.has(requestKey)) this.responses.delete(requestKey);
        const responseSize = JSON.stringify(response).length * 2;
        this.responses.set(requestKey, response);
        this.sizes.set(requestKey, responseSize);
        this.totalBytes += responseSize - previousSize;

        while (this.responses.size > this.maxEntries || this.totalBytes > this.maxBytes) {
            const oldestKey = this.responses.keys().next().value;
            if (typeof oldestKey !== "string") break;
            this.responses.delete(oldestKey);
            this.totalBytes -= this.sizes.get(oldestKey) ?? 0;
            this.sizes.delete(oldestKey);
        }
    }
}

/** Keeps only the most recent request while the database is busy. */
export class LatestSearchQueue {
    private queued: SearchRequest | null = null;
    private active = false;

    enqueue(request: SearchRequest): void {
        this.queued = request;
    }

    take(): SearchRequest | null {
        const request = this.queued;
        this.queued = null;
        return request;
    }

    clear(): void {
        this.queued = null;
    }

    start(): boolean {
        if (this.active) return false;
        this.active = true;
        return true;
    }

    finish(): void {
        this.active = false;
    }

    hasPending(): boolean {
        return this.queued !== null;
    }
}
