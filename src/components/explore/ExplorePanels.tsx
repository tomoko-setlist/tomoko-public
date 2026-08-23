import {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
    type PointerEvent as ReactPointerEvent,
    type ReactNode,
} from "react";
import { createPortal } from "react-dom";

import {
    buildExplorePrefectureEvents,
    buildExplorePrefectureRows,
    featureFacets,
    featureNodes,
    type ExploreFeature,
    type ExploreFeatureDomain,
    type ExploreFeatureFacetKey,
    type ExploreFeatureFilters,
    type ExploreFeatureViewKey,
} from "./exploreCardActions";
import {
    exploreRelationUsesEventTags,
    type ExploreEventTagOption,
} from "./exploreEventTagFilter";
import {
    countText,
    relationTableSortValue,
    sortedFeatureNodes,
    summarizedUniqueText,
    tableDate,
    uniqueText,
} from "./exploreTableModel";
import { MobileExploreDataPanel } from "./MobileExploreDataPanel";
import { DetailPrefectureMap } from "../detail/DetailPrefectureMap";
import { SetlistIcon } from "../ui";

import type { FocusCardControls } from "./exploreControls";
import type {
    ExploreEntityRef,
    ExploreNode,
    ExploreRelation,
    ExploreScene,
} from "./exploreTypes";

type RelationTableColumn = {
    key: string;
    label: string;
    width: number;
    minWidth: number;
    rowHeader?: boolean;
    numeric?: boolean;
    mobilePriority?: number;
    value: (node: ExploreNode, index: number) => ReactNode;
    textValue?: (node: ExploreNode, index: number) => string;
    mobileValue?: (node: ExploreNode, index: number) => string;
};

type RelationTableSort = {
    scope: string;
    key: string;
    direction: "asc" | "desc";
};

const TABLE_ROW_BATCH = 120;
const MOBILE_TABLE_ROW_BATCH = 32;

function ProgressiveTableBody({
    nodes,
    columns,
    onFocus,
    batchSize = TABLE_ROW_BATCH,
}: {
    nodes: ExploreNode[];
    columns: RelationTableColumn[];
    onFocus: (ref: ExploreEntityRef) => void;
    batchSize?: number;
}) {
    const [visibleCount, setVisibleCount] = useState(batchSize);
    const moreRowRef = useRef<HTMLTableRowElement>(null);
    const shownNodes = nodes.slice(0, visibleCount);
    const remaining = Math.max(0, nodes.length - shownNodes.length);
    const showNextBatch = useCallback(() => {
        setVisibleCount((current) => Math.min(nodes.length, current + batchSize));
    }, [batchSize, nodes.length]);

    useEffect(() => {
        const target = moreRowRef.current;
        if (!target || remaining === 0 || typeof IntersectionObserver === "undefined") return;
        const observer = new IntersectionObserver(
            (entries) => {
                if (entries.some((entry) => entry.isIntersecting)) showNextBatch();
            },
            { rootMargin: "240px 0px" },
        );
        observer.observe(target);
        return () => observer.disconnect();
    }, [remaining, showNextBatch]);

    return (
        <tbody>
            {shownNodes.map((node, index) => (
                <tr
                    key={node.key}
                    tabIndex={node.ref ? 0 : undefined}
                    onClick={() => {
                        if (node.ref) onFocus(node.ref);
                    }}
                    onKeyDown={(event) => {
                        if (node.ref && (event.key === "Enter" || event.key === " ")) {
                            event.preventDefault();
                            onFocus(node.ref);
                        }
                    }}
                    aria-label={node.ref ? `${node.label}を中心に見る` : undefined}
                    className={node.ref ? undefined : "is-static"}
                >
                    {columns.map((column) =>
                        column.rowHeader ? (
                            <th
                                scope="row"
                                key={column.key}
                                data-column={column.key}
                                data-numeric={column.numeric || undefined}
                            >
                                {column.value(node, index)}
                            </th>
                        ) : (
                            <td
                                key={column.key}
                                data-column={column.key}
                                data-numeric={column.numeric || undefined}
                            >
                                {column.value(node, index)}
                            </td>
                        ),
                    )}
                </tr>
            ))}
            {remaining > 0 ? (
                <tr ref={moreRowRef} className="explore-table-more">
                    <td colSpan={columns.length}>
                        <button type="button" onClick={showNextBatch}>
                            続きを表示
                            <small>残り{remaining.toLocaleString("ja-JP")}件</small>
                        </button>
                    </td>
                </tr>
            ) : null}
        </tbody>
    );
}

const relationTableColumnText = (
    column: RelationTableColumn,
    node: ExploreNode,
    index: number,
): string => {
    if (column.textValue) return column.textValue(node, index);
    const value = column.value(node, index);
    if (typeof value === "string" || typeof value === "number") return String(value);
    if (column.key === "color") return node.colorName || "未登録";
    return "";
};

const relationTableColumns = (
    scene: ExploreScene,
    feature: ExploreFeature,
    view: ExploreFeatureViewKey,
): RelationTableColumn[] => {
    const relation = feature.relation as ExploreRelation;
    const index: RelationTableColumn = {
        key: "index",
        label: "#",
        width: 46,
        minWidth: 40,
        numeric: true,
        value: (_node, rowIndex) => rowIndex + 1,
    };
    const name = (label: string, width = 260): RelationTableColumn => ({
        key: "name",
        label,
        width,
        minWidth: 130,
        rowHeader: true,
        value: (node) => node.label,
    });
    const memberColor: RelationTableColumn = {
        key: "color",
        label: "メンバーカラー",
        width: 190,
        minWidth: 130,
        mobilePriority: 85,
        value: (node) => (
            <span className="explore-member-color">
                {node.accent ? (
                    <i style={{ backgroundColor: node.accent }} aria-hidden="true" />
                ) : null}
                {node.colorName || "未登録"}
            </span>
        ),
    };
    if (view === "timeline") {
        return [
            index,
            {
                key: "date",
                label: "開始・発売日",
                width: 150,
                minWidth: 115,
                value: (node) => node.releaseDate || node.startDate || "未登録",
            },
            name(scene.focus.kind === "group" ? "メンバー" : "所属グループ", 300),
            {
                key: "kind",
                label: "区分",
                width: 140,
                minWidth: 100,
                value: (node) =>
                    node.generation || node.kicker,
            },
            ...((relation === "subjects" || relation === "alumni") &&
            (scene.focus.kind === "group" || scene.focus.kind === "person")
                ? [memberColor]
                : []),
            {
                key: "end",
                label: "終了日",
                width: 150,
                minWidth: 110,
                value: (node) =>
                    node.endDate || "在籍中",
            },
        ];
    }
    if (relation === "artists") {
        return [
            index,
            name("アーティスト名義", 330),
            {
                key: "detail",
                label: "関係",
                width: 330,
                minWidth: 170,
                value: (node) => node.kicker,
            },
            {
                key: "count",
                label: "登録楽曲数",
                width: 120,
                minWidth: 90,
                numeric: true,
                value: (node) => countText(node.statValue, "曲"),
            },
        ];
    }
    if (relation === "albums") {
        return [
            index,
            name("作品名", 340),
            ...(scene.focus.kind === "person"
                ? [{
                      key: "artist",
                      label: "発表名義",
                      width: 210,
                      minWidth: 130,
                      value: (node: ExploreNode) =>
                          uniqueText(node.releaseArtistNames?.length ? node.releaseArtistNames : [node.artistName]),
                  } satisfies RelationTableColumn]
                : []),
            {
                key: "category",
                label: "カテゴリ",
                width: 150,
                minWidth: 110,
                value: (node) => node.albumCategoryLabel || node.kicker,
            },
            {
                key: "releaseDate",
                label: "発売日",
                width: 150,
                minWidth: 110,
                value: (node) => node.releaseDate || "未登録",
            },
            {
                key: "tracks",
                label: "曲数",
                width: 100,
                minWidth: 80,
                numeric: true,
                value: (node) => countText(node.statValue, "曲"),
            },
        ];
    }
    if (relation === "venues") {
        return [
            index,
            name("会場", 300),
            {
                key: "prefecture",
                label: "都道府県",
                width: 130,
                minWidth: 100,
                value: (node) => node.prefectureName || "未登録",
            },
            {
                key: "capacity",
                label: "キャパ",
                width: 160,
                minWidth: 110,
                value: (node) =>
                    node.capacity
                        ? `${node.capacity.toLocaleString("ja-JP")}人${node.capacityLabel ? `（${node.capacityLabel}）` : ""}`
                        : "未登録",
            },
            {
                key: "count",
                label: "公演数",
                width: 120,
                minWidth: 90,
                numeric: true,
                value: (node) => countText(node.statValue, "公演"),
            },
        ];
    }
    if (relation === "songs") {
        if (scene.focus.kind === "person" && feature.key === "performed-songs") {
            return [
                index,
                name("歌った楽曲", 300),
                {
                    key: "artist",
                    label: "オリジナル歌手",
                    width: 210,
                    minWidth: 130,
                    mobilePriority: 80,
                    value: (node) => node.artistName || "未登録",
                },
                {
                    key: "count",
                    label: "歌唱回数",
                    width: 120,
                    minWidth: 90,
                    numeric: true,
                    value: (node) => countText(node.performanceCount, "回"),
                },
                {
                    key: "eventCount",
                    label: "イベント数",
                    width: 120,
                    minWidth: 90,
                    numeric: true,
                    mobilePriority: 50,
                    value: (node) => countText(node.performanceEventCount, "件"),
                },
                {
                    key: "events",
                    label: "歌ったイベント",
                    width: 360,
                    minWidth: 190,
                    mobilePriority: 100,
                    value: (node) => uniqueText(node.performanceEventNames ?? []),
                    mobileValue: (node) => summarizedUniqueText(node.performanceEventNames ?? [], "件"),
                },
                {
                    key: "displayPerformers",
                    label: "実際の歌唱表記",
                    width: 320,
                    minWidth: 180,
                    mobilePriority: 90,
                    value: (node) => uniqueText(node.displayPerformerNames ?? []),
                    mobileValue: (node) => summarizedUniqueText(node.displayPerformerNames ?? [], "表記"),
                },
                {
                    key: "firstPerformed",
                    label: "最初の記録",
                    width: 145,
                    minWidth: 110,
                    value: (node) => node.firstPerformedDate || "未登録",
                },
                {
                    key: "lastPerformed",
                    label: "直近の記録",
                    width: 145,
                    minWidth: 110,
                    value: (node) => node.lastPerformedDate || "未登録",
                },
            ];
        }
        if (scene.focus.kind === "person" && feature.key === "released-songs") {
            return [
                index,
                name("発表した楽曲", 330),
                {
                    key: "artist",
                    label: "発表名義",
                    width: 230,
                    minWidth: 140,
                    value: (node) =>
                        uniqueText(node.releaseArtistNames?.length ? node.releaseArtistNames : [node.artistName]),
                },
                {
                    key: "releaseDate",
                    label: "発売日",
                    width: 150,
                    minWidth: 110,
                    value: (node) => node.releaseDate || "未登録",
                },
            ];
        }
        return [
            index,
            ...(scene.mode === "album"
                ? [{
                      key: "trackNumber",
                      label: "曲順",
                      width: 80,
                      minWidth: 64,
                      numeric: true,
                      value: (node: ExploreNode) => countText(node.trackNumber, "曲目"),
                  } satisfies RelationTableColumn]
                : []),
            name("楽曲", 310),
            {
                key: "artist",
                label: "アーティスト",
                width: 210,
                minWidth: 130,
                value: (node) => node.artistName || "未登録",
            },
            ...(scene.mode === "creator"
                ? [{
                      key: "role",
                      label: "担当",
                      width: 120,
                      minWidth: 90,
                      value: (node: ExploreNode) => node.kicker,
                  } satisfies RelationTableColumn]
                : []),
            ...(scene.mode === "album"
                ? []
                : [{
                      key: "count",
                      label: "歌唱回数",
                      width: 120,
                      minWidth: 90,
                      numeric: true,
                      value: (node: ExploreNode) => countText(node.statValue, "回"),
                  } satisfies RelationTableColumn]),
        ];
    }
    if (relation === "events") {
        const songOccurrence = scene.mode === "song";
        return [
            index,
            name("イベント", 350),
            {
                key: "date",
                label: "開催日・期間",
                width: 220,
                minWidth: 140,
                value: (node) => node.dateLabel || "未登録",
            },
            {
                key: "count",
                label: songOccurrence ? "歌唱回数" : "公演数",
                width: 120,
                minWidth: 90,
                numeric: true,
                value: (node) => countText(node.statValue, songOccurrence ? "回" : "公演"),
            },
        ];
    }
    if (relation === "performances") {
        return [
            index,
            {
                key: "date",
                label: "開催日",
                width: 150,
                minWidth: 112,
                value: (node) => node.startDate || "未登録",
            },
            name("公演・イベント", 360),
            {
                key: "time",
                label: "開演",
                width: 100,
                minWidth: 78,
                value: (node) => node.startTime?.match(/^\d{2}:\d{2}/)?.[0] || "—",
            },
            {
                key: "pattern",
                label: "公演区分",
                width: 150,
                minWidth: 100,
                mobilePriority: 60,
                value: (node) => node.stagePattern || "—",
            },
            {
                key: "venue",
                label: "会場",
                width: 300,
                minWidth: 170,
                mobilePriority: 100,
                value: (node) => node.venueName || "未登録",
            },
            {
                key: "entryCount",
                label: scene.mode === "song" ? "この曲の歌唱" : "セトリ曲数",
                width: 130,
                minWidth: 96,
                numeric: true,
                value: (node) => (node.performanceEntryCount ?? 0) > 0
                    ? countText(node.performanceEntryCount, scene.mode === "song" ? "回" : "曲")
                    : "未登録",
            },
        ];
    }
    if (relation === "creators") {
        return [
            index,
            name("作家", 300),
            {
                key: "role",
                label: "担当",
                width: 180,
                minWidth: 110,
                value: (node) => node.roleLabel || "未登録",
            },
            {
                key: "count",
                label: "登録バージョン数",
                width: 150,
                minWidth: 120,
                numeric: true,
                value: (node) => countText(node.statValue, "版"),
            },
        ];
    }
    if (relation === "subjects" || relation === "alumni") {
        if (scene.focus.kind === "group" && scene.mode === "subject") {
            return [
                index,
                name("メンバー", 250),
                {
                    key: "generation",
                    label: "世代・期",
                    width: 120,
                    minWidth: 90,
                    mobilePriority: 80,
                    value: (node) => node.generation || "未登録",
                },
                {
                    key: "birthday",
                    label: "生年月日",
                    width: 170,
                    minWidth: 130,
                    mobilePriority: 95,
                    value: (node) => tableDate(node.birthday),
                },
                {
                    key: "age",
                    label: "年齢",
                    width: 90,
                    minWidth: 72,
                    numeric: true,
                    mobilePriority: 90,
                    value: (node) => node.age !== null && node.age !== undefined
                        ? `${node.age.toLocaleString("ja-JP")}歳`
                        : "未登録",
                },
                {
                    key: "role",
                    label: "役職",
                    width: 170,
                    minWidth: 110,
                    mobilePriority: 60,
                    value: (node) => node.roleLabel || "—",
                },
                memberColor,
                {
                    key: "tenure",
                    label: "在籍期間",
                    width: 300,
                    minWidth: 180,
                    mobilePriority: 100,
                    value: (node) => node.dateLabel || node.meta,
                },
            ];
        }
        if (scene.focus.kind === "person" && scene.mode === "subject") {
            if (feature.key === "related-people") {
                return [
                    index,
                    name("人物", 290),
                    {
                        key: "relation",
                        label: "関係",
                        width: 180,
                        minWidth: 120,
                        mobilePriority: 70,
                        value: (node) => node.kicker,
                    },
                    {
                        key: "detail",
                        label: "関係の内容",
                        width: 420,
                        minWidth: 220,
                        mobilePriority: 100,
                        value: (node) => node.meta,
                    },
                ];
            }
            return [
                index,
                name(feature.label, 290),
                {
                    key: "kind",
                    label: "所属・関係",
                    width: 190,
                    minWidth: 120,
                    mobilePriority: 70,
                    value: (node) => node.kicker,
                },
                memberColor,
                {
                    key: "tenure",
                    label: "所属期間・関係の内容",
                    width: 360,
                    minWidth: 190,
                    mobilePriority: 100,
                    value: (node) => node.dateLabel || node.meta,
                },
            ];
        }
        if (scene.mode === "song") {
            return [
                index,
                name(feature.label, 360),
                {
                    key: "count",
                    label: "歌唱回数",
                    width: 140,
                    minWidth: 100,
                    numeric: true,
                    value: (node) => countText(node.statValue, "回"),
                },
            ];
        }
        if (scene.mode === "event") {
            return [
                index,
                name(feature.label, 280),
                {
                    key: "kind",
                    label: "出演区分",
                    width: 150,
                    minWidth: 110,
                    mobilePriority: 70,
                    value: (node) => node.kicker,
                },
                {
                    key: "stageCount",
                    label: "出演公演数",
                    width: 130,
                    minWidth: 100,
                    numeric: true,
                    value: (node) => countText(node.performanceStageCount, "公演"),
                },
                {
                    key: "entryCount",
                    label: "歌唱記録数",
                    width: 130,
                    minWidth: 100,
                    numeric: true,
                    mobilePriority: 80,
                    value: (node) => countText(node.performanceEntryCount, "件"),
                },
            ];
        }
        if (scene.mode === "venue") {
            return [
                index,
                name(feature.label, 300),
                {
                    key: "kind",
                    label: "対象区分",
                    width: 180,
                    minWidth: 120,
                    value: (node) => node.kicker,
                },
                {
                    key: "count",
                    label: "歌唱回数",
                    width: 130,
                    minWidth: 100,
                    numeric: true,
                    value: (node) => countText(node.performanceCount ?? node.statValue, "回"),
                },
            ];
        }
        if (scene.mode === "overview") {
            return [
                index,
                name(feature.label, 320),
                {
                    key: "kind",
                    label: "対象区分",
                    width: 150,
                    minWidth: 110,
                    mobilePriority: 100,
                    value: (node) => node.kind === "group" ? "グループ" : node.kind === "person" ? "人物" : node.kicker,
                },
                {
                    key: "detail",
                    label: "概要",
                    width: 420,
                    minWidth: 220,
                    mobilePriority: 90,
                    value: (node) => node.meta,
                },
            ];
        }
        if (scene.mode === "artist" || scene.mode === "album" || scene.mode === "creator") {
            return [
                index,
                name(feature.label, 320),
                {
                    key: "detail",
                    label: "関係",
                    width: 300,
                    minWidth: 180,
                    value: (node) => node.kicker,
                },
                {
                    key: "count",
                    label: "登録楽曲数",
                    width: 130,
                    minWidth: 100,
                    numeric: true,
                    value: (node) => countText(node.statValue, "曲"),
                },
            ];
        }
        return [
            index,
            name(feature.label, 340),
            {
                key: "detail",
                label: "所属・関係の内容",
                width: 360,
                minWidth: 180,
                value: (node) => node.meta,
            },
        ];
    }
    return [
        index,
        name("名前", 300),
        {
            key: "detail",
            label: "情報",
            width: 330,
            minWidth: 160,
            value: (node) => node.meta,
        },
    ];
};

function activeDomainForControls(controls: FocusCardControls): ExploreFeatureDomain | null {
    return (
        controls.featureDomains.find(
            (domain) => domain.key === controls.activeDomainKey,
        ) ?? null
    );
}

function activeFeatureForControls(controls: FocusCardControls): ExploreFeature | null {
    const domain = activeDomainForControls(controls);
    return (
        domain?.features.find(
            (feature) => feature.key === controls.activeFeatureKey,
        ) ??
        domain?.features[0] ??
        null
    );
}

function FeaturePanelNavigation({ controls }: { controls: FocusCardControls }) {
    const domain = activeDomainForControls(controls);
    const feature = activeFeatureForControls(controls);
    if (!domain || !feature || domain.key === "all") return null;
    const showsFeatureChoice = domain.features.length > 1;
    const showsViewChoice = feature.views.length > 1;
    if (!showsFeatureChoice && !showsViewChoice) return null;
    return (
        <nav className="explore-feature-navigation" aria-label="表示する情報を選ぶ">
            {showsFeatureChoice ? (
                <div className="explore-feature-navigation-row">
                    <span>対象</span>
                    <div>
                        {domain.features.map((item) => (
                            <button
                                type="button"
                                key={item.key}
                                className={item.key === feature.key ? "is-active" : ""}
                                aria-pressed={item.key === feature.key}
                                onClick={() => controls.onFeature(item)}
                            >
                                {item.label}
                                <small>{item.count.toLocaleString("ja-JP")}</small>
                            </button>
                        ))}
                    </div>
                </div>
            ) : null}
            {showsViewChoice ? (
                <div className="explore-feature-navigation-row">
                    <span>表示</span>
                    <div>
                        {feature.views.map((view) => (
                            <button
                                type="button"
                                key={view.key}
                                className={controls.activeFeatureView === view.key ? "is-active" : ""}
                                aria-pressed={controls.activeFeatureView === view.key}
                                onClick={() => controls.onFeatureView(view.key)}
                            >
                                {view.label}
                            </button>
                        ))}
                    </div>
                </div>
            ) : null}
        </nav>
    );
}

function ExploreDomainIcon({ domain }: { domain: ExploreFeatureDomain["key"] }) {
    if (domain === "people") {
        return (
            <svg viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="9" cy="8" r="3" />
                <path d="M3.5 19c.5-4 2.3-6 5.5-6s5 2 5.5 6M16 5.5a2.5 2.5 0 0 1 0 5M16 13c2.7.2 4.2 2.1 4.5 5" />
            </svg>
        );
    }
    if (domain === "works") {
        return (
            <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M9 17V6l10-2v11M9 9l10-2" />
                <circle cx="6" cy="17" r="3" /><circle cx="16" cy="15" r="3" />
            </svg>
        );
    }
    if (domain === "performance") {
        return <SetlistIcon />;
    }
    if (domain === "credits") {
        return (
            <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="m5 19 3.5-.8L19 7.7 16.3 5 5.8 15.5 5 19ZM14.5 6.8l2.7 2.7" />
            </svg>
        );
    }
    return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
            <rect x="4" y="4" width="6" height="6" /><rect x="14" y="4" width="6" height="6" />
            <rect x="4" y="14" width="6" height="6" /><rect x="14" y="14" width="6" height="6" />
        </svg>
    );
}

export function MobileFeatureToolbar({
    controls,
    onBack,
    onOpenFilters,
    filterCount = 0,
}: {
    controls: FocusCardControls;
    onBack: () => void;
    onOpenFilters?: () => void;
    filterCount?: number;
}) {
    const domains = controls.featureDomains.filter((domain) => domain.key !== "all");
    return (
        <div className="explore-mobile-feature-toolbar">
            <button
                type="button"
                className="explore-mobile-feature-back"
                onClick={onBack}
                aria-label="一覧を閉じる"
            >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M6 6l12 12M18 6 6 18" />
                </svg>
                <span>閉じる</span>
            </button>
            {onOpenFilters ? (
                <button
                    type="button"
                    className="explore-mobile-feature-filter"
                    onClick={onOpenFilters}
                    aria-label="表示と絞り込みを開く"
                >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M4 5h16l-6.2 7.1V19l-3.6-1.8v-5.1L4 5Z" />
                    </svg>
                    {filterCount > 0 ? <em>{filterCount}</em> : null}
                </button>
            ) : null}
            <nav aria-label="一覧のカテゴリを切り替える">
                {domains.map((domain) => (
                    <button
                        type="button"
                        key={domain.key}
                        data-domain={domain.key}
                        className={controls.activeDomainKey === domain.key ? "is-active" : ""}
                        aria-pressed={controls.activeDomainKey === domain.key}
                        onClick={() => controls.onDomain(domain)}
                    >
                        <ExploreDomainIcon domain={domain.key} />
                        <span>{domain.label}</span>
                    </button>
                ))}
            </nav>
        </div>
    );
}

export function LandscapeExploreSideMenu({
    scene,
    feature,
    controls,
    eventTagOptions,
    selectedEventTags,
    onEventTagToggle,
    onEventTagsClear,
    open: controlledOpen,
    onOpenChange,
}: {
    scene: ExploreScene;
    feature: ExploreFeature | null;
    controls: FocusCardControls;
    eventTagOptions: ExploreEventTagOption[];
    selectedEventTags: string[];
    onEventTagToggle: (tag: string) => void;
    onEventTagsClear: () => void;
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
}) {
    const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
    const expanded = controlledOpen ?? uncontrolledOpen;
    const setExpanded = onOpenChange ?? setUncontrolledOpen;
    const activeDomain = activeDomainForControls(controls);
    const activeFilterCount = Object.values(controls.activeFeatureFilters).filter(
        (value) => value !== null && value !== undefined,
    ).length + selectedEventTags.length;
    const resultCount = feature
        ? featureNodes(scene, feature, controls.activeFeatureFilters).length
        : 0;
    const showsEventTags = Boolean(
        feature &&
        exploreRelationUsesEventTags(feature.relation) &&
        eventTagOptions.length > 0,
    );
    const contextControls: FocusCardControls = {
        ...controls,
        onFeature: (nextFeature) => {
            controls.onFeature(nextFeature);
            setExpanded(false);
        },
        onFeatureView: (view) => {
            controls.onFeatureView(view);
            setExpanded(false);
        },
        onFeatureFilter: (key, value) => {
            controls.onFeatureFilter(key, value);
            setExpanded(false);
        },
    };
    const contextLabel = `${activeDomain?.label ?? "全体"}の表示設定`;

    return (
        <>
            {expanded ? (
                <button
                    type="button"
                    className="explore-landscape-side-scrim"
                    onClick={() => setExpanded(false)}
                    aria-label="表示メニューの外側を閉じる"
                />
            ) : null}
            {expanded ? (
                <section
                    className="explore-landscape-context-menu"
                    role="dialog"
                    aria-labelledby="explore-landscape-context-title"
                >
                    <header>
                        <div>
                            <small>表示・絞り込み</small>
                            <strong id="explore-landscape-context-title">{activeDomain?.label ?? "全体"}</strong>
                        </div>
                        {activeFilterCount > 0 ? <em>{activeFilterCount}条件</em> : null}
                        <button type="button" onClick={() => setExpanded(false)} aria-label={`${contextLabel}を閉じる`}>
                            <span aria-hidden="true">×</span>
                            閉じる
                        </button>
                    </header>
                    <div
                        className={`explore-landscape-context-body${showsEventTags ? " has-event-tags" : ""}`}
                    >
                        {showsEventTags ? (
                            <EventTagFilter
                                options={eventTagOptions}
                                selected={selectedEventTags}
                                resultCount={resultCount}
                                onToggle={onEventTagToggle}
                                onClear={onEventTagsClear}
                                onDone={() => setExpanded(false)}
                            />
                        ) : null}
                        <div className="explore-landscape-context-settings">
                            <FeaturePanelNavigation controls={contextControls} />
                            {feature ? <FeatureFacetFilters scene={scene} feature={feature} controls={contextControls} /> : null}
                            {!showsEventTags && activeDomain?.key === "all" ? (
                                <p>カテゴリのアイコンから、見る情報を選べます。</p>
                            ) : null}
                        </div>
                    </div>
                </section>
            ) : null}
            <aside
                className={`explore-landscape-side-menu${expanded ? " is-context-open" : ""}`}
                aria-label="表示メニュー"
            >
                <nav className="explore-landscape-side-domains" aria-label="見る情報領域を選ぶ">
                    {controls.featureDomains.map((domain) => (
                        <button
                            type="button"
                            key={domain.key}
                            className={controls.activeDomainKey === domain.key ? "is-active" : ""}
                            aria-pressed={controls.activeDomainKey === domain.key}
                            aria-label={`${domain.label}${controls.overviewActive ? "" : `${domain.count.toLocaleString("ja-JP")}件`}を見る${domain.key === activeDomain?.key && activeFilterCount > 0 ? `、${activeFilterCount}条件で絞り込み中` : ""}`}
                            onClick={() => {
                                controls.onDomain(domain);
                            }}
                        >
                            <ExploreDomainIcon domain={domain.key} />
                            <span>{domain.label}</span>
                            {!controls.overviewActive ? <sup>{domain.count.toLocaleString("ja-JP")}</sup> : null}
                            {domain.key === activeDomain?.key && activeFilterCount > 0 ? (
                                <i className="explore-landscape-side-filter-badge" aria-hidden="true">
                                    {activeFilterCount}
                                </i>
                            ) : null}
                        </button>
                    ))}
                </nav>
                <div className="explore-landscape-side-actions">
                    <button
                        type="button"
                        onClick={controls.onPreviousViewpoint}
                        aria-label="1個前の視点に戻る"
                        disabled={!controls.canReturnToPreviousViewpoint}
                    >
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m10 7-5 5 5 5M5 12h8a6 6 0 0 1 6 6" /></svg>
                        <span>前の視点</span>
                    </button>
                </div>
            </aside>
        </>
    );
}

function StructuredHeaderActions({
    countLabel,
    onOpenFilters,
    onClose,
    filterCount = 0,
}: {
    countLabel: string;
    onOpenFilters?: () => void;
    onClose?: () => void;
    filterCount?: number;
}) {
    return (
        <div className="explore-structured-header-actions">
            <small>{countLabel}</small>
            {onOpenFilters ? (
                <button
                    type="button"
                    className="explore-structured-filter-button"
                    onClick={onOpenFilters}
                    aria-label="表示と絞り込みを開く"
                >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M4 5h16l-6.2 7.1V19l-3.6-1.8v-5.1L4 5Z" />
                    </svg>
                    {filterCount > 0 ? <em>{filterCount}</em> : null}
                </button>
            ) : null}
            {onClose ? (
                <button
                    type="button"
                    className="explore-structured-close-button"
                    onClick={onClose}
                    aria-label="表を閉じる"
                >
                    <span aria-hidden="true">×</span>
                    閉じる
                </button>
            ) : null}
        </div>
    );
}

const selectedFacetValue = (
    filters: ExploreFeatureFilters,
    key: ExploreFeatureFacetKey,
): string | number | null => {
    const value = filters[key];
    return typeof value === "boolean" ? null : value ?? null;
};

function FeatureFacetFilters({
    scene,
    feature,
    controls,
}: {
    scene: ExploreScene;
    feature: ExploreFeature;
    controls: FocusCardControls;
}) {
    const facets = featureFacets(scene, feature);
    if (facets.length === 0) return null;
    return (
        <div className="explore-feature-facets" aria-label="表示内容を絞り込む">
            {facets.map((facet) => {
                const selected = selectedFacetValue(
                    controls.activeFeatureFilters,
                    facet.key,
                );
                return (
                    <div key={facet.key} className="explore-feature-facet-row">
                        <strong>{facet.label}</strong>
                        <div>
                            {facet.options.map((option) => {
                                const active = option.value === selected;
                                return (
                                    <button
                                        type="button"
                                        key={`${facet.key}:${String(option.value)}`}
                                        className={active ? "is-active" : ""}
                                        aria-pressed={active}
                                        onClick={() =>
                                            controls.onFeatureFilter(
                                                facet.key,
                                                option.value,
                                            )
                                        }
                                    >
                                        {option.label}
                                        <small>{option.count.toLocaleString("ja-JP")}</small>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                );
            })}
        </div>
    );
}

function ExploreMapPanel({
    scene,
    feature,
    controls,
    onFocus,
    eventTagOptions,
    selectedEventTags,
    onEventTagToggle,
    onEventTagsClear,
    desktop,
    mobile,
    onOpenFilters,
}: {
    scene: ExploreScene;
    feature: ExploreFeature;
    controls: FocusCardControls;
    onFocus: (ref: ExploreEntityRef) => void;
    eventTagOptions: ExploreEventTagOption[];
    selectedEventTags: string[];
    onEventTagToggle: (tag: string) => void;
    onEventTagsClear: () => void;
    desktop: boolean;
    mobile: boolean;
    onOpenFilters?: () => void;
}) {
    const rows = buildExplorePrefectureRows(
        scene,
        feature,
        controls.activeFeatureFilters,
    );
    const events = buildExplorePrefectureEvents(
        scene,
        feature,
        controls.activeFeatureFilters,
    );
    return (
        <section
            className={`explore-structured-table${desktop ? " is-desktop" : ""}`}
            aria-label={`${feature.label}の都道府県地図`}
        >
            {!mobile ? <FeaturePanelNavigation controls={controls} /> : null}
            <header>
                <span>地域分布</span>
                <strong>{feature.label}</strong>
                <StructuredHeaderActions
                    countLabel={`${rows.length.toLocaleString("ja-JP")}都道府県`}
                    onOpenFilters={onOpenFilters}
                    onClose={desktop ? controls.onClosePanel : undefined}
                    filterCount={Object.values(controls.activeFeatureFilters).filter((value) => value != null).length + selectedEventTags.length}
                />
            </header>
            {!mobile ? <FeatureFacetFilters scene={scene} feature={feature} controls={controls} /> : null}
            {!onOpenFilters && exploreRelationUsesEventTags(feature.relation) && eventTagOptions.length > 0 ? (
                <EventTagFilter
                    options={eventTagOptions}
                    selected={selectedEventTags}
                    resultCount={featureNodes(scene, feature, controls.activeFeatureFilters).length}
                    onToggle={onEventTagToggle}
                    onClear={onEventTagsClear}
                />
            ) : null}
            <div className="explore-feature-map-wrap">
                {rows.length > 0 ? (
                    <DetailPrefectureMap
                        className="explore-height-fit-map"
                        title={scene.focus.label}
                        subtitle="都道府県別の登録実績"
                        countUnit={feature.relation === "events" || feature.relation === "performances" ? "公演" : "回"}
                        rows={rows}
                        events={events}
                        onOpenEvent={(eventId) => onFocus({ kind: "event", id: eventId })}
                        maxItems={8}
                        summaryPlacement="sidebar"
                    />
                ) : (
                    <p className="explore-feature-empty">
                        この絞り込みで地図に表示できる都道府県情報はありません。
                    </p>
                )}
            </div>
        </section>
    );
}

function ExploreSetlistPanel({
    scene,
    feature,
    controls,
    onFocus,
    desktop,
    mobile,
    onOpenFilters,
}: {
    scene: ExploreScene;
    feature: ExploreFeature;
    controls: FocusCardControls;
    onFocus: (ref: ExploreEntityRef) => void;
    desktop: boolean;
    mobile: boolean;
    onOpenFilters?: () => void;
}) {
    const entries = [...scene.nodes]
        .filter((node) => node.relation === "setlist")
        .sort(
            (left, right) =>
                (left.order ?? Number.MAX_SAFE_INTEGER) -
                    (right.order ?? Number.MAX_SAFE_INTEGER) ||
                left.key.localeCompare(right.key),
        );
    return (
        <section
            className={`explore-structured-table${desktop ? " is-desktop" : ""}`}
            aria-label={`${feature.label}の曲順`}
        >
            {!mobile ? <FeaturePanelNavigation controls={controls} /> : null}
            <header>
                <span>曲順</span>
                <strong>{scene.setlistLabel ?? feature.label}</strong>
                <StructuredHeaderActions
                    countLabel={`${entries.length.toLocaleString("ja-JP")}曲`}
                    onOpenFilters={onOpenFilters}
                    onClose={desktop ? controls.onClosePanel : undefined}
                    filterCount={Object.values(controls.activeFeatureFilters).filter((value) => value != null).length}
                />
            </header>
            <PerformancePicker controls={controls} />
            <div className="explore-setlist-panel-scroll">
                <ol className="explore-setlist-panel-list">
                    {entries.map((node, index) => {
                        const order = String(index + 1).padStart(2, "0");
                        const content = (
                            <>
                                <span className="explore-setlist-number">{order}</span>
                                <span className="explore-setlist-song">
                                    <small>{node.kicker}</small>
                                    <strong>{node.label}</strong>
                                </span>
                                <span className="explore-setlist-meta">{node.meta}</span>
                                <span className="explore-setlist-open" aria-hidden="true">
                                    {node.ref ? "↗" : "—"}
                                </span>
                            </>
                        );
                        return (
                            <li key={node.key}>
                                {node.ref ? (
                                    <button
                                        type="button"
                                        className="explore-setlist-row"
                                        onClick={() => onFocus(node.ref!)}
                                        aria-label={`${node.label}を中心に見る`}
                                    >
                                        {content}
                                    </button>
                                ) : (
                                    <div className="explore-setlist-row">{content}</div>
                                )}
                            </li>
                        );
                    })}
                </ol>
            </div>
        </section>
    );
}

export function ExploreActiveFeaturePanel({
    scene,
    feature,
    view,
    controls,
    onFocus,
    eventTagOptions,
    selectedEventTags,
    onEventTagToggle,
    onEventTagsClear,
    desktop = false,
    mobile = false,
    onOpenFilters,
}: {
    scene: ExploreScene;
    feature: ExploreFeature;
    view: ExploreFeatureViewKey;
    controls: FocusCardControls;
    onFocus: (ref: ExploreEntityRef) => void;
    eventTagOptions: ExploreEventTagOption[];
    selectedEventTags: string[];
    onEventTagToggle: (tag: string) => void;
    onEventTagsClear: () => void;
    desktop?: boolean;
    mobile?: boolean;
    onOpenFilters?: () => void;
}) {
    if (view === "setlist") {
        return (
            <ExploreSetlistPanel
                scene={scene}
                feature={feature}
                controls={controls}
                onFocus={onFocus}
                desktop={desktop}
                mobile={mobile}
                onOpenFilters={onOpenFilters}
            />
        );
    }
    if (view === "map") {
        return (
            <ExploreMapPanel
                scene={scene}
                feature={feature}
                controls={controls}
                onFocus={onFocus}
                eventTagOptions={eventTagOptions}
                selectedEventTags={selectedEventTags}
                onEventTagToggle={onEventTagToggle}
                onEventTagsClear={onEventTagsClear}
                desktop={desktop}
                mobile={mobile}
                onOpenFilters={onOpenFilters}
            />
        );
    }
    return (
        <ExploreRelationTable
            scene={scene}
            feature={feature}
            view={view}
            controls={controls}
            onFocus={onFocus}
            eventTagOptions={eventTagOptions}
            selectedEventTags={selectedEventTags}
            onEventTagToggle={onEventTagToggle}
            onEventTagsClear={onEventTagsClear}
            desktop={desktop}
            mobile={mobile}
            onOpenFilters={onOpenFilters}
        />
    );
}

function ExploreRelationTable({
    scene,
    feature,
    view,
    controls,
    onFocus,
    eventTagOptions = [],
    selectedEventTags = [],
    onEventTagToggle,
    onEventTagsClear,
    desktop = false,
    mobile = false,
    onOpenFilters,
}: {
    scene: ExploreScene;
    feature: ExploreFeature;
    view: ExploreFeatureViewKey;
    controls: FocusCardControls;
    onFocus: (ref: ExploreEntityRef) => void;
    eventTagOptions?: ExploreEventTagOption[];
    selectedEventTags?: string[];
    onEventTagToggle?: (tag: string) => void;
    onEventTagsClear?: () => void;
    desktop?: boolean;
    mobile?: boolean;
    onOpenFilters?: () => void;
}) {
    const relation = feature.relation as ExploreRelation;
    const baseNodes = useMemo(
        () => sortedFeatureNodes(
            scene,
            feature,
            view,
            controls.activeFeatureFilters,
        ),
        [controls.activeFeatureFilters, feature, scene, view],
    );
    const columns = useMemo(
        () => relationTableColumns(scene, feature, view),
        [feature, scene, view],
    );
    const [sort, setSort] = useState<RelationTableSort | null>(null);
    const sortScope = `${feature.key}:${view}`;
    const activeSort = sort?.scope === sortScope ? sort : null;
    const nodes = useMemo(() => {
        if (!activeSort) return baseNodes;
        const selectedSort = activeSort;
        const direction = selectedSort.direction === "asc" ? 1 : -1;
        return baseNodes
            .map((node, originalIndex) => ({ node, originalIndex }))
            .sort((left, right) => {
                const leftValue = relationTableSortValue(left.node, selectedSort.key, left.originalIndex);
                const rightValue = relationTableSortValue(right.node, selectedSort.key, right.originalIndex);
                const compared = typeof leftValue === "number" && typeof rightValue === "number"
                    ? leftValue - rightValue
                    : String(leftValue).localeCompare(String(rightValue), "ja", {
                          numeric: true,
                          sensitivity: "base",
                      });
                return compared * direction || left.originalIndex - right.originalIndex;
            })
            .map(({ node }) => node);
    }, [activeSort, baseNodes]);
    const [columnWidths, setColumnWidths] = useState<Record<string, number>>({});
    const resizingRef = useRef<{ key: string; startX: number; startWidth: number } | null>(null);
    const resizeColumn = (event: ReactPointerEvent<HTMLButtonElement>, column: RelationTableColumn) => {
        const resizing = resizingRef.current;
        if (!resizing || resizing.key !== column.key) return;
        const width = Math.max(column.minWidth, resizing.startWidth + event.clientX - resizing.startX);
        setColumnWidths((current) => ({ ...current, [column.key]: width }));
    };
    const tableWidth = columns.reduce(
        (total, column) => total + (columnWidths[column.key] ?? column.width),
        0,
    );
    const fluidTable = columns.length <= 4 && Object.keys(columnWidths).length === 0;
    const rowRenderScope = [
        sortScope,
        activeSort?.key ?? "default",
        activeSort?.direction ?? "default",
        JSON.stringify(controls.activeFeatureFilters),
        selectedEventTags.join("|"),
    ].join(":");
    if (mobile) {
        return (
            <div className="explore-mobile-filtered-panel">
                {!onOpenFilters && exploreRelationUsesEventTags(relation) && eventTagOptions.length > 0 ? (
                    <EventTagFilter
                        options={eventTagOptions}
                        selected={selectedEventTags}
                        resultCount={nodes.length}
                        onToggle={onEventTagToggle}
                        onClear={onEventTagsClear}
                    />
                ) : null}
                <MobileExploreDataPanel
                    title={feature.label}
                    eyebrow={view === "timeline" ? "時間順" : "探索リスト"}
                    nodes={nodes}
                    resetKey={rowRenderScope}
                    dense={relation === "setlist"}
                    columns={columns.map((column) => ({
                        ...column,
                        value: column.mobileValue ?? column.value,
                        textValue: (node, index) => column.mobileValue?.(node, index) ?? relationTableColumnText(column, node, index),
                    }))}
                    onFocus={onFocus}
                />
            </div>
        );
    }
    return (
        <section
            className={`explore-structured-table${desktop ? " is-desktop" : ""}`}
            aria-label={`${feature.label}の${view === "timeline" ? "年表" : "一覧"}`}
        >
            <FeaturePanelNavigation controls={controls} />
            <header>
                <span>{view === "timeline" ? "時間順" : "整列した一覧"}</span>
                <strong>{feature.label}</strong>
                <StructuredHeaderActions
                    countLabel={`${nodes.length.toLocaleString("ja-JP")}件`}
                    onOpenFilters={onOpenFilters}
                    onClose={desktop ? controls.onClosePanel : undefined}
                    filterCount={Object.values(controls.activeFeatureFilters).filter((value) => value != null).length + selectedEventTags.length}
                />
            </header>
            <FeatureFacetFilters scene={scene} feature={feature} controls={controls} />
            {!onOpenFilters && exploreRelationUsesEventTags(relation) && eventTagOptions.length > 0 ? (
                <EventTagFilter
                    options={eventTagOptions}
                    selected={selectedEventTags}
                    resultCount={nodes.length}
                    onToggle={onEventTagToggle}
                    onClear={onEventTagsClear}
                />
            ) : null}
            <div className="explore-structured-table-scroll">
                <table style={{ width: fluidTable ? "100%" : `${tableWidth}px` }}>
                    <colgroup>
                        {columns.map((column) => (
                            <col
                                key={column.key}
                                style={{
                                    width: fluidTable
                                        ? `${(column.width / tableWidth) * 100}%`
                                        : `${columnWidths[column.key] ?? column.width}px`,
                                }}
                            />
                        ))}
                    </colgroup>
                    <thead>
                        <tr>
                            {columns.map((column, index) => (
                                <th
                                    scope="col"
                                    key={column.key}
                                    data-column={column.key}
                                    data-numeric={column.numeric || undefined}
                                    aria-sort={
                                        activeSort?.key === column.key
                                            ? activeSort?.direction === "asc"
                                                ? "ascending"
                                                : "descending"
                                            : "none"
                                    }
                                >
                                    <button
                                        type="button"
                                        className="explore-table-sort"
                                        onClick={() =>
                                            setSort((current) => ({
                                                scope: sortScope,
                                                key: column.key,
                                                direction:
                                                    current?.scope === sortScope &&
                                                    current.key === column.key &&
                                                    current.direction === "asc"
                                                        ? "desc"
                                                        : "asc",
                                            }))
                                        }
                                    >
                                        <span>{column.label}</span>
                                        <i aria-hidden="true">
                                            {activeSort?.key === column.key
                                                ? activeSort?.direction === "asc" ? "▲" : "▼"
                                                : "↕"}
                                        </i>
                                    </button>
                                    {index > 0 ? (
                                        <button
                                            type="button"
                                            className="explore-column-resizer"
                                            aria-label={`${column.label}列の幅を変更`}
                                            onPointerDown={(event) => {
                                                event.currentTarget.setPointerCapture(event.pointerId);
                                                resizingRef.current = {
                                                    key: column.key,
                                                    startX: event.clientX,
                                                    startWidth: columnWidths[column.key] ?? column.width,
                                                };
                                            }}
                                            onPointerMove={(event) => resizeColumn(event, column)}
                                            onPointerUp={() => {
                                                resizingRef.current = null;
                                            }}
                                            onPointerCancel={() => {
                                                resizingRef.current = null;
                                            }}
                                        />
                                    ) : null}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <ProgressiveTableBody
                        key={rowRenderScope}
                        nodes={nodes}
                        columns={columns}
                        onFocus={onFocus}
                        batchSize={mobile ? MOBILE_TABLE_ROW_BATCH : TABLE_ROW_BATCH}
                    />
                </table>
            </div>
        </section>
    );
}

function EventTagFilter({
    options,
    selected,
    resultCount,
    onToggle,
    onClear,
    onDone,
    embedded = false,
}: {
    options: ExploreEventTagOption[];
    selected: string[];
    resultCount: number;
    onToggle?: (tag: string) => void;
    onClear?: () => void;
    onDone?: () => void;
    embedded?: boolean;
}) {
    const [open, setOpen] = useState(false);
    const previewTags = selected.length > 0
        ? selected.slice(0, 3)
        : options.slice(0, 3).map((option) => option.name);
    const previewRemainder = Math.max(0, (selected.length > 0 ? selected.length : options.length) - previewTags.length);

    useEffect(() => {
        if (!open) return;
        const closeOnEscape = (event: KeyboardEvent) => {
            if (event.key === "Escape") setOpen(false);
        };
        window.addEventListener("keydown", closeOnEscape);
        return () => window.removeEventListener("keydown", closeOnEscape);
    }, [open]);

    const panel = (
        <section
            className={`explore-event-tag-dialog${embedded ? " is-embedded" : ""}`}
            role={embedded ? "group" : "dialog"}
            aria-modal={embedded ? undefined : true}
            aria-labelledby="explore-event-tag-title"
        >
            <header>
                <div>
                    <small>選ぶとすぐ反映されます</small>
                    <h2 id="explore-event-tag-title">イベントタグ</h2>
                </div>
                <strong>{resultCount.toLocaleString("ja-JP")}件</strong>
                {!embedded ? (
                    <button
                        type="button"
                        className="explore-event-tag-dialog-close"
                        onClick={() => setOpen(false)}
                        aria-label="タグ絞り込みを閉じる"
                    >
                        ×
                    </button>
                ) : null}
            </header>
            <div className="explore-event-tag-dialog-options">
                {options.map((option) => {
                    const active = selected.includes(option.name);
                    return (
                        <button
                            type="button"
                            key={option.name}
                            className={active ? "is-active" : ""}
                            aria-pressed={active}
                            onClick={() => onToggle?.(option.name)}
                        >
                            <span>{option.name}</span>
                            <small>{option.count.toLocaleString("ja-JP")}件</small>
                            <b aria-hidden="true">{active ? "✓" : "+"}</b>
                        </button>
                    );
                })}
            </div>
            <footer>
                <button type="button" onClick={onClear} disabled={selected.length === 0}>
                    すべて解除
                </button>
                <button
                    type="button"
                    className="is-primary"
                    onClick={() => {
                        setOpen(false);
                        onDone?.();
                    }}
                >
                    結果を見る
                </button>
            </footer>
        </section>
    );

    if (embedded) {
        return (
            <div className="explore-event-tag-filter is-embedded" aria-label="イベントタグで絞り込む">
                {panel}
            </div>
        );
    }

    return (
        <>
            <div className="explore-event-tag-filter" aria-label="イベントタグで絞り込む">
                <button
                    type="button"
                    className="explore-event-tag-trigger"
                    onClick={() => setOpen(true)}
                    aria-haspopup="dialog"
                    aria-label="イベントタグで絞り込む"
                >
                    <span className="explore-event-tag-trigger-copy">
                        <strong>イベントタグ</strong>
                        <small>
                            {selected.length > 0
                                ? `${selected.length}個選択・${resultCount.toLocaleString("ja-JP")}件`
                                : `${options.length.toLocaleString("ja-JP")}タグから絞り込む`}
                        </small>
                    </span>
                    <span className="explore-event-tag-preview" aria-label={selected.length > 0 ? "選択中のタグ" : "利用できるタグの例"}>
                        {previewTags.map((tag) => <i key={tag}>{tag}</i>)}
                        {previewRemainder > 0 ? <i>ほか{previewRemainder}</i> : null}
                    </span>
                    <b aria-hidden="true">›</b>
                </button>
            </div>
            {open ? createPortal(
                <div
                    className="explore-event-tag-backdrop"
                    role="presentation"
                    onClick={(event) => {
                        if (event.target === event.currentTarget) setOpen(false);
                    }}
                >
                    {panel}
                </div>,
                document.body,
            ) : null}
        </>
    );
}

export function MobileExploreView({
    scene,
    activeRelation,
    controls,
    eventTagOptions,
    selectedEventTags,
    onEventTagToggle,
    onEventTagsClear,
    onFocus,
}: {
    scene: ExploreScene;
    activeRelation: ExploreRelation | null;
    controls: FocusCardControls;
    eventTagOptions: ExploreEventTagOption[];
    selectedEventTags: string[];
    onEventTagToggle: (tag: string) => void;
    onEventTagsClear: () => void;
    onFocus: (ref: ExploreEntityRef) => void;
}) {
    const activeFeature = activeFeatureForControls(controls);
    return (
        <div className="explore-mobile-directory">
            <article className="explore-mobile-focus">
                <small>{scene.focus.kicker}</small>
                {controls.hasSongMedia ? (
                    <div className="explore-mobile-media-actions" aria-label="楽曲の再生">
                        <button type="button" onClick={controls.onListen} aria-label="楽曲を聴く">
                            <span aria-hidden="true">♪</span> 聴く
                        </button>
                        <button type="button" onClick={controls.onWatch} aria-label="映像を観る">
                            <span aria-hidden="true">▶</span> 観る
                        </button>
                    </div>
                ) : null}
                <h1>{scene.focus.label}</h1>
                <p>{scene.focus.meta}</p>
                {scene.metrics.length > 0 ? <div className="explore-mobile-metrics">
                    {scene.metrics.map((metric) => (
                        <div key={metric.label}>
                            <small>{metric.label}</small>
                            <strong>{metric.value}</strong>
                            {metric.description ? <span>{metric.description}</span> : null}
                        </div>
                    ))}
                </div> : null}
                <DetailCardFeatureDomains controls={controls} />
                {scene.cardFacts?.length ? (
                    <DetailCardFacts facts={scene.cardFacts} onFocus={onFocus} />
                ) : null}
                <DetailCardActions controls={controls} />
            </article>

            {activeRelation && activeFeature ? (
                <ExploreActiveFeaturePanel
                    scene={scene}
                    feature={activeFeature}
                    view={controls.activeFeatureView}
                    controls={controls}
                    eventTagOptions={eventTagOptions}
                    selectedEventTags={selectedEventTags}
                    onEventTagToggle={onEventTagToggle}
                    onEventTagsClear={onEventTagsClear}
                    onFocus={onFocus}
                />
            ) : (
                <div className="explore-mobile-groups">
                    {controls.featureDomains
                        .filter((domain) => domain.key !== "all")
                        .flatMap((domain) =>
                            domain.features
                                .filter((feature) => feature.relation !== "setlist")
                                .map((feature) => {
                                    const nodes = sortedFeatureNodes(
                                        scene,
                                        feature,
                                        "list",
                                    ).filter((node) => Boolean(node.ref)).slice(0, 5);
                                    if (nodes.length === 0) return null;
                                    return (
                                        <section key={`${domain.key}:${feature.key}`}>
                                            <header>
                                                <strong>
                                                    <small>{domain.label}</small>
                                                    {feature.label}
                                                </strong>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        controls.onDomain(domain);
                                                        controls.onFeature(feature);
                                                    }}
                                                >
                                                    {controls.overviewActive
                                                        ? "開く"
                                                        : `${feature.count.toLocaleString("ja-JP")}件を開く`}
                                                </button>
                                            </header>
                                            <div>
                                                {nodes.map((node) => (
                                                    <button
                                                        type="button"
                                                        key={node.key}
                                                        onClick={() => onFocus(node.ref!)}
                                                    >
                                                        <span><small>{node.kicker}</small><strong>{node.label}</strong></span>
                                                        <em>{node.meta}</em>
                                                    </button>
                                                ))}
                                            </div>
                                        </section>
                                    );
                                }),
                        )}
                </div>
            )}
        </div>
    );
}

export function DetailCardFacts({
    facts,
    onFocus,
}: {
    facts: NonNullable<ExploreScene["cardFacts"]>;
    onFocus: (ref: ExploreEntityRef) => void;
}) {
    return (
        <div className="explore-card-facts" aria-label="次に探索できる情報">
            <div className="explore-card-facts-heading">
                <span>次に見てみる</span>
                <i aria-hidden="true" />
            </div>
            <div className="explore-card-facts-grid">
                {facts.slice(0, 4).map((fact, index) => {
                    const content = (
                        <>
                            <small>{fact.label}</small>
                            <strong>{fact.value}</strong>
                            <em>{fact.detail}</em>
                            {fact.ref ? <i aria-hidden="true">見る</i> : null}
                        </>
                    );
                    return fact.ref ? (
                        <button
                            type="button"
                            key={`${fact.label}:${fact.value}:${index}`}
                            onClick={() => onFocus(fact.ref!)}
                            aria-label={`${fact.label}: ${fact.value}を中心に見る`}
                        >
                            {content}
                        </button>
                    ) : (
                        <div key={`${fact.label}:${fact.value}:${index}`}>{content}</div>
                    );
                })}
            </div>
        </div>
    );
}

export function DetailCardActions({
    controls,
    compact = false,
    toolbar = false,
}: {
    controls: FocusCardControls;
    compact?: boolean;
    toolbar?: boolean;
}) {
    return (
        <div
            className={`explore-card-actions${toolbar ? " is-toolbar" : ""}`}
            aria-label="現在の視点の操作"
        >
            {controls.canReturnToPreviousViewpoint ? (
                <button type="button" onClick={controls.onBack} aria-label="前の視点へ戻る">
                    {toolbar ? <span aria-hidden="true">↶</span> : null}
                    <small>{compact || toolbar ? "戻る" : "前の視点へ戻る"}</small>
                </button>
            ) : null}
            {controls.parentEventRef && controls.onParentEvent ? (
                <button type="button" onClick={controls.onParentEvent} aria-label="この公演のイベントへ戻る">
                    {toolbar ? <span aria-hidden="true">↖</span> : null}
                    <small>{compact || toolbar ? "イベント" : "この公演のイベントへ"}</small>
                </button>
            ) : null}
            {controls.hasSetlist ? (
                <button
                    type="button"
                    className={controls.setlistActive ? "is-active" : ""}
                    onClick={controls.onSetlist}
                    aria-label="セットリストを見る"
                >
                    <SetlistIcon className="explore-setlist-icon" />
                    <small>{compact || toolbar ? "セトリ" : "セットリストを見る"}</small>
                </button>
            ) : null}
            {controls.hasDetail ? (
                <button type="button" onClick={controls.onDetail} aria-label="従来の詳細を見る">
                    {toolbar ? <span aria-hidden="true">↗</span> : null}
                    <small>{compact || toolbar ? "詳細" : "詳細ページを開く"}</small>
                </button>
            ) : null}
            <button
                type="button"
                className={controls.overviewActive ? "is-active" : ""}
                onClick={controls.onOverview}
                aria-label="ハロー！プロジェクト全体へ戻る"
            >
                {toolbar ? <span aria-hidden="true">◎</span> : null}
                <small>{compact || toolbar ? "全体" : "ハロプロ全体へ"}</small>
            </button>
        </div>
    );
}

export function DetailCardFeatureDomains({
    controls,
    toolbar = false,
}: {
    controls: FocusCardControls;
    toolbar?: boolean;
}) {
    return (
        <div className={`explore-card-domains-shell${toolbar ? " is-toolbar" : ""}`}>
            <span>情報領域</span>
            <nav className="explore-card-domains" aria-label="見る情報領域を選ぶ">
                {controls.featureDomains.map((domain) => {
                    const displayLabel = toolbar && domain.key === "people"
                        ? "人物・グループ"
                        : domain.label;
                    return (
                        <button
                            type="button"
                            key={domain.key}
                            className={controls.activeDomainKey === domain.key ? "is-active" : ""}
                            aria-pressed={controls.activeDomainKey === domain.key}
                            onClick={() => controls.onDomain(domain)}
                            aria-label={`${displayLabel}${controls.overviewActive ? "" : `${domain.count}件`}を見る`}
                        >
                            <span>{displayLabel}</span>
                            {!controls.overviewActive ? <sup>{domain.count.toLocaleString("ja-JP")}</sup> : null}
                        </button>
                    );
                })}
            </nav>
        </div>
    );
}

function PerformancePicker({ controls }: { controls: FocusCardControls }) {
    if (controls.performanceChoices.length < 2) return null;
    return (
        <label className="explore-performance-picker">
            <span>セットリストを表示する公演</span>
            <select
                value={controls.selectedPerformanceId ?? ""}
                onChange={(event) => controls.onPerformance(Number(event.target.value))}
                aria-label="セットリストを表示する公演を選ぶ"
            >
                {controls.performanceChoices.map((choice) => (
                    <option key={choice.stageId} value={choice.stageId}>
                        {choice.label}｜{choice.venueName}
                    </option>
                ))}
            </select>
        </label>
    );
}
