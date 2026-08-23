export type ExploreDeviceSignals = {
    mobileUserAgent: boolean;
    maxTouchPoints: number;
    coarsePointer: boolean;
    noHover: boolean;
    shortScreenSide: number;
};

export const isExploreSmartphone = (signals: ExploreDeviceSignals): boolean =>
    signals.mobileUserAgent ||
    (signals.maxTouchPoints > 0 &&
        signals.coarsePointer &&
        signals.noHover &&
        signals.shortScreenSide <= 600);

export const detectExploreSmartphone = (): boolean => {
    if (typeof window === "undefined" || typeof navigator === "undefined") return false;
    if (
        import.meta.env.DEV &&
        new URLSearchParams(window.location.search).get("exploreDevice") === "smartphone"
    ) {
        return true;
    }
    const userAgentDataMobile = (
        navigator as Navigator & { userAgentData?: { mobile?: boolean } }
    ).userAgentData?.mobile;
    const userAgent = navigator.userAgent ?? "";
    return isExploreSmartphone({
        mobileUserAgent:
            userAgentDataMobile === true ||
            /iPhone|iPod|Android.+Mobile|Windows Phone|Mobile Safari/i.test(userAgent),
        maxTouchPoints: navigator.maxTouchPoints ?? 0,
        coarsePointer: window.matchMedia?.("(pointer: coarse)").matches ?? false,
        noHover: window.matchMedia?.("(hover: none)").matches ?? false,
        shortScreenSide: Math.min(window.screen.width, window.screen.height),
    });
};
