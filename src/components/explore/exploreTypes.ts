import type { CreatorRole } from "../../lib/setlistSearchDb/types";

export type ExploreEntityKind =
    | "group"
    | "person"
    | "artist"
    | "album"
    | "song"
    | "event"
    | "creator"
    | "venue"
    | "stage";

export type ExploreEntityRef = {
    kind: ExploreEntityKind;
    id: number;
};

export type ExploreRelation =
    | "focus"
    | "subjects"
    | "alumni"
    | "artists"
    | "albums"
    | "songs"
    | "events"
    | "performances"
    | "creators"
    | "venues"
    | "setlist"
    | "history";

export type ExploreNodeKind = ExploreEntityKind | "entry" | "signal";

export type ExploreNode = {
    key: string;
    kind: ExploreNodeKind;
    ref: ExploreEntityRef | null;
    label: string;
    kicker: string;
    meta: string;
    relation: ExploreRelation;
    weight: number;
    strength?: number;
    magnitude?: number;
    relationCount?: number;
    statValue?: number;
    statLabel?: string;
    artistName?: string | null;
    artistId?: number | null;
    songRelationships?: Array<"performed" | "released">;
    releaseScopes?: Array<"direct" | "group">;
    releaseArtistNames?: string[];
    performanceCount?: number;
    performanceStageCount?: number;
    performanceEntryCount?: number;
    performanceEventCount?: number;
    performanceEventNames?: string[];
    displayPerformerNames?: string[];
    /** Marks an aggregate sourced from a setlist performer. */
    isPerformer?: true;
    firstPerformedDate?: string | null;
    lastPerformedDate?: string | null;
    albumCategory?: number;
    albumCategoryLabel?: string;
    releaseDate?: string | null;
    birthday?: string | null;
    age?: number | null;
    trackNumber?: number;
    startDate?: string | null;
    endDate?: string | null;
    generation?: string | null;
    creatorRoles?: CreatorRole[];
    prefectureName?: string | null;
    capacity?: number | null;
    capacityLabel?: string | null;
    roleLabel?: string | null;
    colorName?: string | null;
    dateLabel?: string | null;
    /** Parent event for a performance node. */
    eventId?: number | null;
    eventName?: string | null;
    venueName?: string | null;
    startTime?: string | null;
    stagePattern?: string | null;
    tags?: string[];
    primary?: boolean;
    relatedTo?: string | null;
    cohort?: "current" | "og" | "trainee";
    accent?: string | null;
    order?: number;
};

export type ExploreMetric = {
    label: string;
    value: string;
    description?: string;
};

export type ExploreRelationSummary = {
    relation: Exclude<ExploreRelation, "focus" | "history">;
    label: string;
    count: number;
};

export type ExploreCardFact = {
    label: string;
    value: string;
    detail: string;
    ref?: ExploreEntityRef | null;
};

export type ExplorePerformanceChoice = {
    stageId: number;
    label: string;
    venueName: string;
};

export type ExploreGeographyRow = {
    prefectureName: string;
    tags: string[];
};

export type ExploreScene = {
    focus: ExploreNode;
    mode:
        | "overview"
        | "subject"
        | "artist"
        | "album"
        | "song"
        | "event"
        | "stage"
        | "creator"
        | "venue";
    nodes: ExploreNode[];
    /** Rows for data views; graph identity de-duplication is not applied. */
    tableNodes?: ExploreNode[];
    metrics: ExploreMetric[];
    cardFacts?: ExploreCardFact[];
    relations: ExploreRelationSummary[];
    caption: string;
    setlistLabel?: string | null;
    performanceChoices?: ExplorePerformanceChoice[];
    selectedPerformanceId?: number | null;
    parentEventRef?: ExploreEntityRef | null;
    scrollableRelations?: ExploreRelation[];
    geographyRows?: ExploreGeographyRow[];
};

export type ExploreSongOccurrence = {
    songId: number;
    songName: string;
    artistName: string | null;
    count: number;
    eventCount: number;
    eventNames: string[];
    displayPerformerNames: string[];
    earliestDate: string;
    latestDate: string;
};
