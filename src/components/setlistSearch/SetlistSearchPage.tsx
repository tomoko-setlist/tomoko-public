import { useEffect, useRef } from "react";

import { MODE_LABELS, useSearchPageState } from "../../hooks/useSearchPageState";
import { isDbSearchUsable } from "../../hooks/useSetlistSearchDb";
import { HomeSearchContent } from "../app";

import type { DbState } from "../../hooks/useSetlistSearchDb";
import type { AppRoute } from "../../lib/appRoute";
import type { SetlistSearchDb } from "../../lib/setlistSearchDb/types";

type SetlistSearchPageProps = {
    db: SetlistSearchDb | null;
    dbState: DbState;
    navigate: (route: AppRoute) => void;
};

export function SetlistSearchPage({
    db,
    dbState,
    navigate,
}: SetlistSearchPageProps) {
    const detailPreloadStartedForDb = useRef<SetlistSearchDb | null>(null);
    useEffect(() => {
        if (!db || !isDbSearchUsable(dbState.status)) return;
        // Autocomplete needs a few small index tables beyond the core search
        // dataset. Warm them before the user starts typing.
        void db.ensureSuggestReady?.().catch(() => {
            // The suggestion request retries this tier if prewarming fails.
        });
    }, [db, dbState.status]);

    const search = useSearchPageState({
        db,
        dbState,
        navigateHome: () => navigate({ name: "home" }),
        syncUrlWithSearchState: true,
    });

    useEffect(() => {
        if (
            !db ||
            !isDbSearchUsable(dbState.status) ||
            search.result.rows.length === 0 ||
            detailPreloadStartedForDb.current === db
        ) {
            return;
        }

        // Detail routes require a second parquet tier that is intentionally not
        // part of the initial search load. Start it while the user is reading
        // results so tapping a song or event does not begin that download.
        // Respect data-saver preferences; navigation still loads the tier on
        // demand in that case.
        const connection = (navigator as Navigator & {
            connection?: { saveData?: boolean };
        }).connection;
        if (connection?.saveData) return;

        let cancelled = false;
        const preload = () => {
            if (cancelled || detailPreloadStartedForDb.current === db) return;
            detailPreloadStartedForDb.current = db;
            void db.ensureDetailReady().catch(() => {
                // A detail route retries the same tier if this idle preload fails.
            });
        };
        const browserWindow = window as Window & {
            requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
            cancelIdleCallback?: (handle: number) => void;
        };
        if (browserWindow.requestIdleCallback) {
            const handle = browserWindow.requestIdleCallback(preload, { timeout: 1_500 });
            return () => {
                cancelled = true;
                browserWindow.cancelIdleCallback?.(handle);
            };
        }
        const handle = window.setTimeout(preload, 600);
        return () => {
            cancelled = true;
            window.clearTimeout(handle);
        };
    }, [db, dbState.status, search.result.rows]);

    return (
        <HomeSearchContent
            db={db}
            dbReady={isDbSearchUsable(dbState.status)}
            modeLabels={MODE_LABELS}
            search={search}
            navigate={navigate}
        />
    );
}
