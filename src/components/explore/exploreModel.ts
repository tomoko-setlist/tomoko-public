import type {
    ExploreEntityRef,
    ExploreNode,
    ExploreSongOccurrence,
} from "./exploreTypes";
import type { SetlistDetail } from "../../lib/setlistSearchDb/types";

export const clampExploreUnit = (value: number): number => Math.max(0, Math.min(1, value));

export const exploreNodeStrength = (node: ExploreNode): number => {
    if (node.strength !== undefined) return clampExploreUnit(node.strength);
    const relationCount = Math.max(1, node.relationCount ?? 1);
    const countStrength = 0.28 + Math.min(0.5, Math.log2(relationCount + 1) / 11);
    const weightStrength = clampExploreUnit((node.weight - 0.55) / 1.2);
    return clampExploreUnit(Math.max(countStrength, weightStrength));
};

export const exploreNodeMagnitude = (node: ExploreNode): number => {
    const relationCount = Math.max(1, node.relationCount ?? 1);
    const derived = 0.18 + Math.min(0.68, Math.log2(relationCount + 1) / 9);
    const magnitude = node.magnitude ?? derived;
    return clampExploreUnit(
        node.kind === "group" && node.primary ? Math.max(0.78, magnitude) : magnitude,
    );
};

export const exploreNodeVisualTier = (node: ExploreNode): number => {
    if (node.kind === "entry") return 5;
    if (node.kind === "group" && node.primary) return 8;
    const strength = exploreNodeStrength(node);
    const magnitude = exploreNodeMagnitude(node);
    const blended = magnitude * 0.58 + strength * 0.42;
    const strengthCap = strength + (strength < 0.32 ? 0.1 : 0.25);
    const visualScale = clampExploreUnit(Math.min(blended, strengthCap));
    return Math.max(0, Math.min(8, Math.round(visualScale ** 1.4 * 8)));
};

export const exploreRefKey = (ref: ExploreEntityRef): string => `${ref.kind}:${ref.id}`;

export const serializeExploreRef = (ref: ExploreEntityRef): string => exploreRefKey(ref);

export const exploreSceneRequestKey = (ref: ExploreEntityRef | null): string =>
    ref ? serializeExploreRef(ref) : "overview";

export const parseExploreRef = (value: string | null | undefined): ExploreEntityRef | null => {
    if (!value) return null;
    const [kind, rawId, extra] = value.split(":");
    if (extra !== undefined) return null;
    if (
        kind !== "group" &&
        kind !== "person" &&
        kind !== "artist" &&
        kind !== "album" &&
        kind !== "song" &&
        kind !== "event" &&
        kind !== "creator" &&
        kind !== "venue" &&
        kind !== "stage"
    ) {
        return null;
    }
    const id = Number(rawId);
    return Number.isInteger(id) && id > 0 ? { kind, id } : null;
};

export const readExploreRefFromSearch = (search: string): ExploreEntityRef | null => {
    const raw = search.startsWith("?") ? search.slice(1) : search;
    return parseExploreRef(new URLSearchParams(raw).get("focus"));
};

export const rankSongOccurrences = (
    rows: SetlistDetail[],
    limit: number,
): ExploreSongOccurrence[] => {
    const songs = new Map<number, ExploreSongOccurrence>();
    for (const row of rows) {
        if (row.songId <= 0 || !row.songName) continue;
        const current = songs.get(row.songId);
        if (current) {
            current.count += 1;
            if (!current.eventNames.includes(row.eventName)) {
                current.eventNames.push(row.eventName);
                current.eventCount = current.eventNames.length;
            }
            const displayName = row.displayPerformerName?.trim();
            if (displayName && !current.displayPerformerNames.includes(displayName)) {
                current.displayPerformerNames.push(displayName);
            }
            if (row.date < current.earliestDate) current.earliestDate = row.date;
            if (row.date > current.latestDate) current.latestDate = row.date;
            continue;
        }
        songs.set(row.songId, {
            songId: row.songId,
            songName: row.songName,
            artistName: row.artistName,
            count: 1,
            eventCount: 1,
            eventNames: [row.eventName],
            displayPerformerNames: row.displayPerformerName?.trim()
                ? [row.displayPerformerName.trim()]
                : [],
            earliestDate: row.date,
            latestDate: row.date,
        });
    }
    return [...songs.values()]
        .sort(
            (left, right) =>
                right.count - left.count ||
                right.latestDate.localeCompare(left.latestDate) ||
                left.songName.localeCompare(right.songName, "ja"),
        )
        .slice(0, Math.max(0, limit));
};
