export const SONG_VERSION_TYPE_RECORDED = 10;
export const SONG_VERSION_TYPE_LIVE = 20;

export const ALBUM_CATEGORY_LIVE = 70;

/**
 * Concert / tour live recording suffixes that should not appear as setlist
 * song-version candidates. Studio remakes like "(BAND Live Ver.)" are kept.
 */
const LIVE_CONCERT_VERSION_NAME_MARKERS = [
    " (Concert ",
    "(Concert Tour",
    "(コンサートツアー",
    "(コンサート ツアー",
    "(First Live Version)",
    " Live Version)",
    "(LIVE Ver.)",
] as const;

export function isLiveConcertVersionName(versionName: string): boolean {
    const name = versionName.trim();
    if (!name) return false;
    if (name.includes("BAND Live Ver.")) return false;
    return LIVE_CONCERT_VERSION_NAME_MARKERS.some((marker) =>
        name.includes(marker),
    );
}

export function isSetlistIneligibleSongVersion(input: {
    songVersionType?: number | null;
    versionName?: string | null;
    isLiveAlbumVersion?: boolean | null;
}): boolean {
    if (Number(input.songVersionType ?? 0) === SONG_VERSION_TYPE_LIVE) {
        return true;
    }
    if (input.isLiveAlbumVersion) return true;
    if (
        typeof input.versionName === "string" &&
        isLiveConcertVersionName(input.versionName)
    ) {
        return true;
    }
    return false;
}
