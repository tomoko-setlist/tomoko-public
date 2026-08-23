import type {
    ExploreFeature,
    ExploreFeatureDomain,
    ExploreFeatureFacetKey,
    ExploreFeatureFilters,
    ExploreFeatureViewKey,
} from "./exploreCardActions";
import type { ExploreEntityRef, ExploreScene } from "./exploreTypes";

export type FocusCardControls = {
    hasDetail: boolean;
    hasSetlist: boolean;
    hasSongMedia: boolean;
    setlistActive: boolean;
    onBack: () => void;
    canReturnToPreviousViewpoint?: boolean;
    onPreviousViewpoint?: () => void;
    onDetail: () => void;
    onSetlist: () => void;
    onListen: () => void;
    onWatch: () => void;
    parentEventRef?: ExploreEntityRef | null;
    onParentEvent?: () => void;
    performanceChoices: NonNullable<ExploreScene["performanceChoices"]>;
    selectedPerformanceId: number | null;
    onPerformance: (stageId: number) => void;
    featureDomains: ExploreFeatureDomain[];
    activeDomainKey: string;
    activeFeatureKey: string;
    activeFeatureView: ExploreFeatureViewKey;
    activeFeatureFilters: ExploreFeatureFilters;
    onDomain: (domain: ExploreFeatureDomain) => void;
    onFeature: (feature: ExploreFeature) => void;
    onFeatureView: (view: ExploreFeatureViewKey) => void;
    onFeatureFilter: (key: ExploreFeatureFacetKey, value: string | number | null) => void;
    onClosePanel: () => void;
    overviewActive: boolean;
    onOverview: () => void;
};
