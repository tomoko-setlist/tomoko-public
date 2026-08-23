import {
    clampExploreUnit as clamp01,
    exploreNodeMagnitude,
    exploreNodeStrength,
    exploreRefKey,
    rankSongOccurrences,
} from "./exploreModel";
import {
    GROUP_TYPE_HELLO_PRO_GROUP,
    GROUP_TYPE_HELLO_PRO_TRAINEE,
    GROUP_TYPE_HELLO_PRO_UNIT,
    GROUP_TYPE_OG_GROUP_OR_UNIT,
    GROUP_TYPE_SHUFFLE_UNIT,
    GROUP_TYPE_SPECIAL_UNIT,
} from "../../lib/constants/groupTypes";
import { pickLatestMemberColor } from "../../lib/memberSearchColors";
import { isOngoingMembership } from "../../lib/membershipActivity";
import { categoryLabel, parseTags } from "../../lib/uiFormat";

import type {
    ExploreCardFact,
    ExploreEntityRef,
    ExploreNode,
    ExplorePerformanceChoice,
    ExploreRelation,
    ExploreRelationSummary,
    ExploreScene,
} from "./exploreTypes";
import type { SetlistSearchDb } from "../../lib/setlistSearchDb/types";
import type {
    CreatorRole,
    CreatorSongRow,
    AlbumDetail,
    AlbumTrack,
    ArtistDetail,
    ArtistProfileRow,
    GroupDetail,
    GroupMembershipRow,
    MemberSearchRequest,
    MemberSearchRow,
    PerformerSongHistoryRow,
    PerformerStageAppearanceRow,
    PerformerSummaryRow,
    RelatedEventRow,
    SetlistDetail,
    SongSearchRow,
    SongVersionDetail,
    StageDetail,
} from "../../lib/setlistSearchDb/types";

export type {
    ExploreCardFact,
    ExploreEntityKind,
    ExploreEntityRef,
    ExploreGeographyRow,
    ExploreMetric,
    ExploreNode,
    ExploreNodeKind,
    ExplorePerformanceChoice,
    ExploreRelation,
    ExploreRelationSummary,
    ExploreScene,
    ExploreSongOccurrence,
} from "./exploreTypes";

export {
    exploreNodeMagnitude,
    exploreNodeStrength,
    exploreNodeVisualTier,
    exploreRefKey,
    exploreSceneRequestKey,
    parseExploreRef,
    rankSongOccurrences,
    readExploreRefFromSearch,
    serializeExploreRef,
} from "./exploreModel";

const numberFormat = new Intl.NumberFormat("ja-JP");
const DAY_MS = 86_400_000;
const YEAR_DAYS = 365.2425;

type ArtistCatalog = {
    songs: SongSearchRow[];
    albums: AlbumDetail[];
};

const artistCatalogCache = new WeakMap<SetlistSearchDb, Map<number, Promise<ArtistCatalog>>>();
const ARTIST_CATALOG_CACHE_LIMIT = 80;
const groupMembershipCache = new WeakMap<
    SetlistSearchDb,
    Map<number, Promise<GroupMembershipRow[]>>
>();
const GROUP_MEMBERSHIP_CACHE_LIMIT = 80;

const artistCatalogCacheForDb = (db: SetlistSearchDb): Map<number, Promise<ArtistCatalog>> => {
    let cache = artistCatalogCache.get(db);
    if (!cache) {
        cache = new Map();
        artistCatalogCache.set(db, cache);
    }
    return cache;
};

const getArtistCatalog = (
    db: SetlistSearchDb,
    artistId: number,
): Promise<ArtistCatalog> => {
    const cache = artistCatalogCacheForDb(db);
    const cached = cache.get(artistId);
    if (cached) {
        cache.delete(artistId);
        cache.set(artistId, cached);
        return cached;
    }
    const request = Promise.all([
        db.getArtistSongs?.(artistId) ?? Promise.resolve([]),
        db.getArtistAlbums?.(artistId) ?? Promise.resolve([]),
    ])
        .then(([songs, albums]) => ({ songs, albums }))
        .catch((error: unknown) => {
            cache?.delete(artistId);
            throw error;
        });
    cache.set(artistId, request);
    while (cache.size > ARTIST_CATALOG_CACHE_LIMIT) {
        const oldestArtistId = cache.keys().next().value;
        if (oldestArtistId === undefined) break;
        cache.delete(oldestArtistId);
    }
    return request;
};

const getCachedGroupMemberships = (
    db: SetlistSearchDb,
    groupId: number,
): Promise<GroupMembershipRow[]> => {
    let cache = groupMembershipCache.get(db);
    if (!cache) {
        cache = new Map();
        groupMembershipCache.set(db, cache);
    }
    const cached = cache.get(groupId);
    if (cached) {
        cache.delete(groupId);
        cache.set(groupId, cached);
        return cached;
    }
    const request = db.getGroupMembers(groupId).catch((error: unknown) => {
        cache?.delete(groupId);
        throw error;
    });
    cache.set(groupId, request);
    while (cache.size > GROUP_MEMBERSHIP_CACHE_LIMIT) {
        const oldestGroupId = cache.keys().next().value;
        if (oldestGroupId === undefined) break;
        cache.delete(oldestGroupId);
    }
    return request;
};

const getArtistCatalogs = async (
    db: SetlistSearchDb,
    artistIds: number[],
): Promise<Map<number, ArtistCatalog>> => {
    const ids = [...new Set(artistIds)];
    const cache = artistCatalogCacheForDb(db);
    const missingIds = ids.filter((artistId) => !cache.has(artistId));
    if (missingIds.length > 0 && db.getArtistsSongs && db.getArtistsAlbums) {
        const [songs, albums] = await Promise.all([
            db.getArtistsSongs(missingIds),
            db.getArtistsAlbums(missingIds),
        ]);
        const songsByArtist = new Map<number, SongSearchRow[]>();
        const albumsByArtist = new Map<number, AlbumDetail[]>();
        for (const song of songs) {
            const rows = songsByArtist.get(song.artistId) ?? [];
            rows.push(song);
            songsByArtist.set(song.artistId, rows);
        }
        for (const album of albums) {
            const rows = albumsByArtist.get(album.artistId) ?? [];
            rows.push(album);
            albumsByArtist.set(album.artistId, rows);
        }
        for (const artistId of missingIds) {
            cache.set(artistId, Promise.resolve({
                songs: songsByArtist.get(artistId) ?? [],
                albums: albumsByArtist.get(artistId) ?? [],
            }));
        }
        while (cache.size > ARTIST_CATALOG_CACHE_LIMIT) {
            const oldestArtistId = cache.keys().next().value;
            if (oldestArtistId === undefined) break;
            cache.delete(oldestArtistId);
        }
    }
    const catalogs = await Promise.all(
        ids.map(async (artistId) => [artistId, await getArtistCatalog(db, artistId)] as const),
    );
    return new Map(catalogs);
};

const mapWithConcurrency = async <Input, Output>(
    rows: Input[],
    concurrency: number,
    mapper: (row: Input, index: number) => Promise<Output>,
): Promise<Output[]> => {
    const output = new Array<Output>(rows.length);
    let nextIndex = 0;
    const worker = async () => {
        while (nextIndex < rows.length) {
            const index = nextIndex;
            nextIndex += 1;
            output[index] = await mapper(rows[index], index);
        }
    };
    await Promise.all(
        Array.from({ length: Math.min(Math.max(1, concurrency), rows.length) }, worker),
    );
    return output;
};

const formatCount = (value: number): string => numberFormat.format(Math.max(0, value));

const formatDate = (value: string | null | undefined): string => {
    if (!value) return "日付未登録";
    const match = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
    return match
        ? `${match[1]}年${Number(match[2])}月${Number(match[3])}日`
        : value;
};

const ageFromBirthday = (value: string | null | undefined, today = new Date()): number | null => {
    const match = value?.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) return null;
    const birthYear = Number(match[1]);
    const birthMonth = Number(match[2]);
    const birthDay = Number(match[3]);
    let age = today.getFullYear() - birthYear;
    if (
        today.getMonth() + 1 < birthMonth ||
        (today.getMonth() + 1 === birthMonth && today.getDate() < birthDay)
    ) {
        age -= 1;
    }
    return age >= 0 ? age : null;
};

const formatDateRange = (
    first: string | null | undefined,
    last: string | null | undefined,
): string => {
    if (!first && !last) return "日程未登録";
    if (!first || first === last) return formatDate(first ?? last);
    return `${formatDate(first)}〜${formatDate(last)}`;
};

const presentCardFacts = (
    facts: Array<ExploreCardFact | null | undefined>,
): ExploreCardFact[] => facts.filter((fact): fact is ExploreCardFact => Boolean(fact)).slice(0, 4);

const safeAccent = (value: string | null | undefined): string | null => {
    if (!value) return null;
    const normalized = value.trim();
    return /^#[0-9a-f]{6}$/i.test(normalized) ? normalized : null;
};

const memberColorText = (
    color: { colorCode: string; colorName: string | null } | undefined,
): string | null => color?.colorName?.trim() || color?.colorCode?.trim() || null;

const parseDateStamp = (value: string | null | undefined): number | null => {
    if (!value) return null;
    const stamp = Date.parse(`${value.slice(0, 10)}T00:00:00Z`);
    return Number.isFinite(stamp) ? stamp : null;
};

const membershipEndStamp = (
    membership: Pick<GroupMembershipRow, "leaveDate">,
    groupDisbandDate?: string | null,
): number =>
    parseDateStamp(membership.leaveDate) ??
    parseDateStamp(groupDisbandDate) ??
    Date.now();

const membershipDurationDays = (
    membership: Pick<GroupMembershipRow, "joinDate" | "leaveDate">,
    groupDisbandDate?: string | null,
): number => {
    const start = parseDateStamp(membership.joinDate);
    if (start === null) return 1;
    return Math.max(1, (membershipEndStamp(membership, groupDisbandDate) - start) / DAY_MS);
};

const membershipMagnitude = (
    membership: Pick<GroupMembershipRow, "joinDate" | "leaveDate">,
    groupDisbandDate?: string | null,
): number => {
    const years = membershipDurationDays(membership, groupDisbandDate) / YEAR_DAYS;
    return clamp01(0.18 + (Math.log2(years + 1) / Math.log2(26)) * 0.82);
};

const isCurrentMembership = (
    membership: Pick<GroupMembershipRow, "leaveDate">,
    groupType?: number | null,
    groupDisbandDate?: string | null,
): boolean =>
    !groupDisbandDate &&
    isOngoingMembership({
        leaveDate: membership.leaveDate,
        groupType,
    });

const membershipStrength = (
    membership: Pick<GroupMembershipRow, "leaveDate">,
    groupType?: number | null,
    groupDisbandDate?: string | null,
): number => {
    if (isCurrentMembership(membership, groupType, groupDisbandDate)) return 0.98;
    const end = membershipEndStamp(membership, groupDisbandDate);
    const yearsSince = Math.max(0, (Date.now() - end) / DAY_MS / YEAR_DAYS);
    return clamp01(0.38 + Math.max(0, 0.34 * (1 - yearsSince / 24)));
};

const groupTypeMagnitude = (groupType: number | null | undefined, memberCount = 1): number => {
    const base =
        groupType === GROUP_TYPE_HELLO_PRO_GROUP
            ? 0.78
            : groupType === GROUP_TYPE_HELLO_PRO_TRAINEE
              ? 0.52
              : groupType === GROUP_TYPE_OG_GROUP_OR_UNIT
                ? 0.4
                : groupType === GROUP_TYPE_HELLO_PRO_UNIT
                  ? 0.34
                  : groupType === GROUP_TYPE_SPECIAL_UNIT
                    ? 0.18
                    : groupType === GROUP_TYPE_SHUFFLE_UNIT
                      ? 0.14
                      : 0.12;
    return clamp01(base + Math.min(0.25, Math.log2(Math.max(1, memberCount) + 1) / 22));
};

const groupTypeStrength = (groupType: number | null | undefined): number => {
    if (groupType === GROUP_TYPE_HELLO_PRO_GROUP) return 0.98;
    if (groupType === GROUP_TYPE_HELLO_PRO_TRAINEE) return 0.76;
    if (groupType === GROUP_TYPE_HELLO_PRO_UNIT) return 0.46;
    if (groupType === GROUP_TYPE_OG_GROUP_OR_UNIT) return 0.4;
    if (groupType === GROUP_TYPE_SPECIAL_UNIT) return 0.18;
    if (groupType === GROUP_TYPE_SHUFFLE_UNIT) return 0.14;
    return 0.22;
};

const sameJoiningCohort = (
    focusMembership: GroupMembershipRow,
    otherMembership: GroupMembershipRow,
): boolean => {
    if (
        focusMembership.groupType !== GROUP_TYPE_HELLO_PRO_GROUP &&
        focusMembership.groupType !== GROUP_TYPE_HELLO_PRO_TRAINEE
    ) {
        return false;
    }
    const focusGeneration = focusMembership.generation?.normalize("NFKC").trim();
    const otherGeneration = otherMembership.generation?.normalize("NFKC").trim();
    if (focusGeneration && otherGeneration && focusGeneration === otherGeneration) return true;
    const focusJoin = parseDateStamp(focusMembership.joinDate);
    const otherJoin = parseDateStamp(otherMembership.joinDate);
    return (
        focusJoin !== null &&
        otherJoin !== null &&
        Math.abs(focusJoin - otherJoin) <= DAY_MS * 14
    );
};

const sharedMembershipStrength = (
    focusMembership: GroupMembershipRow,
    otherMembership: GroupMembershipRow,
    overlapDays: number,
): number => {
    const groupType = focusMembership.groupType;
    const base =
        groupType === GROUP_TYPE_HELLO_PRO_GROUP
            ? 0.72
            : groupType === GROUP_TYPE_HELLO_PRO_TRAINEE
              ? 0.57
              : groupType === GROUP_TYPE_HELLO_PRO_UNIT
                ? 0.3
                : groupType === GROUP_TYPE_OG_GROUP_OR_UNIT
                  ? 0.25
                  : groupType === GROUP_TYPE_SPECIAL_UNIT
                    ? 0.1
                    : groupType === GROUP_TYPE_SHUFFLE_UNIT
                      ? 0.08
                      : 0.14;
    const durationCeiling =
        groupType === GROUP_TYPE_SPECIAL_UNIT || groupType === GROUP_TYPE_SHUFFLE_UNIT
            ? 0.12
            : 0.2;
    const overlapYears = overlapDays / YEAR_DAYS;
    const durationBoost = overlapDays > 0
        ? Math.min(
              durationCeiling,
              (Math.log2(overlapYears + 1) / Math.log2(16)) * durationCeiling,
          )
        : -base * 0.5;
    const cohortBonus = sameJoiningCohort(focusMembership, otherMembership)
        ? groupType === GROUP_TYPE_HELLO_PRO_GROUP
            ? 0.18
            : 0.14
        : 0;
    const ceiling =
        groupType === GROUP_TYPE_HELLO_PRO_GROUP
            ? 1
            : groupType === GROUP_TYPE_HELLO_PRO_TRAINEE
              ? 0.7
              : groupType === GROUP_TYPE_HELLO_PRO_UNIT
                ? 0.46
                : groupType === GROUP_TYPE_OG_GROUP_OR_UNIT
                  ? 0.4
                  : groupType === GROUP_TYPE_SPECIAL_UNIT
                    ? 0.22
                    : groupType === GROUP_TYPE_SHUFFLE_UNIT
                      ? 0.18
                      : 0.26;
    return clamp01(Math.min(ceiling, base + durationBoost + cohortBonus));
};

const overlappingMembershipDays = (
    focusMembership: GroupMembershipRow,
    otherMembership: GroupMembershipRow,
): number => {
    const focusStart = parseDateStamp(focusMembership.joinDate);
    const otherStart = parseDateStamp(otherMembership.joinDate);
    if (focusStart === null || otherStart === null) return 0;
    const start = Math.max(focusStart, otherStart);
    const end = Math.min(
        membershipEndStamp(focusMembership, focusMembership.groupDisbandDate),
        membershipEndStamp(otherMembership, focusMembership.groupDisbandDate),
    );
    return Math.max(0, (end - start) / DAY_MS);
};

const formatSharedTenure = (days: number): string => {
    if (days <= 0) return "在籍時期は別";
    if (days < YEAR_DAYS) return `同時在籍 ${Math.max(1, Math.round(days / 30.44))}か月`;
    const years = days / YEAR_DAYS;
    return `同時在籍 ${years >= 10 ? years.toFixed(0) : years.toFixed(1)}年`;
};

const formatTenure = (days: number): string => {
    if (days < YEAR_DAYS) return `在籍 ${Math.max(1, Math.round(days / 30.44))}か月`;
    const years = days / YEAR_DAYS;
    return `在籍 ${years >= 10 ? years.toFixed(0) : years.toFixed(1)}年`;
};

const makeFocusNode = (
    ref: ExploreEntityRef,
    label: string,
    kicker: string,
    meta: string,
): ExploreNode => ({
    key: exploreRefKey(ref),
    kind: ref.kind,
    ref,
    label,
    kicker,
    meta,
    relation: "focus",
    weight: 1,
});

const songNodesFromRows = (rows: SetlistDetail[], limit: number): ExploreNode[] => {
    const ranked = rankSongOccurrences(rows, limit);
    const maxCount = Math.max(1, ranked[0]?.count ?? 1);
    return ranked.map((song) => {
        const relativeCount = Math.log2(song.count + 1) / Math.log2(maxCount + 1);
        return {
            key: `song:${song.songId}`,
            kind: "song",
            ref: { kind: "song", id: song.songId },
            label: song.songName,
            kicker: "楽曲",
            meta: `${formatCount(song.count)}回歌唱・${song.artistName ?? "歌手未登録"}`,
            relation: "songs",
            weight: Math.min(2, 0.8 + Math.log2(song.count + 1) / 5),
            strength: 0.44 + relativeCount * 0.48,
            magnitude: 0.22 + relativeCount * 0.72,
            relationCount: song.count,
            statValue: song.count,
            statLabel: "回歌唱",
            artistName: song.artistName,
            songRelationships: ["performed"],
            performanceCount: song.count,
            performanceEventCount: song.eventCount,
            performanceEventNames: song.eventNames,
            displayPerformerNames: song.displayPerformerNames,
            firstPerformedDate: song.earliestDate,
            lastPerformedDate: song.latestDate,
        } satisfies ExploreNode;
    });
};

const songNodesFromHistory = (rows: PerformerSongHistoryRow[]): ExploreNode[] => {
    const maxCount = Math.max(1, rows[0]?.performanceCount ?? 1);
    return rows.map((song) => {
        const relativeCount = Math.log2(song.performanceCount + 1) / Math.log2(maxCount + 1);
        return {
            key: `song:${song.songId}`,
            kind: "song",
            ref: { kind: "song", id: song.songId },
            label: song.songName,
            kicker: "楽曲",
            meta: `${formatCount(song.performanceCount)}回歌唱・${song.artistName ?? "歌手未登録"}`,
            relation: "songs",
            weight: Math.min(2, 0.8 + Math.log2(song.performanceCount + 1) / 5),
            strength: 0.44 + relativeCount * 0.48,
            magnitude: 0.22 + relativeCount * 0.72,
            relationCount: song.performanceCount,
            statValue: song.performanceCount,
            statLabel: "回歌唱",
            artistName: song.artistName,
            artistId: song.artistId,
            songRelationships: ["performed"],
            performanceCount: song.performanceCount,
            performanceEventCount: song.eventCount,
            performanceEventNames: song.eventNames,
            displayPerformerNames: song.displayPerformerNames,
            firstPerformedDate: song.firstPerformedDate,
            lastPerformedDate: song.lastPerformedDate,
        } satisfies ExploreNode;
    });
};

const songNodesFromCatalog = (rows: SongSearchRow[]): ExploreNode[] => {
    const deduped = [...new Map(rows.map((row) => [row.songId, row])).values()].sort(
        (left, right) =>
            right.totalPerformances - left.totalPerformances ||
            (right.releaseDate ?? "").localeCompare(left.releaseDate ?? "") ||
            left.songName.localeCompare(right.songName, "ja"),
    );
    const maxPerformances = Math.max(1, deduped[0]?.totalPerformances ?? 1);
    return deduped.map((song) => {
        const relativeCount = Math.log2(song.totalPerformances + 1) /
            Math.log2(maxPerformances + 1);
        return {
            key: `song:${song.songId}`,
            kind: "song",
            ref: { kind: "song", id: song.songId },
            label: song.songName,
            kicker: "楽曲",
            meta: song.releaseDate
                ? `${formatDate(song.releaseDate)}発売・${formatCount(song.totalPerformances)}回歌唱`
                : `${formatCount(song.totalPerformances)}回歌唱・発売日未登録`,
            relation: "songs",
            weight: Math.min(2, 0.82 + Math.log2(song.totalPerformances + 1) / 5),
            strength: 0.42 + relativeCount * 0.5,
            magnitude: 0.2 + relativeCount * 0.74,
            relationCount: Math.max(1, song.totalPerformances),
            statValue: song.totalPerformances,
            statLabel: "回歌唱",
            artistName: song.artistName,
            artistId: song.artistId,
            releaseDate: song.releaseDate,
        } satisfies ExploreNode;
    });
};

const unresolvedArtistSignal = (
    artistId: number,
    artistName: string,
    options: {
        meta?: string;
        relationCount?: number;
        statValue?: number;
        statLabel?: string;
        primary?: boolean;
    } = {},
): ExploreNode => ({
    key: `signal:artist:${artistId}`,
    kind: "signal",
    ref: null,
    label: artistName,
    kicker: "歌唱名義",
    meta: options.meta ?? "人物・グループとの対応を確認中",
    relation: "subjects",
    weight: options.primary ? 1.35 : 1.02,
    strength: options.primary ? 0.98 : 0.76,
    magnitude: clamp01(0.34 + Math.log2((options.relationCount ?? 1) + 1) / 8),
    relationCount: Math.max(1, options.relationCount ?? 1),
    statValue: options.statValue,
    statLabel: options.statLabel,
    primary: options.primary,
});

const subjectNodeFromArtistProfile = (artist: ArtistProfileRow): ExploreNode => {
    if (artist.personId) {
        return {
            key: `person:${artist.personId}`,
            kind: "person",
            ref: { kind: "person", id: artist.personId },
            label: artist.personName || artist.artistName,
            kicker: "人物",
            meta: `${artist.artistName}名義`,
            relation: "subjects",
            weight: artist.isHello ? 1.2 : 0.92,
            strength: artist.isHello ? 0.92 : 0.72,
            magnitude: 0.62,
            relationCount: 1,
            primary: artist.isHello,
        };
    }
    if (artist.groupId) {
        return {
            key: `group:${artist.groupId}`,
            kind: "group",
            ref: { kind: "group", id: artist.groupId },
            label: artist.groupName || artist.artistName,
            kicker: "グループ",
            meta: `${artist.artistName}名義`,
            relation: "subjects",
            weight: artist.isHello ? 1.28 : 0.96,
            strength: artist.isHello ? 0.94 : 0.74,
            magnitude: 0.72,
            relationCount: 1,
            primary: artist.isHello,
        };
    }
    return unresolvedArtistSignal(artist.artistId, artist.artistName, {
        meta: "人物・グループとの対応が未登録の歌唱名義",
        primary: false,
    });
};

const subjectNodeFromArtistDetail = (artist: ArtistDetail): ExploreNode => {
    const common = {
        meta: `${artist.artistName}名義・${formatCount(artist.totalSongs)}曲・${formatCount(artist.totalAlbums)}作品`,
        relation: "subjects" as const,
        weight: 1.35,
        strength: 0.98,
        magnitude: 0.84,
        relationCount: artist.totalSongs + artist.totalAlbums,
        statValue: artist.totalSongs,
        statLabel: "曲",
        primary: true,
    };
    if (artist.personId) {
        return {
            ...common,
            key: `person:${artist.personId}`,
            kind: "person",
            ref: { kind: "person", id: artist.personId },
            label: artist.personName || artist.artistName,
            kicker: "人物",
        };
    }
    if (artist.groupId) {
        return {
            ...common,
            key: `group:${artist.groupId}`,
            kind: "group",
            ref: { kind: "group", id: artist.groupId },
            label: artist.groupName || artist.artistName,
            kicker: "グループ",
        };
    }
    return unresolvedArtistSignal(artist.artistId, artist.artistName, {
        meta: common.meta,
        relationCount: common.relationCount,
        statValue: common.statValue,
        statLabel: common.statLabel,
        primary: true,
    });
};

const albumNode = (album: AlbumDetail, primary = false): ExploreNode => ({
    key: `album:${album.albumId}`,
    kind: "album",
    ref: { kind: "album", id: album.albumId },
    label: album.albumName,
    kicker: categoryLabel(album.category),
    meta: `${formatDate(album.releaseDate)}発売・${formatCount(album.trackCount)}曲`,
    relation: "albums",
    weight: primary ? 1.32 : Math.min(1.4, 0.88 + Math.log2(album.trackCount + 1) / 8),
    strength: primary ? 0.96 : 0.66,
    magnitude: clamp01(0.28 + Math.log2(album.trackCount + 1) / 7),
    relationCount: Math.max(1, album.trackCount),
    statValue: album.trackCount,
    statLabel: "曲",
    artistName: album.artistName,
    artistId: album.artistId,
    albumCategory: album.category,
    albumCategoryLabel: categoryLabel(album.category),
    releaseDate: album.releaseDate,
    primary,
});

const songNodesFromAlbumTracks = (tracks: AlbumTrack[]): ExploreNode[] => {
    const songs = new Map<
        number,
        {
            songId: number;
            songName: string;
            artistId: number | null;
            artistName: string | null;
            trackNumber: number;
            versionNames: Set<string>;
        }
    >();
    for (const track of tracks) {
        const versions = track.songVersions.length > 0
            ? track.songVersions
            : [{
                  songId: track.songId,
                  songName: track.songName,
                  artistId: track.artistId,
                  artistName: track.artistName,
                  versionName: track.versionName,
              }];
        for (const version of versions) {
            if (!version.songId || !version.songName) continue;
            const current = songs.get(version.songId) ?? {
                songId: version.songId,
                songName: version.songName,
                artistId: version.artistId,
                artistName: version.artistName,
                trackNumber: track.trackNumber,
                versionNames: new Set<string>(),
            };
            if (version.versionName) current.versionNames.add(version.versionName);
            current.trackNumber = Math.min(current.trackNumber, track.trackNumber);
            songs.set(version.songId, current);
        }
    }
    return [...songs.values()]
        .sort(
            (left, right) =>
                left.trackNumber - right.trackNumber ||
                left.songName.localeCompare(right.songName, "ja"),
        )
        .map((song) => ({
            key: `song:${song.songId}`,
            kind: "song",
            ref: { kind: "song", id: song.songId },
            label: song.songName,
            kicker: `${song.trackNumber}曲目`,
            meta: [song.artistName, ...song.versionNames].filter(Boolean).join("・") || "収録曲",
            relation: "songs",
            weight: 1.16,
            strength: clamp01(0.9 - song.trackNumber * 0.012),
            magnitude: clamp01(0.62 - song.trackNumber * 0.006),
            relationCount: 1,
            statValue: song.trackNumber,
            statLabel: "曲目",
            artistName: song.artistName,
            artistId: song.artistId,
            trackNumber: song.trackNumber,
        } satisfies ExploreNode));
};

const creatorRoleLabel: Record<CreatorRole, string> = {
    lyricist: "作詞",
    composer: "作曲",
    arranger: "編曲",
};

const creatorNodesFromVersions = (versions: SongVersionDetail[]): ExploreNode[] => {
    const creators = new Map<
        number,
        { name: string; roles: Set<CreatorRole>; versionIds: Set<string> }
    >();
    for (const version of versions) {
        const credits: Array<{ id: number | null; name: string | null; role: CreatorRole }> = [
            { id: version.lyricistId, name: version.lyricistName, role: "lyricist" },
            { id: version.composerId, name: version.composerName, role: "composer" },
            { id: version.arrangerId, name: version.arrangerName, role: "arranger" },
        ];
        for (const credit of credits) {
            if (!credit.id || !credit.name) continue;
            const current = creators.get(credit.id) ?? {
                name: credit.name,
                roles: new Set<CreatorRole>(),
                versionIds: new Set<string>(),
            };
            current.roles.add(credit.role);
            current.versionIds.add(String(version.songVersionId ?? version.versionName));
            creators.set(credit.id, current);
        }
    }
    return [...creators.entries()]
        .sort(
            ([leftId, left], [rightId, right]) =>
                right.roles.size - left.roles.size ||
                right.versionIds.size - left.versionIds.size ||
                left.name.localeCompare(right.name, "ja") ||
                leftId - rightId,
        )
        .map(([creatorId, creator]) => {
            const roles = [...creator.roles].map((role) => creatorRoleLabel[role]);
            return {
                key: `creator:${creatorId}`,
                kind: "creator",
                ref: { kind: "creator", id: creatorId },
                label: creator.name,
                kicker: "作家",
                meta: `${roles.join("・")}担当${
                    creator.versionIds.size > 1 ? `・${formatCount(creator.versionIds.size)}版` : ""
                }`,
                relation: "creators",
                weight: 1.08 + creator.roles.size * 0.12,
                strength: clamp01(0.78 + creator.roles.size * 0.06),
                magnitude: clamp01(0.44 + creator.roles.size * 0.12),
                relationCount: creator.roles.size,
                statValue: creator.versionIds.size,
                statLabel: "版",
                roleLabel: roles.join("・"),
            } satisfies ExploreNode;
        });
};

const eventNode = (event: RelatedEventRow): ExploreNode => ({
    key: `event:${event.eventId}`,
    kind: "event",
    ref: { kind: "event", id: event.eventId },
    label: event.eventName,
    kicker: "イベント",
    meta: `${formatDateRange(event.earliestDate, event.latestDate)}・${formatCount(event.stageCount)}公演`,
    relation: "events",
    weight: Math.min(1.7, 0.8 + Math.log2(event.stageCount + 1) / 6),
    strength: clamp01(0.4 + Math.log2(event.stageCount + 1) / 10),
    magnitude: clamp01(0.22 + Math.log2(event.stageCount + event.setlistCount + 1) / 10),
    relationCount: event.stageCount + event.setlistCount,
    statValue: event.stageCount,
    statLabel: "公演",
    dateLabel: formatDateRange(event.earliestDate, event.latestDate),
    tags: parseTags(event.eventTagsJson ?? "[]"),
});

const performanceNode = (
    stage: StageDetail | PerformerStageAppearanceRow,
    options: { occurrenceCount?: number } = {},
): ExploreNode => {
    const occurrenceCount = options.occurrenceCount ?? stage.totalPerformances ?? 0;
    const venueName = stage.venueName?.trim() || null;
    const pattern = stage.pattern?.trim() || null;
    const time = stage.startTime?.match(/^\d{2}:\d{2}/)?.[0] ?? null;
    return {
        key: `stage:${stage.stageId}`,
        kind: "stage",
        ref: { kind: "stage", id: stage.stageId },
        label: stage.eventName,
        kicker: "公演",
        meta: [formatDate(stage.date), time, pattern, venueName].filter(Boolean).join(" / "),
        relation: "performances",
        weight: 0.92,
        strength: 0.56,
        magnitude: clamp01(0.28 + Math.log2(occurrenceCount + 1) / 9),
        relationCount: Math.max(1, occurrenceCount),
        statValue: occurrenceCount,
        statLabel: options.occurrenceCount !== undefined ? "回歌唱" : "曲",
        performanceEntryCount: occurrenceCount,
        eventId: stage.eventId,
        eventName: stage.eventName,
        venueName,
        prefectureName: stage.prefectureName,
        startDate: stage.date,
        startTime: stage.startTime ?? null,
        stagePattern: pattern,
        dateLabel: formatDate(stage.date),
        tags: parseTags(stage.eventTagsJson ?? "[]"),
    };
};

const performanceChoice = (stage: StageDetail): ExplorePerformanceChoice => ({
    stageId: stage.stageId,
    label: [
        formatDate(stage.date),
        stage.pattern || (stage.eventStageNumber ? `第${stage.eventStageNumber}公演` : null),
    ]
        .filter(Boolean)
        .join("・"),
    venueName: stage.venueName,
});

const entryNode = (row: SetlistDetail): ExploreNode => {
    const performerName = row.displayPerformerName || row.artistName || "出演者未登録";
    return {
        key: `entry:${row.setlistId}`,
        kind: "entry",
        ref: row.songId > 0 ? { kind: "song", id: row.songId } : null,
        label: row.songName || "曲名未登録",
        kicker: row.section || "セットリスト",
        meta: [
            `歌唱：${performerName}`,
            row.section ? `区分：${row.section}` : null,
        ]
            .filter(Boolean)
            .join(" / "),
        relation: "setlist",
        weight: 1,
        relationCount: 1,
        order: row.musicOrder,
    };
};

const membershipNode = (
    membership: GroupMembershipRow,
    groupType?: number | null,
    groupDisbandDate?: string | null,
): ExploreNode => {
    const current = isCurrentMembership(membership, groupType, groupDisbandDate);
    const activeColor = pickLatestMemberColor(membership.memberColors ?? []);
    const colorText = memberColorText(activeColor);
    const roleLabel = [...new Set(membership.memberRoles?.map((role) => role.roleName) ?? [])]
        .filter(Boolean)
        .join("・");
    const period = current
        ? `${formatDate(membership.joinDate)}加入・現在も在籍`
        : `${formatDate(membership.joinDate)}加入〜${formatDate(membership.leaveDate)}卒業`;
    return {
        key: `person:${membership.personId}`,
        kind: "person",
        ref: { kind: "person", id: membership.personId },
        label: membership.personName,
        kicker: current
            ? groupType === GROUP_TYPE_HELLO_PRO_TRAINEE
                ? "研修生"
                : "現役メンバー"
            : "OGメンバー",
        meta: [membership.generation, period, colorText ? `メンバーカラー ${colorText}` : null]
            .filter(Boolean)
            .join(" / "),
        relation: "subjects",
        weight: current ? 1.25 : 0.85,
        strength: membershipStrength(membership, groupType, groupDisbandDate),
        magnitude: membershipMagnitude(membership, groupDisbandDate),
        relationCount: Math.max(1, membership.memberRoles?.length ?? 1),
        statValue: Math.max(
            1,
            Math.round(membershipDurationDays(membership, groupDisbandDate) / YEAR_DAYS),
        ),
        statLabel: "年在籍",
        cohort: current
            ? groupType === GROUP_TYPE_HELLO_PRO_TRAINEE
                ? "trainee"
                : "current"
            : "og",
        accent: safeAccent(activeColor?.colorCode),
        birthday: membership.birthday,
        age: ageFromBirthday(membership.birthday),
        startDate: membership.joinDate,
        endDate: membership.leaveDate ?? groupDisbandDate,
        generation: membership.generation,
        roleLabel: roleLabel || null,
        colorName: colorText,
        dateLabel: period,
    };
};

const performerNodes = (
    rows: PerformerSummaryRow[],
    limit: number,
): ExploreNode[] => {
    const nodes: ExploreNode[] = [];
    const seen = new Set<string>();
    for (const row of rows) {
        let node: ExploreNode;
        if (row.groupId) {
            const key = `group:${row.groupId}`;
            node = {
                key,
                kind: "group",
                ref: { kind: "group", id: row.groupId },
                label: row.groupName || row.performerName,
                kicker: "出演グループ",
                meta: `${formatCount(row.stageCount)}公演・${formatCount(row.setlistCount)}曲歌唱`,
                relation: "subjects",
                weight: 1.2,
                strength: clamp01(0.5 + Math.log2(row.stageCount + 1) / 10),
                magnitude: clamp01(
                    0.34 + Math.log2(row.stageCount + row.setlistCount + 1) / 10,
                ),
                relationCount: row.stageCount + row.setlistCount,
                statValue: row.stageCount,
                statLabel: "公演出演",
                performanceStageCount: row.stageCount,
                performanceEntryCount: row.setlistCount,
            };
        } else if (row.personId) {
            const key = `person:${row.personId}`;
            node = {
                key,
                kind: "person",
                ref: { kind: "person", id: row.personId },
                label: row.personName || row.performerName,
                kicker: "出演者",
                meta: `${formatCount(row.stageCount)}公演・${formatCount(row.setlistCount)}曲歌唱`,
                relation: "subjects",
                weight: 1,
                strength: clamp01(0.46 + Math.log2(row.stageCount + 1) / 11),
                magnitude: clamp01(
                    0.24 + Math.log2(row.stageCount + row.setlistCount + 1) / 11,
                ),
                relationCount: row.stageCount + row.setlistCount,
                statValue: row.stageCount,
                statLabel: "公演出演",
                performanceStageCount: row.stageCount,
                performanceEntryCount: row.setlistCount,
            };
        } else {
            const key = `signal:performer:${row.performerName}`;
            node = {
                key,
                kind: "signal",
                ref: null,
                label: row.performerName,
                kicker: "出演者",
                meta: `${formatCount(row.setlistCount)}曲歌唱`,
                relation: "subjects",
                weight: 0.8,
                strength: clamp01(0.34 + Math.log2(row.setlistCount + 1) / 12),
                magnitude: clamp01(0.18 + Math.log2(row.setlistCount + 1) / 12),
                relationCount: row.setlistCount,
                statValue: row.setlistCount,
                statLabel: "曲歌唱",
                performanceStageCount: row.stageCount,
                performanceEntryCount: row.setlistCount,
            };
        }
        if (!seen.has(node.key)) {
            seen.add(node.key);
            nodes.push(node);
        }
        if (nodes.length >= limit) break;
    }
    return nodes;
};

const parsePerformerMemberIds = (value: string | null | undefined): number[] => {
    if (!value) return [];
    try {
        const parsed: unknown = JSON.parse(value);
        if (!Array.isArray(parsed)) return [];
        return [
            ...new Set(
                parsed
                    .map((item) => Number(item))
                    .filter((item) => Number.isInteger(item) && item > 0),
            ),
        ];
    } catch {
        return [];
    }
};

const parsePerformerNames = (value: string | null | undefined): string[] => {
    if (!value) return [];
    try {
        const parsed: unknown = JSON.parse(value);
        if (!Array.isArray(parsed)) return [];
        return parsed
            .filter((item): item is string => typeof item === "string")
            .map((item) => item.trim())
            .filter(Boolean);
    } catch {
        return [];
    }
};

const normalizePerformerName = (value: string): string =>
    value.normalize("NFKC").replace(/[\s\u3000]/g, "").toLocaleLowerCase("ja-JP");

const membershipOverlapsRange = (
    membership: GroupMembershipRow,
    firstDate: string | null | undefined,
    lastDate: string | null | undefined,
): boolean => {
    const firstStamp = parseDateStamp(firstDate);
    const lastStamp = parseDateStamp(lastDate);
    const availableStamp = firstStamp ?? lastStamp;
    if (availableStamp === null) {
        return !membership.leaveDate;
    }
    const rangeStart = Math.min(firstStamp ?? availableStamp, lastStamp ?? availableStamp);
    const rangeEnd = Math.max(firstStamp ?? availableStamp, lastStamp ?? availableStamp);
    const joinStamp = parseDateStamp(membership.joinDate);
    const leaveStamp = parseDateStamp(membership.leaveDate);
    return (joinStamp === null || joinStamp <= rangeEnd) &&
        (leaveStamp === null || leaveStamp >= rangeStart);
};

const memberColorAtDate = (
    membership: GroupMembershipRow,
    date: string | null | undefined,
) => {
    const dateStamp = parseDateStamp(date);
    if (dateStamp === null) return pickLatestMemberColor(membership.memberColors ?? []);
    const matching = (membership.memberColors ?? [])
        .filter((color) => {
            const startStamp = parseDateStamp(color.startDate);
            const endStamp = parseDateStamp(color.endDate);
            return (startStamp === null || startStamp <= dateStamp) &&
                (endStamp === null || endStamp >= dateStamp);
        })
        .sort(
            (left, right) =>
                (parseDateStamp(right.startDate) ?? Number.MIN_SAFE_INTEGER) -
                (parseDateStamp(left.startDate) ?? Number.MIN_SAFE_INTEGER),
        );
    return matching[0] ?? pickLatestMemberColor(membership.memberColors ?? []);
};

const groupPerformerMemberNodes = async (
    db: SetlistSearchDb,
    rows: PerformerSummaryRow[],
    firstDate: string | null | undefined,
    lastDate: string | null | undefined,
): Promise<ExploreNode[]> => {
    const groupRows = rows.filter(
        (row): row is PerformerSummaryRow & { groupId: number } => row.groupId !== null,
    );
    const groupIds = [...new Set(groupRows.map((row) => row.groupId))];
    if (groupIds.length === 0) return [];

    const membershipsByGroup = new Map(
        await mapWithConcurrency(groupIds, 4, async (groupId) => [
            groupId,
            await getCachedGroupMemberships(db, groupId),
        ] as const),
    );
    const directPersonKeys = new Set(
        rows
            .filter((row) => row.personId !== null)
            .map((row) => `person:${row.personId}`),
    );
    const seen = new Set(directPersonKeys);
    const nodes: ExploreNode[] = [];

    for (const row of groupRows) {
        const memberships = membershipsByGroup.get(row.groupId) ?? [];
        const exactIds = parsePerformerMemberIds(row.memberPersonIdsJson);
        const exactIdOrder = new Map(exactIds.map((personId, index) => [personId, index]));
        const absentNames = new Set(
            parsePerformerNames(row.absencePersonNamesJson).map(normalizePerformerName),
        );
        const candidates = memberships
            .filter((membership) =>
                exactIds.length > 0
                    ? exactIdOrder.has(membership.personId)
                    : membershipOverlapsRange(membership, firstDate, lastDate),
            )
            .filter((membership) => !absentNames.has(normalizePerformerName(membership.personName)))
            .sort((left, right) => {
                if (exactIds.length > 0) {
                    return (exactIdOrder.get(left.personId) ?? Number.MAX_SAFE_INTEGER) -
                        (exactIdOrder.get(right.personId) ?? Number.MAX_SAFE_INTEGER);
                }
                return (parseDateStamp(left.joinDate) ?? 0) - (parseDateStamp(right.joinDate) ?? 0);
            });

        for (const membership of candidates) {
            const key = `person:${membership.personId}`;
            if (seen.has(key)) continue;
            seen.add(key);
            const activeColor = memberColorAtDate(membership, lastDate ?? firstDate);
            const colorText = memberColorText(activeColor);
            const groupName = row.groupName || row.performerName;
            nodes.push({
                key,
                kind: "person",
                ref: { kind: "person", id: membership.personId },
                label: membership.personName,
                kicker: "グループ出演メンバー",
                meta: [
                    `${groupName}として出演`,
                    membership.generation,
                    colorText ? `メンバーカラー ${colorText}` : null,
                ]
                    .filter(Boolean)
                    .join(" / "),
                relation: "subjects",
                weight: 0.95,
                strength: clamp01(0.44 + Math.log2(row.stageCount + 1) / 11),
                magnitude: clamp01(0.22 + Math.log2(row.stageCount + 1) / 11),
                relationCount: Math.max(1, row.stageCount),
                statValue: Math.max(1, row.stageCount),
                statLabel: "グループ出演",
                performanceStageCount: row.stageCount,
                relatedTo: `group:${row.groupId}`,
                accent: safeAccent(activeColor?.colorCode),
                birthday: membership.birthday,
                startDate: membership.joinDate,
                endDate: membership.leaveDate,
                generation: membership.generation,
                colorName: colorText,
            });
        }
    }

    return nodes;
};

const sampleEvenly = <T,>(rows: T[], limit: number): T[] => {
    if (rows.length <= limit) return rows;
    if (limit <= 1) return rows.slice(0, Math.max(0, limit));
    const output: T[] = [];
    for (let index = 0; index < limit; index += 1) {
        output.push(rows[Math.round((index * (rows.length - 1)) / (limit - 1))]);
    }
    return output;
};

const dedupeNodes = (focus: ExploreNode, nodes: ExploreNode[]): ExploreNode[] => {
    const seen = new Set([focus.key]);
    const output = [focus];
    for (const node of nodes) {
        if (seen.has(node.key)) continue;
        seen.add(node.key);
        output.push(node);
    }
    return output;
};

const OVERVIEW_GROUP_PRIORITY = [
    "モーニング娘。",
    "アンジュルム",
    "Juice=Juice",
    "つばきファクトリー",
    "BEYOOOOONDS",
    "OCHA NORMA",
    "ロージークロニクル",
    "Berryz工房",
    "℃-ute",
    "カントリー・ガールズ",
    "こぶしファクトリー",
    "Buono!",
    "スマイレージ",
    "メロン記念日",
    "太陽とシスコムーン",
    "ミニモニ。",
    "W",
];

const OVERVIEW_PERSON_PRIORITY = [
    "金澤朋子",
    "松浦亜弥",
    "後藤真希",
    "安倍なつみ",
    "宮本佳林",
    "道重さゆみ",
    "鈴木愛理",
    "高橋愛",
    "嗣永桃子",
    "鞘師里保",
    "石田亜佑美",
];

// Keep Kanatomo as a landmark in the opening relationship field, on par with
// the major group hubs. This is intentionally limited to the overview.
const OVERVIEW_PERSON_HERO = "金澤朋子";

const normalizeOverviewName = (value: string): string =>
    value.normalize("NFKC").toLocaleLowerCase("ja").replace(/[\s・･]/g, "");

const overviewMemberRequest = (
    activeStatus: MemberSearchRequest["activeStatus"],
    page = 1,
): MemberSearchRequest => ({
    term: "",
    personName: "",
    groupName: "",
    prefectureName: "",
    activeStatus,
    page,
    limit: 500,
    sortBy: "kana",
    sortOrder: "asc",
});

const overviewSongRequest = (
    page = 1,
): Parameters<SetlistSearchDb["searchSongs"]>[0] => ({
    term: "",
    songName: "",
    artistName: "",
    lyricistName: "",
    composerName: "",
    arrangerName: "",
    albumName: "",
    releaseDateFrom: "",
    releaseDateTo: "",
    fieldSearchMethods: {
        songName: "contains",
        artistName: "contains",
        lyricistName: "contains",
        composerName: "contains",
        arrangerName: "contains",
        albumName: "contains",
    },
    page,
    limit: 500,
    sortBy: "date",
    sortOrder: "desc",
});

const loadOverviewSongPages = async (db: SetlistSearchDb): Promise<SongSearchRow[]> => {
    if (db.listExploreOverviewSongs) return db.listExploreOverviewSongs();
    const first = await db.searchSongs(overviewSongRequest());
    return first.rows;
};

const loadOverviewMembers = async (db: SetlistSearchDb): Promise<MemberSearchRow[]> => {
    if (db.listExploreOverviewMembers) return db.listExploreOverviewMembers();
    return (await db.searchMembers(overviewMemberRequest("all"))).rows;
};

const selectOverviewGroups = (
    groups: Array<{ id: number; name: string }>,
    limit: number,
): Array<{ id: number; name: string; priority: boolean }> => {
    const uniqueById = new Map<number, { id: number; name: string }>();
    for (const group of groups) {
        if (!uniqueById.has(group.id)) uniqueById.set(group.id, group);
    }
    const unique = [...uniqueById.values()];
    const selected: Array<{ id: number; name: string; priority: boolean }> = [];
    const seen = new Set<number>();
    for (const preferredName of OVERVIEW_GROUP_PRIORITY) {
        const normalizedPreferred = normalizeOverviewName(preferredName);
        const match = unique.find((group) => {
            const normalizedName = normalizeOverviewName(group.name);
            return normalizedName === normalizedPreferred || normalizedName.startsWith(normalizedPreferred);
        });
        if (!match || seen.has(match.id)) continue;
        seen.add(match.id);
        selected.push({ ...match, priority: true });
    }
    const remaining = unique.filter((group) => !seen.has(group.id));
    for (const group of sampleEvenly(remaining, Math.max(0, limit - selected.length))) {
        if (seen.has(group.id)) continue;
        seen.add(group.id);
        selected.push({ ...group, priority: false });
    }
    return selected.slice(0, limit);
};

const memberContext = (member: MemberSearchRow): string =>
    member.activeGroupType10Text ||
    member.activeGroupsText ||
    member.formerGroupType10Text ||
    member.formerGroupsText ||
    member.groupsText ||
    "ハロー！プロジェクト";

const overviewMemberGroupTokens = (member: MemberSearchRow): string[] => {
    const contexts = [
        member.activeGroupType10Text,
        member.activeGroupsText,
        member.formerGroupType10Text,
        member.formerGroupsText,
        member.groupsText,
    ].filter((value): value is string => Boolean(value));
    return [...new Set(
        contexts.flatMap((context) =>
            context
                .split(/\s*\/\s*|、/)
                .map(normalizeOverviewName)
                .filter(Boolean),
        ),
    )];
};

const overviewTokensMatchGroup = (tokens: string[], normalizedGroup: string): boolean => {
    if (!normalizedGroup) return false;
    return tokens.some((token) =>
        normalizedGroup.length <= 2
            ? token === normalizedGroup
            : token.includes(normalizedGroup) || normalizedGroup.includes(token),
    );
};

const memberRelationCount = (member: MemberSearchRow): number => {
    const groups = (member.groupsText ?? "")
        .split(/\s*\/\s*|、/)
        .map((value) => value.trim())
        .filter(Boolean);
    return Math.max(1, new Set(groups).size);
};

const selectOverviewMembers = (
    current: MemberSearchRow[],
    alumni: MemberSearchRow[],
    groups: Array<{ key: string; label: string }>,
    limit: number,
    groupTokensByPerson: Map<number, string[]>,
): MemberSearchRow[] => {
    const combined = [...current, ...alumni];
    const selected: MemberSearchRow[] = [];
    const seenPeople = new Set<number>();
    const add = (member: MemberSearchRow | undefined) => {
        if (!member || seenPeople.has(member.personId) || selected.length >= limit) return;
        seenPeople.add(member.personId);
        selected.push(member);
    };
    for (const preferredName of OVERVIEW_PERSON_PRIORITY) {
        add(combined.find((member) => member.personName === preferredName));
    }
    for (const group of groups) {
        const normalizedGroup = normalizeOverviewName(group.label);
        const members = combined.filter((member) =>
            overviewTokensMatchGroup(
                groupTokensByPerson.get(member.personId) ?? [],
                normalizedGroup,
            ),
        );
        add(members[0]);
        add(members[1]);
    }
    const seenContexts = new Set<string>();
    const interleaved = Array.from(
        { length: Math.max(current.length, alumni.length) },
        (_, index) => [current[index], alumni[index]],
    ).flat();
    for (const member of interleaved) {
        if (!member) continue;
        const context = memberContext(member).split(" / ")[0];
        if (seenContexts.has(context)) continue;
        seenContexts.add(context);
        add(member);
    }
    for (const member of interleaved) add(member);
    return selected;
};

const overviewGroupNode = (
    detail: GroupDetail,
    priority: boolean,
): ExploreNode => ({
    key: `group:${detail.groupId}`,
    kind: "group",
    ref: { kind: "group", id: detail.groupId },
    label: detail.groupName,
    kicker: detail.disbandDate ? "活動終了グループ" : "グループ",
    meta: detail.disbandDate
        ? `${formatDate(detail.formationDate ?? detail.debutDate)}結成〜${formatDate(detail.disbandDate)}活動終了・在籍歴${formatCount(detail.totalMembers)}人`
        : `${formatDate(detail.formationDate ?? detail.debutDate)}結成・活動中・在籍歴${formatCount(detail.totalMembers)}人`,
    relation: "subjects",
    weight: priority ? 1.12 : 0.72,
    strength: groupTypeStrength(detail.groupType),
    magnitude: groupTypeMagnitude(detail.groupType, detail.totalMembers),
    relationCount: detail.totalMembers,
    statValue: detail.totalMembers,
    statLabel: "人在籍歴",
    primary: detail.groupType === GROUP_TYPE_HELLO_PRO_GROUP,
});

const overviewGroupStubNode = (
    group: { id: number; name: string },
    priority: boolean,
): ExploreNode => ({
    key: `group:${group.id}`,
    kind: "group",
    ref: { kind: "group", id: group.id },
    label: group.name,
    kicker: "グループ",
    meta: "タップして所属・楽曲・イベントを見る",
    relation: "subjects",
    weight: priority ? 1.08 : 0.68,
    strength: priority ? 0.86 : 0.38,
    magnitude: priority ? 0.78 : 0.34,
    relationCount: 1,
    primary: priority,
});

const overviewMemberNode = (member: MemberSearchRow, relatedTo: string | null): ExploreNode => {
    const hero = member.personName === OVERVIEW_PERSON_HERO;
    const preferred = OVERVIEW_PERSON_PRIORITY.includes(member.personName);
    const current = member.memberStatus === "activeHello" || member.memberStatus === "trainee";
    const trainee = member.memberStatus === "trainee";
    const relations = memberRelationCount(member);
    const historicalStrength = clamp01(0.42 + Math.log2(relations + 1) * 0.14);
    const historicalMagnitude = clamp01(0.24 + Math.log2(relations + 1) * 0.16);
    const latestColor = pickLatestMemberColor(member.memberColors ?? []);
    return {
        key: `person:${member.personId}`,
        kind: "person",
        ref: { kind: "person", id: member.personId },
        label: member.personName,
        kicker: trainee ? "研修生" : current ? "現役メンバー" : "OGメンバー",
        meta: `${memberContext(member)}${member.birthday ? `・${formatDate(member.birthday)}生まれ` : ""}`,
        relation: "subjects",
        weight: hero ? 1.6 : preferred ? 1.2 : 0.9,
        strength: hero ? 1 : preferred ? 0.9 : historicalStrength,
        magnitude: hero ? 1 : preferred ? Math.max(0.78, historicalMagnitude) : historicalMagnitude,
        relationCount: relations,
        statValue: relations,
        statLabel: "所属",
        relatedTo,
        cohort: trainee ? "trainee" : current ? "current" : "og",
        accent: safeAccent(latestColor?.colorCode),
        colorName: memberColorText(latestColor),
        birthday: member.birthday,
        age: ageFromBirthday(member.birthday),
    };
};

export const loadExploreOverviewScene = async (db: SetlistSearchDb): Promise<ExploreScene> => {
    const [groups, allMembers, recentSongs] = await Promise.all([
        db.listGroups?.() ?? Promise.resolve([]),
        loadOverviewMembers(db),
        typeof db.searchSongs === "function"
            ? loadOverviewSongPages(db)
            : Promise.resolve([]),
    ]);
    const currentMembers = allMembers.filter((member) => member.memberStatus === "activeHello");
    const traineeMembers = allMembers.filter((member) => member.memberStatus === "trainee");
    const alumniMembers = allMembers.filter((member) => member.memberStatus === "helloOg");
    const formerTrainees = allMembers.filter((member) => member.memberStatus === "formerTrainee");
    const selectedGroups = selectOverviewGroups(groups, groups.length);
    const detailedGroups = selectedGroups.slice(0, 64);
    const groupDetails = db.getGroupDetails
        ? (await db.getGroupDetails(detailedGroups.map((group) => group.id))).map((detail) => ({
              priority: detailedGroups.find((group) => group.id === detail.groupId)?.priority ?? false,
              detail,
          }))
        : await mapWithConcurrency(
              detailedGroups,
              6,
              async (group) => ({
                  priority: group.priority,
                  detail: await db.getGroupDetail(group.id),
              }),
          );
    const focus: ExploreNode = {
        key: "signal:hello-project",
        kind: "signal",
        ref: null,
        label: "Hello! Project",
        kicker: "関係マップの入口",
        meta: "グループ・人物・楽曲 / 1998年から現在まで",
        relation: "focus",
        weight: 1.6,
    };
    const detailedById = new Map(
        groupDetails.flatMap(({ detail, priority }) =>
            detail ? [[detail.groupId, overviewGroupNode(detail, priority)] as const] : [],
        ),
    );
    const groupNodes = selectedGroups.map((group) =>
        detailedById.get(group.id) ?? overviewGroupStubNode(group, group.priority),
    );
    const groupDescriptors = groupNodes.map((group) => ({ key: group.key, label: group.label }));
    const combinedOverviewMembers = [
        ...currentMembers,
        ...traineeMembers,
        ...alumniMembers,
        ...formerTrainees,
    ];
    const groupTokensByPerson = new Map(
        combinedOverviewMembers.map((member) => [
            member.personId,
            overviewMemberGroupTokens(member),
        ]),
    );
    const members = selectOverviewMembers(
        [...currentMembers, ...traineeMembers],
        [...alumniMembers, ...formerTrainees],
        groupDescriptors,
        Number.MAX_SAFE_INTEGER,
        groupTokensByPerson,
    );
    const groupsBySpecificity = groupDescriptors
        .map((group) => ({ ...group, normalized: normalizeOverviewName(group.label) }))
        .sort((left, right) => right.normalized.length - left.normalized.length);
    const memberNodes = members.map((member) => {
        const relatedGroup = groupsBySpecificity.find((group) =>
            overviewTokensMatchGroup(
                groupTokensByPerson.get(member.personId) ?? [],
                group.normalized,
            ),
        );
        return overviewMemberNode(member, relatedGroup?.key ?? null);
    });
    const memberByNormalizedName = new Map(
        memberNodes.map((member) => [normalizeOverviewName(member.label), member]),
    );
    const normalizedSongGroups = groupNodes.map((group) => ({
        node: group,
        normalized: normalizeOverviewName(group.label),
    }));
    const exactSongGroupByName = new Map<string, ExploreNode>();
    for (const group of normalizedSongGroups) {
        if (!exactSongGroupByName.has(group.normalized)) {
            exactSongGroupByName.set(group.normalized, group.node);
        }
    }
    const overviewSongs = songNodesFromCatalog(recentSongs)
        .map((song) => {
            const normalizedArtist = normalizeOverviewName(song.artistName ?? "");
            const relatedPerson = memberByNormalizedName.get(normalizedArtist);
            const relatedGroup = exactSongGroupByName.get(normalizedArtist) ??
                normalizedSongGroups.find(({ normalized }) =>
                    (normalizedArtist.length >= 4 && normalized.includes(normalizedArtist)) ||
                    (normalized.length >= 4 && normalizedArtist.includes(normalized)),
                )?.node;
            return {
                ...song,
                relatedTo: relatedPerson?.key ?? relatedGroup?.key ?? null,
                weight: Math.min(0.86, song.weight),
                strength: Math.min(0.68, exploreNodeStrength(song)),
                magnitude: Math.min(0.48, song.magnitude ?? 0.3),
                primary: false,
            } satisfies ExploreNode;
        });
    const mixedNodes: ExploreNode[] = [];
    const placedMembers = new Set<string>();
    const membersByRelatedGroup = new Map<string, ExploreNode[]>();
    for (const member of memberNodes) {
        if (!member.relatedTo) continue;
        const relatedMembers = membersByRelatedGroup.get(member.relatedTo) ?? [];
        relatedMembers.push(member);
        membersByRelatedGroup.set(member.relatedTo, relatedMembers);
    }
    for (let index = 0; index < Math.max(groupNodes.length, memberNodes.length); index += 1) {
        const group = groupNodes[index];
        if (!group) continue;
        mixedNodes.push(group);
        for (const member of (membersByRelatedGroup.get(group.key) ?? []).slice(0, 2)) {
            mixedNodes.push(member);
            placedMembers.add(member.key);
        }
    }
    mixedNodes.push(...memberNodes.filter((member) => !placedMembers.has(member.key)));
    mixedNodes.push(...overviewSongs);
    const nodes = dedupeNodes(focus, mixedNodes);
    const firstOfficialGroup = groupNodes.find((node) => node.primary) ?? groupNodes[0];
    const firstCurrentPerson = memberNodes.find((node) => node.cohort === "current");
    const firstTrainee = memberNodes.find((node) => node.cohort === "trainee");
    const firstOg = memberNodes.find((node) => node.cohort === "og");
    return {
        focus,
        mode: "overview",
        nodes,
        metrics: [],
        cardFacts: presentCardFacts([
            firstOfficialGroup && {
                label: "所属から探す",
                value: firstOfficialGroup.label,
                detail: `${formatCount(firstOfficialGroup.relationCount ?? 0)}人の履歴から入る`,
                ref: firstOfficialGroup.ref,
            },
            firstCurrentPerson && {
                label: "現役メンバーから探す",
                value: firstCurrentPerson.label,
                detail: firstCurrentPerson.meta,
                ref: firstCurrentPerson.ref,
            },
            firstTrainee && {
                label: "研修生から探す",
                value: firstTrainee.label,
                detail: firstTrainee.meta,
                ref: firstTrainee.ref,
            },
            firstOg && {
                label: "OGから探す",
                value: firstOg.label,
                detail: firstOg.meta,
                ref: firstOg.ref,
            },
        ]),
        relations: buildRelations(nodes),
        caption: "グループも、ひとも、同じ入口に立つ。遠い関係も奥に残る。",
        scrollableRelations: ["subjects"],
    };
};

const buildRelations = (nodes: ExploreNode[]): ExploreRelationSummary[] => {
    const labels: Record<Exclude<ExploreRelation, "focus" | "history">, string> = {
        subjects: "人物・グループ",
        alumni: "人物・グループ",
        artists: "アーティスト",
        albums: "アルバム",
        songs: "楽曲",
        events: "イベント",
        performances: "公演",
        creators: "作家",
        venues: "会場",
        setlist: "セットリスト",
    };
    return (Object.keys(labels) as Array<keyof typeof labels>)
        .map((relation) => ({
            relation,
            label: labels[relation],
            count: nodes.filter((node) => node.relation === relation).length,
        }))
        .filter((item) => item.count > 0);
};

const loadGroupScene = async (
    db: SetlistSearchDb,
    groupId: number,
): Promise<ExploreScene> => {
    const [detail, members, events, setlists, artists, albums, stages] = await Promise.all([
        db.getGroupDetail(groupId),
        db.getGroupMembers(groupId),
        db.getGroupEvents(groupId),
        db.getGroupSetlists(groupId, 200),
        db.getGroupArtists?.(groupId, 200) ?? Promise.resolve([]),
        db.getGroupAlbums?.(groupId, 200) ?? Promise.resolve([]),
        db.getGroupStages?.(groupId) ?? Promise.resolve([]),
    ]);
    if (!detail) throw new Error("グループが見つかりません。");
    const directArtists = artists.filter((artist) => artist.groupId === groupId);
    const catalogs = await getArtistCatalogs(
        db,
        directArtists.map((artist) => artist.artistId),
    );
    const catalogRows = directArtists.flatMap(
        (artist) => catalogs.get(artist.artistId)?.songs ?? [],
    );
    const catalogSongNodes = catalogRows.length > 0
        ? songNodesFromCatalog(catalogRows)
        : songNodesFromRows(setlists, Number.MAX_SAFE_INTEGER);
    const artistSubjectNodes = artists
        .map(subjectNodeFromArtistProfile)
        .filter((node) => node.kind !== "artist");
    const albumNodes = albums.map((album, index) => albumNode(album, index === 0));
    const focus = makeFocusNode(
        { kind: "group", id: groupId },
        detail.groupName,
        "グループ",
        detail.disbandDate
            ? `${formatDate(detail.formationDate ?? detail.debutDate)}結成〜${formatDate(detail.disbandDate)}活動終了`
            : `${formatDate(detail.formationDate ?? detail.debutDate)}結成・活動中`,
    );
    const currentMembers = members.filter((member) =>
        isCurrentMembership(member, detail.groupType, detail.disbandDate),
    );
    const visibleMembers = [
        ...currentMembers,
        ...members.filter(
            (member) => !isCurrentMembership(member, detail.groupType, detail.disbandDate),
        ),
    ];
    const formerMembers = visibleMembers.filter(
        (member) => !isCurrentMembership(member, detail.groupType, detail.disbandDate),
    );
    const longestCurrent = [...currentMembers].sort(
        (left, right) =>
            membershipDurationDays(right, detail.disbandDate) -
            membershipDurationDays(left, detail.disbandDate),
    )[0];
    const longestFormer = [...formerMembers].sort(
        (left, right) =>
            membershipDurationDays(right, detail.disbandDate) -
            membershipDurationDays(left, detail.disbandDate),
    )[0];
    const topSongNode = catalogSongNodes[0];
    const latestEvent = [...events].sort((left, right) =>
        (right.latestDate ?? "").localeCompare(left.latestDate ?? ""),
    )[0];
    const nodes = dedupeNodes(focus, [
        ...visibleMembers.map((membership) =>
            membershipNode(membership, detail.groupType, detail.disbandDate),
        ),
        ...artistSubjectNodes,
        ...albumNodes,
        ...catalogSongNodes,
        ...stages.map((stage) => performanceNode(stage)),
        ...events.map(eventNode),
    ]);
    return {
        focus,
        mode: "subject",
        nodes,
        metrics: [
            {
                label: "歴代メンバー",
                value: `${formatCount(detail.totalMembers)}人`,
                description: "このグループに在籍した人物の総数",
            },
            {
                label: "現在のメンバー",
                value: `${formatCount(currentMembers.length)}人`,
                description: "現在も在籍している人物の数",
            },
            {
                label: "登録楽曲",
                value: `${formatCount(catalogSongNodes.length)}曲`,
                description: "楽曲タブで全曲を整列表示できます",
            },
        ],
        cardFacts: presentCardFacts([
            longestCurrent && {
                label: "現役で最も在籍が長い人",
                value: longestCurrent.personName,
                detail: `${formatDate(longestCurrent.joinDate)}から在籍`,
                ref: { kind: "person", id: longestCurrent.personId },
            },
            longestFormer && {
                label: "OGで最も在籍が長かった人",
                value: longestFormer.personName,
                detail: formatTenure(membershipDurationDays(longestFormer, detail.disbandDate)),
                ref: { kind: "person", id: longestFormer.personId },
            },
            topSongNode && {
                label: "最も多く歌われた楽曲",
                value: topSongNode.label,
                detail: topSongNode.meta,
                ref: topSongNode.ref,
            },
            latestEvent && {
                label: "直近のイベント",
                value: latestEvent.eventName,
                detail: formatDate(latestEvent.latestDate ?? latestEvent.earliestDate),
                ref: { kind: "event", id: latestEvent.eventId },
            },
        ]),
        relations: buildRelations(nodes),
        caption: "ひと、曲、出来事。ひとつの名前へ集まる。",
        scrollableRelations: ["albums", "songs"],
        geographyRows: stages.flatMap((stage) =>
            stage.prefectureName
                ? [{
                      prefectureName: stage.prefectureName,
                      tags: parseTags(stage.eventTagsJson),
                  }]
                : [],
        ),
    };
};

const loadPersonScene = async (
    db: SetlistSearchDb,
    personId: number,
): Promise<ExploreScene> => {
    const songDataPromise = db.getMemberSongHistory
        ? db.getMemberSongHistory(personId).then((history) => ({ history, setlists: null }))
        : db.getMemberSetlists(personId).then((setlists) => ({ history: null, setlists }));
    const [detail, memberships, events, songData, profile, artists, stages] = await Promise.all([
        db.getMemberDetail(personId),
        db.getMemberGroups(personId, 40),
        db.getMemberEvents(personId),
        songDataPromise,
        db.getMemberProfile?.(personId) ?? Promise.resolve(null),
        db.getMemberArtists?.(personId, 200) ?? Promise.resolve([]),
        db.getMemberStages?.(personId) ?? Promise.resolve([]),
    ]);
    if (!detail) throw new Error("人物が見つかりません。");
    const performedSongNodes = songData.history
        ? songNodesFromHistory(songData.history)
        : songNodesFromRows(songData.setlists ?? [], Number.MAX_SAFE_INTEGER);
    const focusCohort = detail.memberStatus === "helloOg"
        ? "og"
        : detail.memberStatus === "trainee"
          ? "trainee"
          : "current";
    const focus = makeFocusNode(
        { kind: "person", id: personId },
        detail.personName,
        focusCohort === "og"
            ? "人物・OG"
            : focusCohort === "trainee"
              ? "人物・研修生"
              : "人物・現役メンバー",
        [
            detail.birthday ? `${formatDate(detail.birthday)}生まれ` : null,
            detail.birthPlaceText ?? detail.prefectureName,
        ].filter(Boolean).join("・") || "ハロー！プロジェクト",
    );
    focus.cohort = focusCohort;
    const orderedMemberships = [...memberships].sort(
        (left, right) =>
            Number(
                isCurrentMembership(right, right.groupType, right.groupDisbandDate),
            ) -
                Number(
                    isCurrentMembership(left, left.groupType, left.groupDisbandDate),
                ) ||
            groupTypeStrength(right.groupType) - groupTypeStrength(left.groupType) ||
            membershipDurationDays(right, right.groupDisbandDate) -
                membershipDurationDays(left, left.groupDisbandDate),
    );
    const focusColor = pickLatestMemberColor(
        orderedMemberships.flatMap((membership) => membership.memberColors ?? []),
    );
    focus.accent = safeAccent(focusColor?.colorCode);
    focus.colorName = focusColor?.colorName ?? null;
    const releaseBelongsToPerson = (artist: ArtistProfileRow, date: string | null): boolean => {
        if (artist.personId === personId) return true;
        if (!artist.groupId) return false;
        return orderedMemberships.some((membership) => {
            if (membership.groupId !== artist.groupId || !date) {
                return membership.groupId === artist.groupId;
            }
            const releaseStamp = parseDateStamp(date);
            const joinStamp = parseDateStamp(membership.joinDate);
            const leaveStamp = membership.leaveDate
                ? parseDateStamp(membership.leaveDate)
                : membership.groupDisbandDate
                  ? parseDateStamp(membership.groupDisbandDate)
                  : null;
            if (releaseStamp === null || joinStamp === null) return true;
            return releaseStamp >= joinStamp && (leaveStamp === null || releaseStamp <= leaveStamp);
        });
    };
    const artistCatalogs = await getArtistCatalogs(
        db,
        artists.map((artist) => artist.artistId),
    );
    const catalogByArtist = artists.map((artist) => ({
        artist,
        ...(artistCatalogs.get(artist.artistId) ?? { songs: [], albums: [] }),
    }));
    const releaseMetaBySong = new Map<
        number,
        { scopes: Set<"direct" | "group">; artistNames: Set<string> }
    >();
    const catalogRows = catalogByArtist.flatMap(({ artist, songs }) =>
        songs.filter((song) => {
            if (!releaseBelongsToPerson(artist, song.releaseDate)) return false;
            const meta = releaseMetaBySong.get(song.songId) ?? {
                scopes: new Set<"direct" | "group">(),
                artistNames: new Set<string>(),
            };
            meta.scopes.add(artist.personId === personId ? "direct" : "group");
            meta.artistNames.add(artist.artistName);
            releaseMetaBySong.set(song.songId, meta);
            return true;
        }),
    );
    const releasedSongNodes = songNodesFromCatalog(catalogRows).map((node) => {
        const meta = node.ref?.kind === "song" ? releaseMetaBySong.get(node.ref.id) : undefined;
        const artistNames = [...(meta?.artistNames ?? [])];
        return {
            ...node,
            kicker: meta?.scopes.has("direct") ? "本人名義の楽曲" : "所属グループ名義の楽曲",
            meta: [
                node.releaseDate ? `${formatDate(node.releaseDate)}発売` : "発売日未登録",
                artistNames.join("・") || node.artistName,
            ].filter(Boolean).join("・"),
            songRelationships: ["released" as const],
            releaseScopes: [...(meta?.scopes ?? [])],
            releaseArtistNames: artistNames,
        } satisfies ExploreNode;
    });
    const songNodeByKey = new Map<string, ExploreNode>(
        releasedSongNodes.map((node) => [node.key, node]),
    );
    for (const performed of performedSongNodes) {
        const released = songNodeByKey.get(performed.key);
        if (!released) {
            songNodeByKey.set(performed.key, performed);
            continue;
        }
        songNodeByKey.set(performed.key, {
            ...released,
            weight: Math.max(released.weight, performed.weight),
            strength: Math.max(
                exploreNodeStrength(released),
                exploreNodeStrength(performed),
            ),
            magnitude: Math.max(
                exploreNodeMagnitude(released),
                exploreNodeMagnitude(performed),
            ),
            relationCount: performed.relationCount,
            statValue: performed.statValue,
            statLabel: performed.statLabel,
            performanceCount: performed.performanceCount,
            performanceEventCount: performed.performanceEventCount,
            performanceEventNames: performed.performanceEventNames,
            displayPerformerNames: performed.displayPerformerNames,
            firstPerformedDate: performed.firstPerformedDate,
            lastPerformedDate: performed.lastPerformedDate,
            songRelationships: ["performed", "released"],
            meta: `${formatCount(performed.performanceCount ?? 0)}回歌唱・${released.meta}`,
        });
    }
    const personSongNodes = [...songNodeByKey.values()];
    const releaseAlbumsById = new Map<number, ExploreNode>();
    for (const { artist, albums: artistAlbums } of catalogByArtist) {
        for (const album of artistAlbums) {
            if (!releaseBelongsToPerson(artist, album.releaseDate)) continue;
            const scope: "direct" | "group" = artist.personId === personId ? "direct" : "group";
            const existing = releaseAlbumsById.get(album.albumId);
            if (existing) {
                existing.releaseScopes = [...new Set([...(existing.releaseScopes ?? []), scope])];
                existing.releaseArtistNames = [
                    ...new Set([...(existing.releaseArtistNames ?? []), artist.artistName]),
                ];
                continue;
            }
            releaseAlbumsById.set(album.albumId, {
                ...albumNode(album),
                kicker: scope === "direct" ? "本人名義の作品" : "所属グループ名義の作品",
                releaseScopes: [scope],
                releaseArtistNames: [artist.artistName],
            });
        }
    }
    const releaseAlbumNodes = [...releaseAlbumsById.values()].sort((left, right) =>
        (right.releaseDate ?? "").localeCompare(left.releaseDate ?? ""),
    );
    const groupNodes: ExploreNode[] = orderedMemberships.map((membership) => {
        const current = isCurrentMembership(
            membership,
            membership.groupType,
            membership.groupDisbandDate,
        );
        const latestColor = pickLatestMemberColor(membership.memberColors ?? []);
        const colorText = memberColorText(latestColor);
        const membershipPeriod = current
            ? `${formatDate(membership.joinDate)}加入・現在も在籍`
            : `${formatDate(membership.joinDate)}加入〜${formatDate(
                  membership.leaveDate ?? membership.groupDisbandDate,
              )}卒業`;
        return {
            key: `group:${membership.groupId}`,
            kind: "group",
            ref: { kind: "group", id: membership.groupId },
            label: membership.groupName,
            kicker: current ? "現在所属するグループ" : "過去に所属したグループ",
            meta: [membershipPeriod, colorText ? `メンバーカラー ${colorText}` : null]
                .filter(Boolean)
                .join(" / "),
            relation: "subjects",
            weight: current ? 1.3 : 0.9,
            strength: clamp01(
                groupTypeStrength(membership.groupType) * 0.82 +
                    membershipStrength(
                        membership,
                        membership.groupType,
                        membership.groupDisbandDate,
                    ) *
                        0.18,
            ),
            magnitude: groupTypeMagnitude(membership.groupType),
            primary: membership.groupType === GROUP_TYPE_HELLO_PRO_GROUP,
            startDate: membership.joinDate,
            endDate: membership.leaveDate ?? membership.groupDisbandDate,
            generation: membership.generation,
            accent: safeAccent(latestColor?.colorCode),
            colorName: colorText,
            dateLabel: membershipPeriod,
        } satisfies ExploreNode;
    });
    const sharedGroupMemberships = await Promise.all(
        orderedMemberships.map(async (membership) => ({
            focusMembership: membership,
            members: await db.getGroupMembers(membership.groupId, 200),
        })),
    );
    const memberCountByGroup = new Map(
        sharedGroupMemberships.map(({ focusMembership, members }) => [
            focusMembership.groupId,
            members.length,
        ]),
    );
    groupNodes.forEach((node) => {
        if (node.ref?.kind !== "group") return;
        const memberCount = memberCountByGroup.get(node.ref.id);
        if (memberCount === undefined) return;
        const membership = orderedMemberships.find((row) => row.groupId === node.ref!.id);
        node.relationCount = memberCount;
        node.magnitude = groupTypeMagnitude(membership?.groupType, memberCount);
        node.statValue = memberCount;
        node.statLabel = "人在籍歴";
    });
    const coMembersByPerson = new Map<number, ExploreNode>();
    const sharedRelationsByPerson = new Map<number, string[]>();
    for (const { focusMembership, members } of sharedGroupMemberships) {
        for (const member of members) {
            if (member.personId === personId) continue;
            const overlapDays = overlappingMembershipDays(focusMembership, member);
            const trainee = focusMembership.groupType === GROUP_TYPE_HELLO_PRO_TRAINEE;
            if (trainee && overlapDays <= 0) continue;
            const strength = sharedMembershipStrength(focusMembership, member, overlapDays);
            const joiningCohort = sameJoiningCohort(focusMembership, member);
            const current = isCurrentMembership(
                member,
                focusMembership.groupType,
                focusMembership.groupDisbandDate,
            );
            const cohortLabel = joiningCohort
                ? trainee
                    ? "研修生同期"
                    : "正規グループ加入同期"
                : null;
            const relationDetail = [
                focusMembership.groupName,
                cohortLabel,
                formatSharedTenure(overlapDays),
            ].filter(Boolean).join("・");
            const relationDetails = sharedRelationsByPerson.get(member.personId) ?? [];
            relationDetails.push(relationDetail);
            sharedRelationsByPerson.set(member.personId, relationDetails);
            const candidate: ExploreNode = {
                key: `person:${member.personId}`,
                kind: "person",
                ref: { kind: "person", id: member.personId },
                label: member.personName,
                kicker: "共通するグループ",
                meta: relationDetail,
                relation: "subjects",
                weight: 0.58 + strength * 0.78,
                strength,
                magnitude: membershipMagnitude(member, focusMembership.groupDisbandDate),
                relationCount: 1,
                statValue: 1,
                statLabel: "共通所属",
                relatedTo: `group:${focusMembership.groupId}`,
                cohort: current ? (trainee ? "trainee" : "current") : "og",
            };
            const existing = coMembersByPerson.get(member.personId);
            if (!existing) {
                coMembersByPerson.set(member.personId, candidate);
                continue;
            }
            const candidateIsStronger =
                exploreNodeStrength(candidate) > exploreNodeStrength(existing);
            existing.relationCount = (existing.relationCount ?? 1) + 1;
            existing.statValue = existing.relationCount;
            existing.statLabel = "共通所属";
            existing.strength = Math.max(
                exploreNodeStrength(existing),
                exploreNodeStrength(candidate),
            );
            existing.magnitude = Math.max(
                exploreNodeMagnitude(existing),
                exploreNodeMagnitude(candidate),
            );
            if (candidateIsStronger) {
                existing.kicker = candidate.kicker;
                existing.meta = candidate.meta;
                existing.relation = candidate.relation;
                existing.weight = candidate.weight;
                existing.relatedTo = candidate.relatedTo;
                existing.cohort = candidate.cohort;
            }
        }
    }
    for (const [personId, node] of coMembersByPerson) {
        const details = sharedRelationsByPerson.get(personId) ?? [];
        node.meta = [...new Set(details)].join(" / ") || "共通するグループ";
    }
    const coMemberNodes = [...coMembersByPerson.values()]
        .sort(
            (left, right) =>
                exploreNodeStrength(right) - exploreNodeStrength(left) ||
                exploreNodeMagnitude(right) - exploreNodeMagnitude(left) ||
                left.label.localeCompare(right.label, "ja"),
        );
    const strongestPerson = coMemberNodes[0];
    const topSongNode = performedSongNodes[0];
    const latestReleaseNode = releaseAlbumNodes[0] ?? releasedSongNodes[0];
    const strongestGroup = [...orderedMemberships].sort(
        (left, right) =>
            groupTypeStrength(right.groupType) - groupTypeStrength(left.groupType) ||
            membershipDurationDays(right, right.groupDisbandDate) -
                membershipDurationDays(left, left.groupDisbandDate),
    )[0];
    const profileValue = profile?.nickname || profile?.hobby || profile?.specialSkill;
    const profileDetail = profile?.nickname
        ? profile.hobby || profile.specialSkill || profile.motto || "プロフィールから"
        : profile?.specialSkill || profile?.motto || "プロフィールから";
    const nodes = dedupeNodes(focus, [
        ...groupNodes,
        ...coMemberNodes,
        ...releaseAlbumNodes,
        ...personSongNodes,
        ...stages.map((stage) => performanceNode(stage)),
        ...events.map(eventNode),
    ]);
    return {
        focus,
        mode: "subject",
        nodes,
        metrics: [
            {
                label: "歌った楽曲",
                value: `${formatCount(performedSongNodes.length)}曲`,
                description: "セットリストで本人の歌唱を確認できた楽曲",
            },
            {
                label: "リリース作品",
                value: `${formatCount(releaseAlbumNodes.length)}作`,
                description: "本人名義と在籍期間中のグループ名義の作品",
            },
            {
                label: "所属したグループ",
                value: `${formatCount(memberships.length)}組`,
                description: "正規グループ・研修生・各ユニットを含みます",
            },
        ],
        cardFacts: presentCardFacts([
            strongestPerson && {
                label: "在籍の重なりが最も強い人",
                value: strongestPerson.label,
                detail: strongestPerson.meta,
                ref: strongestPerson.ref,
            },
            topSongNode && {
                label: "最も多く歌った楽曲",
                value: topSongNode.label,
                detail: topSongNode.meta,
                ref: topSongNode.ref,
            },
            latestReleaseNode && {
                label: "新しいリリース作品",
                value: latestReleaseNode.label,
                detail: latestReleaseNode.meta,
                ref: latestReleaseNode.ref,
            },
            strongestGroup && {
                label: "最も関係が強いグループ",
                value: strongestGroup.groupName,
                detail: strongestGroup.leaveDate
                    ? `${formatDate(strongestGroup.joinDate)}加入〜${formatDate(strongestGroup.leaveDate)}卒業`
                    : `${formatDate(strongestGroup.joinDate)}加入・現在も在籍`,
                ref: { kind: "group", id: strongestGroup.groupId },
            },
            profileValue
                ? {
                      label: profile?.nickname ? "愛称" : "プロフィールから",
                      value: profileValue,
                      detail: profileDetail,
                      ref: null,
                  }
                : null,
        ]),
        relations: buildRelations(nodes),
        caption: "歌った履歴と、名義で発表した作品。同じ人物から別々に辿る。",
        scrollableRelations: ["albums", "songs"],
        geographyRows: stages.flatMap((stage) =>
            stage.prefectureName
                ? [{
                      prefectureName: stage.prefectureName,
                      tags: parseTags(stage.eventTagsJson),
                  }]
                : [],
        ),
    };
};

const loadSongScene = async (
    db: SetlistSearchDb,
    songId: number,
): Promise<ExploreScene> => {
    const detailPromise = db.getSongDetail(songId);
    const artistPromise = detailPromise.then((detail) =>
        detail ? db.getArtistDetail(detail.artistId) : null,
    );
    const [detail, setlists, performerCounts, percentile, versions, albums, artist] = await Promise.all([
        detailPromise,
        db.getSongSetlists(songId),
        db.getSongPerformerCounts?.(songId) ?? Promise.resolve([]),
        db.getSongTopPercentiles?.(songId) ?? Promise.resolve(null),
        db.getSongVersions(songId),
        db.getAlbumsBySong?.(songId) ?? Promise.resolve([]),
        artistPromise,
    ]);
    if (!detail) throw new Error("楽曲が見つかりません。");
    const focus = makeFocusNode(
        { kind: "song", id: songId },
        detail.songName,
        "楽曲",
        detail.artistName,
    );
    const artistIdentityNode = artist
        ? subjectNodeFromArtistDetail(artist)
        : unresolvedArtistSignal(detail.artistId, detail.artistName, {
              meta: "この楽曲の登録アーティスト",
              relationCount: detail.totalPerformances,
              primary: true,
          });
    const albumNodes = albums.map((album, index) => albumNode(album, index === 0));
    const subjectNodes: ExploreNode[] = [];
    if (artist?.groupId) {
        subjectNodes.push({
            key: `group:${artist.groupId}`,
            kind: "group",
            ref: { kind: "group", id: artist.groupId },
            label: artist.groupName || artist.artistName,
            kicker: "オリジナル歌手",
            meta: "グループ",
            relation: "subjects",
            weight: 1.4,
            strength: 0.98,
            magnitude: 0.92,
            relationCount: Math.max(1, detail.totalPerformances),
            statValue: detail.totalPerformances,
            statLabel: "回歌唱",
            primary: true,
        });
    } else if (artist?.personId) {
        subjectNodes.push({
            key: `person:${artist.personId}`,
            kind: "person",
            ref: { kind: "person", id: artist.personId },
            label: artist.personName || artist.artistName,
            kicker: "オリジナル歌手",
            meta: "人物",
            relation: "subjects",
            weight: 1.4,
            strength: 0.98,
            magnitude: 0.78,
            relationCount: Math.max(1, detail.totalPerformances),
            statValue: detail.totalPerformances,
            statLabel: "回歌唱",
        });
    }
    for (const performer of performerCounts) {
        const personId = performer.personId ?? undefined;
        const groupId = performer.groupId ?? undefined;
        const key = personId
            ? `person:${personId}`
            : groupId
              ? `group:${groupId}`
              : `signal:performer:${performer.performerType}:${performer.performerName}`;
        subjectNodes.push({
            key,
            kind: personId ? "person" : groupId ? "group" : "signal",
            ref: personId
                ? { kind: "person", id: personId }
                : groupId
                  ? { kind: "group", id: groupId }
                  : null,
            label: performer.performerName,
            kicker: personId
                ? "この曲を歌った人物"
                : groupId
                  ? "この曲を歌ったグループ"
                  : "セットリスト上の歌唱表記",
            meta: personId || groupId
                ? `${formatCount(performer.count)}回`
                : `${formatCount(performer.count)}回・ID未登録の記録表記`,
            relation: "subjects",
            weight: Math.min(1.5, 0.8 + Math.log2(performer.count + 1) / 7),
            strength: clamp01(0.5 + Math.log2(performer.count + 1) / 10),
            magnitude: clamp01(0.22 + Math.log2(performer.count + 1) / 8),
            relationCount: performer.count,
            statValue: performer.count,
            statLabel: personId || groupId ? "回歌唱" : "回表記",
            isPerformer: true,
        });
    }
    const creatorNodes = creatorNodesFromVersions(versions);
    const eventMap = new Map<number, { row: SetlistDetail; count: number }>();
    for (const row of setlists) {
        const event = eventMap.get(row.eventId);
        if (event) event.count += 1;
        else eventMap.set(row.eventId, { row, count: 1 });
    }
    const maxEventCount = Math.max(1, ...[...eventMap.values()].map((item) => item.count));
    const eventNodes: ExploreNode[] = [...eventMap.values()]
        .sort((left, right) => right.count - left.count)
        .map(({ row, count }) => ({
        key: `event:${row.eventId}`,
        kind: "event",
        ref: { kind: "event", id: row.eventId },
        label: row.eventName,
        kicker: "この曲が歌われたイベント",
        meta: `${formatCount(count)}回・直近${formatDate(row.date)}・${row.venueName}`,
        relation: "events",
        weight: 1,
        strength: 0.42 + (count / maxEventCount) * 0.5,
        magnitude: 0.2 + (count / maxEventCount) * 0.68,
        relationCount: count,
        statValue: count,
        statLabel: "回歌唱",
        dateLabel: `直近${formatDate(row.date)}`,
        tags: parseTags(row.eventTagsJson),
        }));
    const stageOccurrences = new Map<number, { row: SetlistDetail; count: number }>();
    for (const row of setlists) {
        const current = stageOccurrences.get(row.stageId);
        if (current) current.count += 1;
        else stageOccurrences.set(row.stageId, { row, count: 1 });
    }
    const performanceNodes = [...stageOccurrences.values()]
        .sort((left, right) => right.row.date.localeCompare(left.row.date) || right.row.stageId - left.row.stageId)
        .map(({ row, count }) => performanceNode({
            stageId: row.stageId,
            eventId: row.eventId,
            eventName: row.eventName,
            venueId: row.venueId,
            venueName: row.venueName,
            prefectureName: row.prefectureName,
            date: row.date,
            startTime: row.startTime,
            totalPerformances: count,
            eventTagsJson: row.eventTagsJson,
        }, { occurrenceCount: count }));
    const tableNodes = [
        artistIdentityNode,
        ...albumNodes,
        ...subjectNodes,
        ...creatorNodes,
        ...performanceNodes,
        ...eventNodes,
    ];
    const nodes = dedupeNodes(focus, tableNodes);
    const primaryCreator = creatorNodes[0];
    const mostFrequentEvent = eventNodes[0];
    return {
        focus,
        mode: "song",
        nodes,
        tableNodes: [focus, ...tableNodes],
        metrics: [
            {
                label: "歌われた回数",
                value: `${formatCount(detail.totalPerformances)}回`,
                description: "登録セットリスト上の歌唱回数",
            },
            {
                label: "登場したイベント",
                value: `${formatCount(detail.totalEvents)}件`,
                description: "この曲が一度以上歌われたイベント数",
            },
            {
                label: "歌唱回数順位",
                value: percentile ? `第${formatCount(percentile.performanceRank)}位` : "集計なし",
                description: percentile
                    ? `全${formatCount(percentile.totalSongs)}曲中の順位`
                    : "全登録楽曲との比較は集計中",
            },
        ],
        cardFacts: presentCardFacts([
            {
                label: "オリジナル歌手",
                value: artistIdentityNode.label,
                detail: artistIdentityNode.meta,
                ref: artistIdentityNode.ref,
            },
            albumNodes[0] && {
                label: "収録作品",
                value: albumNodes[0].label,
                detail: albumNodes[0].meta,
                ref: albumNodes[0].ref,
            },
            primaryCreator && {
                label: "この曲を作った作家",
                value: primaryCreator.label,
                detail: primaryCreator.meta,
                ref: primaryCreator.ref,
            },
            mostFrequentEvent && {
                label: "最も多く登場したイベント",
                value: mostFrequentEvent.label,
                detail: mostFrequentEvent.meta,
                ref: mostFrequentEvent.ref,
            },
        ]),
        relations: buildRelations(nodes),
        caption: "一曲から、歌った主体と鳴った時間へ。",
        scrollableRelations: ["albums", "performances", "events"],
    };
};

const loadArtistScene = async (
    db: SetlistSearchDb,
    artistId: number,
): Promise<ExploreScene> => {
    const [detail, songs, albums] = await Promise.all([
        db.getArtistDetail(artistId),
        db.getArtistSongs(artistId),
        db.getArtistAlbums(artistId),
    ]);
    if (!detail) throw new Error("アーティストが見つかりません。");

    const focus = makeFocusNode(
        { kind: "artist", id: artistId },
        detail.artistName,
        "アーティスト名義",
        `${formatCount(detail.totalSongs)}曲・${formatCount(detail.totalAlbums)}作品`,
    );
    const subjectNodes: ExploreNode[] = [];
    if (detail.personId) {
        subjectNodes.push({
            key: `person:${detail.personId}`,
            kind: "person",
            ref: { kind: "person", id: detail.personId },
            label: detail.personName || detail.artistName,
            kicker: "この名義に紐づく人物",
            meta: "人物として関係を見る",
            relation: "subjects",
            weight: 1.34,
            strength: 0.98,
            magnitude: 0.8,
            relationCount: Math.max(1, detail.totalSongs),
            statValue: detail.totalSongs,
            statLabel: "曲",
        });
    }
    if (detail.groupId) {
        subjectNodes.push({
            key: `group:${detail.groupId}`,
            kind: "group",
            ref: { kind: "group", id: detail.groupId },
            label: detail.groupName || detail.artistName,
            kicker: "この名義に紐づくグループ",
            meta: "グループとして関係を見る",
            relation: "subjects",
            weight: 1.4,
            strength: 0.98,
            magnitude: 0.9,
            relationCount: Math.max(1, detail.totalSongs),
            statValue: detail.totalSongs,
            statLabel: "曲",
            primary: true,
        });
    }
    const songNodes = songNodesFromCatalog(songs);
    const albumNodes = albums.map((album, index) => albumNode(album, index === 0));
    const latestSong = [...songNodes].sort((left, right) =>
        (right.releaseDate ?? "").localeCompare(left.releaseDate ?? ""),
    )[0];
    const nodes = dedupeNodes(focus, [...subjectNodes, ...albumNodes, ...songNodes]);

    return {
        focus,
        mode: "artist",
        nodes,
        metrics: [
            {
                label: "登録楽曲",
                value: `${formatCount(detail.totalSongs)}曲`,
                description: "このアーティスト名義に紐づく楽曲",
            },
            {
                label: "収録作品",
                value: `${formatCount(detail.totalAlbums)}作品`,
                description: "シングル・アルバムなどの登録作品",
            },
            {
                label: "登録された歌唱",
                value: `${formatCount(detail.totalPerformances)}回`,
                description: "セットリスト上の歌唱回数",
            },
        ],
        cardFacts: presentCardFacts([
            subjectNodes[0] && {
                label: subjectNodes[0].kind === "group" ? "紐づくグループ" : "紐づく人物",
                value: subjectNodes[0].label,
                detail: subjectNodes[0].meta,
                ref: subjectNodes[0].ref,
            },
            songNodes[0] && {
                label: "最も多く歌われた楽曲",
                value: songNodes[0].label,
                detail: songNodes[0].meta,
                ref: songNodes[0].ref,
            },
            albumNodes[0] && {
                label: "収録作品から見る",
                value: albumNodes[0].label,
                detail: albumNodes[0].meta,
                ref: albumNodes[0].ref,
            },
            latestSong && {
                label: "発売日の新しい楽曲",
                value: latestSong.label,
                detail: latestSong.meta,
                ref: latestSong.ref,
            },
        ]),
        relations: buildRelations(nodes),
        caption: "名義から、人物・グループ、楽曲、収録作品へ。",
        scrollableRelations: ["albums", "songs"],
    };
};

const loadAlbumScene = async (
    db: SetlistSearchDb,
    albumId: number,
): Promise<ExploreScene> => {
    const [detail, tracks] = await Promise.all([
        db.getAlbumDetail(albumId),
        db.getAlbumTracks(albumId),
    ]);
    if (!detail) throw new Error("アルバムが見つかりません。");

    const focus = makeFocusNode(
        { kind: "album", id: albumId },
        detail.albumName,
        categoryLabel(detail.category),
        `${formatDate(detail.releaseDate)}発売・${formatCount(detail.trackCount)}曲`,
    );
    const primaryArtist = await db.getArtistDetail(detail.artistId);
    const primaryArtistNode = primaryArtist
        ? subjectNodeFromArtistDetail(primaryArtist)
        : unresolvedArtistSignal(detail.artistId, detail.artistName, {
              meta: "この作品の登録アーティスト",
              relationCount: detail.trackCount,
              primary: true,
          });
    const songNodes = songNodesFromAlbumTracks(tracks);
    const nodes = dedupeNodes(focus, [primaryArtistNode, ...songNodes]);

    return {
        focus,
        mode: "album",
        nodes,
        metrics: [
            {
                label: "収録曲",
                value: `${formatCount(detail.trackCount)}曲`,
                description: "この作品に登録されているトラック数",
            },
            {
                label: "発売日",
                value: formatDate(detail.releaseDate),
                description: "登録されている発売日",
            },
            {
                label: "作品区分",
                value: categoryLabel(detail.category),
                description: "シングル・アルバムなどの分類",
            },
        ],
        cardFacts: presentCardFacts([
            {
                label: "アーティスト名義",
                value: primaryArtistNode.label,
                detail: primaryArtistNode.meta,
                ref: primaryArtistNode.ref,
            },
            songNodes[0] && {
                label: "1曲目",
                value: songNodes[0].label,
                detail: songNodes[0].meta,
                ref: songNodes[0].ref,
            },
            songNodes[1] && {
                label: "次の収録曲",
                value: songNodes[1].label,
                detail: songNodes[1].meta,
                ref: songNodes[1].ref,
            },
        ]),
        relations: buildRelations(nodes),
        caption: "一枚の作品から、名義と曲順をそのまま辿る。",
        scrollableRelations: ["subjects", "songs"],
    };
};

const loadCreatorScene = async (
    db: SetlistSearchDb,
    creatorId: number,
): Promise<ExploreScene> => {
    const [detail, lyricistSongs, composerSongs, arrangerSongs] = await Promise.all([
        db.getCreatorDetail(creatorId),
        db.getCreatorSongsByRole(creatorId, "lyricist"),
        db.getCreatorSongsByRole(creatorId, "composer"),
        db.getCreatorSongsByRole(creatorId, "arranger"),
    ]);
    if (!detail) throw new Error("作家が見つかりません。");

    const works = new Map<number, { row: CreatorSongRow; roles: Set<CreatorRole> }>();
    const addWorks = (rows: CreatorSongRow[], role: CreatorRole) => {
        for (const row of rows) {
            const current = works.get(row.songId) ?? {
                row,
                roles: new Set<CreatorRole>(),
            };
            current.roles.add(role);
            if (row.totalPerformances > current.row.totalPerformances) current.row = row;
            works.set(row.songId, current);
        }
    };
    addWorks(lyricistSongs, "lyricist");
    addWorks(composerSongs, "composer");
    addWorks(arrangerSongs, "arranger");

    const focus = makeFocusNode(
        { kind: "creator", id: creatorId },
        detail.creatorName,
        "作家",
        [
            lyricistSongs.length > 0 ? `作詞${formatCount(lyricistSongs.length)}曲` : null,
            composerSongs.length > 0 ? `作曲${formatCount(composerSongs.length)}曲` : null,
            arrangerSongs.length > 0 ? `編曲${formatCount(arrangerSongs.length)}曲` : null,
        ]
            .filter(Boolean)
            .join("・") || "制作楽曲を集計中",
    );
    const orderedWorks = [...works.values()].sort(
        (left, right) =>
            right.row.totalPerformances - left.row.totalPerformances ||
            (right.row.lastPerformedDate ?? "").localeCompare(left.row.lastPerformedDate ?? "") ||
            left.row.songName.localeCompare(right.row.songName, "ja"),
    );
    const maxPerformances = Math.max(1, orderedWorks[0]?.row.totalPerformances ?? 1);
    const songNodes: ExploreNode[] = orderedWorks.map(({ row, roles }) => {
        const relativeCount = Math.log2(row.totalPerformances + 1) /
            Math.log2(maxPerformances + 1);
        return {
            key: `song:${row.songId}`,
            kind: "song",
            ref: { kind: "song", id: row.songId },
            label: row.songName,
            kicker: [...roles].map((role) => creatorRoleLabel[role]).join("・"),
            meta: `${row.artistName}・${formatCount(row.totalPerformances)}回歌唱`,
            relation: "songs",
            weight: 0.86 + relativeCount * 0.84,
            strength: clamp01(0.58 + roles.size * 0.08 + relativeCount * 0.22),
            magnitude: clamp01(0.24 + relativeCount * 0.68),
            relationCount: Math.max(1, row.totalPerformances),
            statValue: row.totalPerformances,
            statLabel: "回歌唱",
            artistName: row.artistName,
            artistId: row.artistId,
            creatorRoles: [...roles],
        } satisfies ExploreNode;
    });
    const subjectNodes: ExploreNode[] = [];
    if (detail.personId) {
        subjectNodes.push({
            key: `person:${detail.personId}`,
            kind: "person",
            ref: { kind: "person", id: detail.personId },
            label: detail.personName || detail.creatorName,
            kicker: "人物として見る",
            meta: "この作家名に紐づく人物",
            relation: "subjects",
            weight: 1.25,
            strength: 0.98,
            magnitude: 0.78,
            relationCount: Math.max(1, works.size),
            statValue: works.size,
            statLabel: "曲制作",
        });
    }
    if (detail.groupId) {
        subjectNodes.push({
            key: `group:${detail.groupId}`,
            kind: "group",
            ref: { kind: "group", id: detail.groupId },
            label: detail.groupName || detail.creatorName,
            kicker: "グループとして見る",
            meta: "この作家名に紐づくグループ",
            relation: "subjects",
            weight: 1.3,
            strength: 0.98,
            magnitude: 0.88,
            relationCount: Math.max(1, works.size),
            statValue: works.size,
            statLabel: "曲制作",
            primary: true,
        });
    }
    const nodes = dedupeNodes(focus, [...subjectNodes, ...songNodes]);
    const latestWork = [...orderedWorks].sort((left, right) =>
        (right.row.lastPerformedDate ?? "").localeCompare(left.row.lastPerformedDate ?? ""),
    )[0];
    const multipleRoleWorks = orderedWorks.filter((work) => work.roles.size > 1).length;
    return {
        focus,
        mode: "creator",
        nodes,
        metrics: [
            {
                label: "作詞した楽曲",
                value: `${formatCount(lyricistSongs.length)}曲`,
                description: "作詞者として登録されている楽曲数",
            },
            {
                label: "作曲した楽曲",
                value: `${formatCount(composerSongs.length)}曲`,
                description: "作曲者として登録されている楽曲数",
            },
            {
                label: "編曲した楽曲",
                value: `${formatCount(arrangerSongs.length)}曲`,
                description: "編曲者として登録されている楽曲数",
            },
        ],
        cardFacts: presentCardFacts([
            subjectNodes[0] && {
                label: subjectNodes[0].kind === "group" ? "紐づくグループ" : "紐づく人物",
                value: subjectNodes[0].label,
                detail: subjectNodes[0].meta,
                ref: subjectNodes[0].ref,
            },
            songNodes[0] && {
                label: "最も多く歌われた制作曲",
                value: songNodes[0].label,
                detail: songNodes[0].meta,
                ref: songNodes[0].ref,
            },
            latestWork && {
                label: "直近で歌われた制作曲",
                value: latestWork.row.songName,
                detail: latestWork.row.lastPerformedDate
                    ? `${formatDate(latestWork.row.lastPerformedDate)}・${latestWork.row.artistName}`
                    : latestWork.row.artistName,
                ref: { kind: "song", id: latestWork.row.songId },
            },
            multipleRoleWorks > 0
                ? {
                      label: "複数の役割を担当した曲",
                      value: `${formatCount(multipleRoleWorks)}曲`,
                      detail: "作詞・作曲・編曲のうち複数を担当",
                      ref: null,
                  }
                : null,
        ]),
        relations: buildRelations(nodes),
        caption: "作詞、作曲、編曲。作家から制作曲と人物の実体へ辿る。",
        scrollableRelations: ["songs"],
    };
};

const loadEventScene = async (
    db: SetlistSearchDb,
    eventId: number,
): Promise<ExploreScene> => {
    const [detail, stages, performers, trends] = await Promise.all([
        db.getEventDetail(eventId),
        db.getEventStages(eventId),
        db.getEventPerformers(eventId),
        db.getEventSongPerformanceTrends?.(eventId) ?? Promise.resolve([]),
    ]);
    if (!detail) throw new Error("イベントが見つかりません。");
    const representativeStage = stages.find(
        (stage) => !stage.cancelled && stage.totalPerformances > 0,
    );
    const performanceChoices = stages
        .filter((stage) => !stage.cancelled && stage.totalPerformances > 0)
        .map(performanceChoice);
    const [setlist, groupMemberNodes] = await Promise.all([
        representativeStage
            ? db.getStageSetlists(representativeStage.stageId)
            : Promise.resolve([]),
        groupPerformerMemberNodes(db, performers, detail.firstDate, detail.lastDate),
    ]);
    const focus = makeFocusNode(
        { kind: "event", id: eventId },
        detail.eventName,
        "イベント",
        formatDateRange(detail.firstDate, detail.lastDate),
    );
    const maxSongPerformanceCount = Math.max(
        1,
        ...trends.map((song) => song.performanceCount),
    );
    const songNodes: ExploreNode[] = trends.map((song) => ({
        key: `song:${song.songId}`,
        kind: "song",
        ref: { kind: "song", id: song.songId },
        label: song.songName,
        kicker: "イベントで歌われた楽曲",
        meta: `${formatCount(song.performanceCount)}回歌唱・${formatCount(song.performedStageCount)}公演`,
        relation: "songs",
        weight: Math.min(1.6, 0.8 + Math.log2(song.performanceCount + 1) / 6),
        strength: 0.44 + (song.performanceCount / maxSongPerformanceCount) * 0.5,
        magnitude: 0.22 + (song.performanceCount / maxSongPerformanceCount) * 0.7,
        relationCount: song.performanceCount,
        statValue: song.performanceCount,
        statLabel: "回歌唱",
        artistName: song.artistName,
    }));
    const entryNodes = setlist.map(entryNode);
    const performerNodeList = performerNodes(performers, Number.MAX_SAFE_INTEGER);
    const performanceNodes = stages
        .filter((stage) => !stage.cancelled)
        .map((stage) => performanceNode(stage));
    const openingSong = [...setlist]
        .filter((row) => row.songId > 0)
        .sort((left, right) => left.musicOrder - right.musicOrder)[0];
    const nodes = dedupeNodes(focus, [
        ...performerNodeList,
        ...groupMemberNodes,
        ...songNodes,
        ...performanceNodes,
        ...entryNodes,
    ]);
    return {
        focus,
        mode: "event",
        nodes,
        metrics: [
            {
                label: "開催公演",
                value: `${formatCount(detail.totalStages)}公演`,
                description: "このイベントに含まれる公演数",
            },
            {
                label: "登録された歌唱",
                value: `${formatCount(detail.totalPerformances)}回`,
                description: "各公演のセットリストにある歌唱の合計",
            },
            {
                label: "登場した楽曲",
                value: `${formatCount(trends.length)}曲`,
                description: "イベント全体で一度以上歌われた曲数",
            },
        ],
        cardFacts: presentCardFacts([
            songNodes[0] && {
                label: "最も多く歌われた楽曲",
                value: songNodes[0].label,
                detail: songNodes[0].meta,
                ref: songNodes[0].ref,
            },
            representativeStage && {
                label: "代表公演",
                value: performanceChoice(representativeStage).label,
                detail: representativeStage.venueName,
                ref: { kind: "stage", id: representativeStage.stageId },
            },
            performerNodeList[0] && {
                label: "最も多く登場する出演者",
                value: performerNodeList[0].label,
                detail: performerNodeList[0].meta,
                ref: performerNodeList[0].ref,
            },
            openingSong && {
                label: "代表公演の1曲目",
                value: openingSong.songName,
                detail: openingSong.displayPerformerName || openingSong.artistName || "セットリスト1曲目",
                ref: { kind: "song", id: openingSong.songId },
            },
        ]),
        relations: buildRelations(nodes),
        caption: "ひとつの催しが、日程、出演者、曲順へほどける。",
        setlistLabel: representativeStage
            ? `${formatDate(representativeStage.date)}・${representativeStage.venueName}`
            : null,
        performanceChoices,
        selectedPerformanceId: representativeStage?.stageId ?? null,
        scrollableRelations: ["songs", "performances"],
    };
};

const loadVenueScene = async (
    db: SetlistSearchDb,
    venueId: number,
): Promise<ExploreScene> => {
    const [detail, stages, performerCounts, percentile, groups] = await Promise.all([
        db.getVenueDetail(venueId),
        db.getVenueStages(venueId),
        db.getVenuePerformerCounts?.(venueId, 80) ?? Promise.resolve([]),
        db.getVenueTopPercentiles?.(venueId) ?? Promise.resolve(null),
        db.listGroups?.() ?? Promise.resolve([]),
    ]);
    if (!detail) throw new Error("会場が見つかりません。");

    const focus = makeFocusNode(
        { kind: "venue", id: venueId },
        detail.venueName,
        "会場",
        [detail.prefectureName, formatDateRange(detail.firstDate, detail.lastDate)]
            .filter(Boolean)
            .join("・"),
    );
    const eventMap = new Map<number, { stage: StageDetail; count: number; latestDate: string }>();
    for (const stage of stages) {
        const current = eventMap.get(stage.eventId);
        if (current) {
            current.count += 1;
            if (stage.date > current.latestDate) {
                current.stage = stage;
                current.latestDate = stage.date;
            }
        } else {
            eventMap.set(stage.eventId, { stage, count: 1, latestDate: stage.date });
        }
    }
    const maxEventCount = Math.max(1, ...[...eventMap.values()].map((event) => event.count));
    const eventNodes: ExploreNode[] = [...eventMap.values()]
        .sort((left, right) => right.count - left.count || right.latestDate.localeCompare(left.latestDate))
        .map(({ stage, count, latestDate }) => ({
            key: `event:${stage.eventId}`,
            kind: "event",
            ref: { kind: "event", id: stage.eventId },
            label: stage.eventName,
            kicker: "この会場で開催されたイベント",
            meta: `${formatCount(count)}公演・直近${formatDate(latestDate)}`,
            relation: "events",
            weight: Math.min(1.55, 0.86 + Math.log2(count + 1) / 6),
            strength: 0.46 + (count / maxEventCount) * 0.48,
            magnitude: 0.24 + (count / maxEventCount) * 0.66,
            relationCount: count,
            statValue: count,
            statLabel: "公演開催",
            dateLabel: `直近${formatDate(latestDate)}`,
            tags: parseTags(stage.eventTagsJson),
        }));
    const groupByName = new Map(groups.map((group) => [group.name, group.id]));
    const subjectNodes: ExploreNode[] = performerCounts.map((performer) => {
        const personId = performer.personId ?? undefined;
        const groupId = performer.groupId ?? (
            performer.performerType === "group"
                ? groupByName.get(performer.performerName)
                : undefined
        );
        return {
            key: personId
                ? `person:${personId}`
                : groupId
                ? `group:${groupId}`
                : `signal:venue-performer:${performer.performerType}:${performer.performerName}`,
            kind: personId ? "person" : groupId ? "group" : "signal",
            ref: personId
                ? { kind: "person", id: personId }
                : groupId
                  ? { kind: "group", id: groupId }
                  : null,
            label: performer.performerName,
            kicker: "この会場で歌った人・グループ",
            meta: `${formatCount(performer.count)}回歌唱`,
            relation: "subjects",
            weight: Math.min(1.45, 0.78 + Math.log2(performer.count + 1) / 7),
            strength: clamp01(0.46 + Math.log2(performer.count + 1) / 10),
            magnitude: clamp01(0.2 + Math.log2(performer.count + 1) / 9),
            relationCount: performer.count,
            statValue: performer.count,
            statLabel: "回歌唱",
            performanceCount: performer.count,
            primary: Boolean(groupId),
        } satisfies ExploreNode;
    });
    const nodes = dedupeNodes(focus, [...eventNodes, ...subjectNodes]);
    const capacity = detail.standingCapacity ?? detail.sittingCapacity ?? 0;
    return {
        focus,
        mode: "venue",
        nodes,
        metrics: [
            {
                label: "開催された公演",
                value: `${formatCount(detail.totalStages)}公演`,
                description: percentile
                    ? `全${formatCount(percentile.totalVenues)}会場中、第${formatCount(percentile.stageRank)}位`
                    : "登録されている開催公演数",
            },
            {
                label: "開催イベント",
                value: `${formatCount(eventMap.size)}件`,
                description: "この会場を一度以上使ったイベント数",
            },
            {
                label: "会場規模",
                value: capacity > 0 ? `${formatCount(capacity)}人` : "未登録",
                description: detail.standingCapacity
                    ? "立見時の収容人数（登録値）"
                    : "着席時の座席数（登録値）",
            },
        ],
        cardFacts: presentCardFacts([
            detail.prefectureName
                ? {
                      label: "所在地",
                      value: detail.prefectureName,
                      detail: "会場の登録都道府県",
                      ref: null,
                  }
                : null,
            eventNodes[0] && {
                label: "最も多く開催されたイベント",
                value: eventNodes[0].label,
                detail: eventNodes[0].meta,
                ref: eventNodes[0].ref,
            },
            subjectNodes[0] && {
                label: "最も多く歌った出演者",
                value: subjectNodes[0].label,
                detail: subjectNodes[0].meta,
                ref: subjectNodes[0].ref,
            },
            stages[0] && {
                label: "開催期間",
                value: formatDateRange(detail.firstDate, detail.lastDate),
                detail: `${formatCount(detail.totalStages)}公演の登録期間`,
                ref: null,
            },
        ]),
        relations: buildRelations(nodes),
        caption: "場所から、そこで重なったイベントと出演者へ。",
        scrollableRelations: ["events", "subjects"],
    };
};

const loadStageScene = async (
    db: SetlistSearchDb,
    stageId: number,
): Promise<ExploreScene> => {
    const detail = await db.getStageDetail(stageId);
    if (!detail) throw new Error("公演が見つかりません。");
    const [setlist, performers, eventStages] = await Promise.all([
        db.getStageSetlists(stageId),
        db.getStagePerformers(stageId),
        db.getEventStages(detail.eventId),
    ]);
    const selectedChoice = performanceChoice(detail);
    const performanceChoices = eventStages
        .filter(
            (stage) =>
                stage.stageId === stageId ||
                (!stage.cancelled && stage.totalPerformances > 0),
        )
        .map(performanceChoice);
    if (!performanceChoices.some((choice) => choice.stageId === stageId)) {
        performanceChoices.unshift(selectedChoice);
    }
    const focus = makeFocusNode(
        { kind: "stage", id: stageId },
        detail.eventName,
        "公演",
        `${selectedChoice.label}・${detail.venueName}`,
    );
    const eventDates = eventStages
        .map((stage) => stage.date)
        .filter(Boolean)
        .sort();
    const parentEventNode: ExploreNode = {
        key: `event:${detail.eventId}`,
        kind: "event",
        ref: { kind: "event", id: detail.eventId },
        label: detail.eventName,
        kicker: "この公演を含むイベント",
        meta: `${formatDateRange(eventDates[0] ?? detail.date, eventDates.at(-1) ?? detail.date)}・${formatCount(eventStages.length)}公演`,
        relation: "events",
        weight: 1.3,
        strength: 0.96,
        magnitude: 0.82,
        relationCount: eventStages.length,
        statValue: eventStages.length,
        statLabel: "公演",
        startDate: eventDates[0] ?? detail.date,
        tags: parseTags(detail.eventTagsJson ?? "[]"),
        primary: true,
    };
    const entryNodes = setlist.map(entryNode);
    const performerNodeList = performerNodes(performers, Number.MAX_SAFE_INTEGER);
    const groupMemberNodes = await groupPerformerMemberNodes(
        db,
        performers,
        detail.date,
        detail.date,
    );
    const orderedSongs = [...setlist]
        .filter((row) => row.songId > 0)
        .sort((left, right) => left.musicOrder - right.musicOrder);
    const openingSong = orderedSongs[0];
    const closingSong = orderedSongs[orderedSongs.length - 1];
    const nodes = dedupeNodes(focus, [
        parentEventNode,
        ...performerNodeList,
        ...groupMemberNodes,
        ...entryNodes,
    ]);
    return {
        focus,
        mode: "stage",
        nodes,
        metrics: [
            {
                label: "選択中の曲数",
                value: `${formatCount(setlist.length)}曲`,
                description: "いま選んでいる公演のセットリスト",
            },
            {
                label: "イベント内の公演",
                value: `${formatCount(eventStages.length)}公演`,
                description: "上の選択欄から公演を切り替えられます",
            },
            {
                label: "選択中の出演者",
                value: `${formatCount(performerNodeList.length + groupMemberNodes.length)}組`,
                description: "この公演に紐づく人物・グループ（グループ出演メンバーを含む）",
            },
        ],
        cardFacts: presentCardFacts([
            {
                label: "この公演のイベント",
                value: detail.eventName,
                detail: `${formatCount(eventStages.length)}公演を含むイベントへ戻る`,
                ref: { kind: "event", id: detail.eventId },
            },
            {
                label: "表示中の公演",
                value: selectedChoice.label,
                detail: detail.venueName,
                ref: { kind: "venue", id: detail.venueId },
            },
            openingSong && {
                label: "1曲目",
                value: openingSong.songName,
                detail: openingSong.displayPerformerName || openingSong.artistName || "1曲目",
                ref: { kind: "song", id: openingSong.songId },
            },
            closingSong && closingSong.setlistId !== openingSong?.setlistId
                ? {
                      label: "最後の曲",
                      value: closingSong.songName,
                      detail: closingSong.displayPerformerName || closingSong.artistName || "最終曲",
                      ref: { kind: "song", id: closingSong.songId },
                  }
                : null,
            performerNodeList[0] && {
                label: "主な出演者",
                value: performerNodeList[0].label,
                detail: performerNodeList[0].meta,
                ref: performerNodeList[0].ref,
            },
        ]),
        relations: buildRelations(nodes),
        caption: "公演を中心に置き、親イベントへ戻りながら曲順を見比べる。",
        setlistLabel: `${selectedChoice.label}・${detail.venueName}`,
        performanceChoices,
        selectedPerformanceId: stageId,
        parentEventRef: { kind: "event", id: detail.eventId },
        scrollableRelations: [],
    };
};

export const resolveDefaultExploreRef = async (
    db: SetlistSearchDb,
): Promise<ExploreEntityRef> => {
    const groups = await db.listGroups?.();
    const preferred =
        groups?.find((group) => group.name === "モーニング娘。") ??
        groups?.find((group) => group.name.startsWith("モーニング娘。")) ??
        groups?.[0];
    if (!preferred) throw new Error("探索を始めるグループが見つかりません。");
    return { kind: "group", id: preferred.id };
};

export const loadExploreScene = async (
    db: SetlistSearchDb,
    ref: ExploreEntityRef,
): Promise<ExploreScene> => {
    if (ref.kind === "group") return loadGroupScene(db, ref.id);
    if (ref.kind === "person") return loadPersonScene(db, ref.id);
    if (ref.kind === "artist") return loadArtistScene(db, ref.id);
    if (ref.kind === "album") return loadAlbumScene(db, ref.id);
    if (ref.kind === "song") return loadSongScene(db, ref.id);
    if (ref.kind === "creator") return loadCreatorScene(db, ref.id);
    if (ref.kind === "event") return loadEventScene(db, ref.id);
    if (ref.kind === "venue") return loadVenueScene(db, ref.id);
    return loadStageScene(db, ref.id);
};
