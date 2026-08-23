import { useCallback, useEffect, useState } from "react";

import { dispatchDbRefreshedEvent } from "../lib/dbRefreshEvent";
import {
    clearPersistedSearchStates,
    clearSearchResultCaches,
} from "../lib/searchResultCache";

import type { DbLoadTarget, SetlistSearchDb } from "../lib/setlistSearchDb/types";

export type DbStatus =
    | "loading"
    | "exploreReady"
    | "searchReady"
    | "coreReady"
    | "detailReady"
    | "ready"
    | "error";

// True when the complete core search-result tables are queryable.
export const isDbStatusUsable = (status: DbStatus): boolean =>
    status === "ready" || status === "coreReady" || status === "detailReady";

// True when the home-search form can execute its initial result query.
export const isDbSearchUsable = (status: DbStatus): boolean =>
    status === "ready" ||
    status === "detailReady" ||
    status === "coreReady" ||
    status === "searchReady";

// True when the compact relationship-map tables are queryable.
export const isDbExploreUsable = (status: DbStatus): boolean =>
    status === "ready" || status === "detailReady" || status === "exploreReady";

// True when detail routes can query event/stage/song/venue tables.
export const isDbDetailUsable = (status: DbStatus): boolean =>
    status === "ready" || status === "detailReady";

export const dbStatusDuringLoadProgress = (status: DbStatus): DbStatus =>
    status === "error" ||
    status === "exploreReady" ||
    status === "searchReady" ||
    isDbStatusUsable(status)
        ? status
        : "loading";

export const isDbStatusReadyForTarget = (
    status: DbStatus,
    target: DbLoadTarget,
): boolean => {
    if (target === "none") return status !== "loading" && status !== "error";
    if (target === "explore") return isDbExploreUsable(status);
    if (target === "search" || target === "suggest") return isDbSearchUsable(status);
    if (target === "core") {
        return status === "ready" || status === "detailReady" || status === "coreReady";
    }
    if (target === "detail") return isDbDetailUsable(status);
    return status === "ready";
};

export type DbState = {
    status: DbStatus;
    error: string;
    progressLoadedFiles?: number;
    progressTotalFiles?: number;
    progressFileName?: string;
    progressLoadedBytes?: number;
    progressTotalBytes?: number;
};

let sharedDb: SetlistSearchDb | null = null;
let sharedDbPromise: Promise<SetlistSearchDb> | null = null;
let sharedDbGeneration = 0;
export const DB_INITIALIZATION_STALL_TIMEOUT_MS = 45_000;

class DbInitializationSupersededError extends Error {
    constructor() {
        super("Database initialization was superseded");
        this.name = "DbInitializationSupersededError";
    }
}

class DbInitializationStalledError extends Error {
    constructor() {
        super("データベースの初期化が停止したため再接続します");
        this.name = "DbInitializationStalledError";
    }
}

const getOrCreateSharedDb = async (options?: {
    loadTarget?: DbLoadTarget;
    onLoadProgress?: (progress: {
        phase: "start" | "loading" | "done";
        loadedFiles: number;
        totalFiles: number;
        fileName?: string;
        loadedBytes?: number;
        totalBytes?: number;
    }) => void;
}): Promise<SetlistSearchDb> => {
    if (!sharedDbPromise) {
        const generation = sharedDbGeneration;
        const pending: Promise<SetlistSearchDb> = import("../lib/setlistSearchDb").then(({ createSetlistSearchDb }) => createSetlistSearchDb({
            loadTarget: options?.loadTarget ?? "core",
            onLoadProgress: options?.onLoadProgress,
        }))
            .then((db) => {
                if (generation !== sharedDbGeneration) {
                    db.close();
                    throw new DbInitializationSupersededError();
                }
                sharedDb = db;
                return db;
            })
            .catch((error) => {
                if (sharedDbPromise === pending) sharedDbPromise = null;
                throw error;
            });
        sharedDbPromise = pending;
    }
    const db = sharedDb ?? await sharedDbPromise;
    const target = options?.loadTarget ?? "core";
    if (target === "explore") await db.ensureExploreReady();
    if (target === "search") await db.ensureSearchReady?.();
    if (target === "core") await db.ensureCoreReady?.();
    if (target === "suggest") await db.ensureSuggestReady?.();
    if (target === "detail") await db.ensureDetailReady();
    if (target === "full") await db.ensureReady();
    return db;
};

const disposeSharedDb = () => {
    sharedDbGeneration += 1;
    if (sharedDb) {
        sharedDb.close();
    }
    sharedDb = null;
    sharedDbPromise = null;
};

export function useSetlistSearchDb(options: { enabled?: boolean; loadTarget?: DbLoadTarget } = {}) {
    const loadTarget = options.loadTarget ?? "core";
    const enabled = (options.enabled ?? true) && loadTarget !== "none";
    const [db, setDb] = useState<SetlistSearchDb | null>(null);
    const [reloadToken, setReloadToken] = useState(0);
    const [dbState, setDbState] = useState<DbState>({
        status: enabled ? "loading" : "ready",
        error: "",
        progressLoadedFiles: 0,
        progressTotalFiles: 0,
        progressFileName: "",
    });

    const restartDb = useCallback(() => {
        setDbState({
            status: "loading",
            error: "",
            progressLoadedFiles: 0,
            progressTotalFiles: 0,
            progressFileName: "再接続しています",
        });
        setDb(null);
        disposeSharedDb();
        setReloadToken((current) => current + 1);
    }, []);

    const refreshDb = useCallback(async () => {
        setDbState({
            status: "loading",
            error: "",
            progressLoadedFiles: 0,
            progressTotalFiles: 0,
            progressFileName: "",
        });
        setDb(null);
        disposeSharedDb();
        clearSearchResultCaches();
        clearPersistedSearchStates();
        dispatchDbRefreshedEvent();
        const { clearParquetCache, requestParquetForceRefresh } = await import(
            "../lib/setlistSearchDb/loadCsvTables"
        );
        requestParquetForceRefresh();
        await clearParquetCache();
        setReloadToken((current) => current + 1);
    }, []);

    useEffect(() => {
        let isCancelled = false;

        if (!enabled) {
            queueMicrotask(() => {
                if (isCancelled) return;
                setDb(sharedDb);
                setDbState({
                    status: "ready",
                    error: "",
                    progressLoadedFiles: undefined,
                    progressTotalFiles: undefined,
                    progressFileName: undefined,
                    progressLoadedBytes: undefined,
                    progressTotalBytes: undefined,
                });
            });
            return () => {
                isCancelled = true;
            };
        }

        const init = async () => {
            try {
                setDbState((current) => ({
                    ...current,
                    status: isDbStatusReadyForTarget(current.status, loadTarget)
                        ? current.status
                        : "loading",
                    error: "",
                }));
                let searchDb: SetlistSearchDb | null = null;
                let activeAttempt = 0;
                for (let attempt = 0; attempt < 2; attempt += 1) {
                    activeAttempt = attempt;
                    let stallTimer: ReturnType<typeof setTimeout> | null = null;
                    let monitorInitialLoad = true;
                    let rejectStall: ((reason: Error) => void) | null = null;
                    const stalled = new Promise<never>((_resolve, reject) => {
                        rejectStall = reject;
                    });
                    const armStallTimer = () => {
                        if (stallTimer !== null) clearTimeout(stallTimer);
                        stallTimer = setTimeout(() => {
                            rejectStall?.(new DbInitializationStalledError());
                        }, DB_INITIALIZATION_STALL_TIMEOUT_MS);
                    };
                    armStallTimer();
                    try {
                        searchDb = await Promise.race([
                            getOrCreateSharedDb({
                                loadTarget,
                                onLoadProgress: (progress) => {
                                    if (isCancelled || activeAttempt !== attempt) return;
                                    if (monitorInitialLoad) armStallTimer();
                                    setDbState((current) => ({
                                        ...current,
                                        // Once a usable tier is ready, later on-demand tiers must
                                        // not detach the live DB from the current screen.
                                        status: dbStatusDuringLoadProgress(current.status),
                                        progressLoadedFiles: progress.loadedFiles,
                                        progressTotalFiles: progress.totalFiles,
                                        progressFileName:
                                            progress.fileName ??
                                            current.progressFileName ??
                                            "",
                                        progressLoadedBytes: progress.loadedBytes,
                                        progressTotalBytes: progress.totalBytes,
                                    }));
                                },
                            }),
                            stalled,
                        ]);
                        break;
                    } catch (error) {
                        if (!(error instanceof DbInitializationStalledError)) throw error;
                        if (isCancelled) return;
                        disposeSharedDb();
                        setDb(null);
                        if (attempt === 1) throw error;
                        setDbState((current) => ({
                            ...current,
                            status: "loading",
                            error: "",
                            progressLoadedFiles: 0,
                            progressTotalFiles: 0,
                            progressFileName: "接続をやり直しています",
                        }));
                    } finally {
                        monitorInitialLoad = false;
                        if (stallTimer !== null) clearTimeout(stallTimer);
                    }
                }

                if (!searchDb) throw new DbInitializationStalledError();

                if (isCancelled) {
                    return;
                }

                setDb(searchDb);
                const requestedStatus: DbStatus =
                    loadTarget === "full"
                        ? "ready"
                        : loadTarget === "detail"
                            ? "detailReady"
                            : loadTarget === "explore"
                              ? "exploreReady"
                              : loadTarget === "search" || loadTarget === "suggest"
                                ? "searchReady"
                            : "coreReady";
                setDbState((current) => ({
                    ...current,
                    status: isDbStatusReadyForTarget(current.status, loadTarget)
                        ? current.status
                        : requestedStatus,
                    error: "",
                }));
                if (typeof performance !== "undefined" && typeof performance.mark === "function") {
                    performance.mark("tomoko:coreReady");
                    try {
                        performance.measure("tomoko:coreReady", "duckdb:init:start", "tomoko:coreReady");
                    } catch {
                        // ignore missing duckdb start mark
                    }
                }

            } catch (error) {
                if (!isCancelled && !(error instanceof DbInitializationSupersededError)) {
                    setDbState({
                        status: "error",
                        error:
                            error instanceof Error ? error.message : String(error),
                        progressLoadedFiles: undefined,
                        progressTotalFiles: undefined,
                        progressFileName: undefined,
                        progressLoadedBytes: undefined,
                        progressTotalBytes: undefined,
                    });
                }
            }
        };

        void init();

        return () => {
            isCancelled = true;
        };
    }, [enabled, loadTarget, reloadToken]);

    return {
        db,
        dbState,
        restartDb,
        refreshDb,
    };
}
