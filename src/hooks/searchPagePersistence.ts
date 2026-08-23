import { buildUrl, STORAGE_KEY, type PersistedState } from "../lib/searchUiState";

export const persistSearchPageState = (state: PersistedState): void => {
    if (typeof window === "undefined") return;
    try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
        // Keep the current session usable when storage is unavailable.
    }
};

export const replaceSearchPageUrl = (
    state: PersistedState,
    syncUrlWithSearchState: boolean,
): void => {
    if (typeof window === "undefined") return;
    const nextUrl = syncUrlWithSearchState
        ? buildUrl(state)
        : `${window.location.pathname}${window.location.search}`;
    if (nextUrl) window.history.replaceState(null, "", nextUrl);
};
