import { useEffect, useMemo, useRef, useState, type ReactNode, type UIEvent } from "react";

import type { ExploreEntityRef, ExploreNode } from "./exploreTypes";

const COLUMN_COUNT = 2;
const ROW_HEIGHT = 64;
const DENSE_ROW_HEIGHT = 44;
const OVERSCAN = 6;

export type MobileExploreDataColumn = {
    key: string;
    label: string;
    rowHeader?: boolean;
    numeric?: boolean;
    mobilePriority?: number;
    value: (node: ExploreNode, index: number) => ReactNode;
    textValue: (node: ExploreNode, index: number) => string;
};

type MobileExploreDataPanelProps = {
    title: string;
    eyebrow: string;
    nodes: ExploreNode[];
    columns: MobileExploreDataColumn[];
    filters?: ReactNode;
    resetKey: string;
    dense?: boolean;
    onFocus: (ref: ExploreEntityRef) => void;
};

const normalizeComparisonText = (value: string): string =>
    value.normalize("NFKC").replace(/[\s・/／（）()]/gu, "").toLocaleLowerCase("ja-JP");

const mobileRowFields = (
    node: ExploreNode,
    index: number,
    columns: MobileExploreDataColumn[],
): {
    name: ReactNode;
    memberColor: ReactNode | null;
    details: Array<{ key: string; label: string; value: ReactNode }>;
    metric: { label: string; value: ReactNode } | null;
} => {
    const contentColumns = columns.filter((column) => column.key !== "index");
    const nameColumn = contentColumns.find((column) => column.rowHeader) ?? contentColumns[0];
    const memberColorColumn = contentColumns.find((column) => column.key === "color");
    const nameText = nameColumn?.textValue(node, index).trim() || node.label;
    const seen = new Set([normalizeComparisonText(nameText)]);
    const remainingColumns = contentColumns.filter(
        (column) => column !== nameColumn && column !== memberColorColumn,
    );
    const metricColumn = remainingColumns.find((column) => column.numeric);
    const candidateColumns = [
        ...(metricColumn ? [metricColumn] : []),
        ...remainingColumns
            .filter((column) => column !== metricColumn)
            .sort((left, right) => (right.mobilePriority ?? 0) - (left.mobilePriority ?? 0)),
    ];
    const candidates = candidateColumns.flatMap((column) => {
        const text = column.textValue(node, index).trim();
        if (!text || text === "—" || text === "未登録") return [];
        const normalized = normalizeComparisonText(text);
        if (!normalized || seen.has(normalized)) return [];
        seen.add(normalized);
        return [{ column, text }];
    });
    const metricCandidate = candidates.find(({ column }) => column.numeric) ?? null;
    const details = candidates
        .filter(({ column }) => column !== metricCandidate?.column)
        .slice(0, 2)
        .map(({ column }) => ({
            key: column.key,
            label: column.label,
            value: column.value(node, index),
        }));
    return {
        name: nameColumn?.value(node, index) ?? node.label,
        memberColor: memberColorColumn?.textValue(node, index).trim() &&
            memberColorColumn.textValue(node, index).trim() !== "未登録"
            ? memberColorColumn.value(node, index)
            : null,
        details,
        metric: metricCandidate
            ? {
                  label: metricCandidate.column.label,
                  value: metricCandidate.column.value(node, index),
              }
            : null,
    };
};

export function MobileExploreDataPanel({
    title,
    eyebrow,
    nodes,
    columns,
    filters,
    resetKey,
    dense = false,
    onFocus,
}: MobileExploreDataPanelProps) {
    const viewportRef = useRef<HTMLDivElement>(null);
    const [scrollState, setScrollState] = useState({ key: resetKey, top: 0 });
    const [viewportHeight, setViewportHeight] = useState(320);
    const scrollTop = scrollState.key === resetKey ? scrollState.top : 0;
    const rowHeight = dense ? DENSE_ROW_HEIGHT : ROW_HEIGHT;

    useEffect(() => {
        const viewport = viewportRef.current;
        if (!viewport || typeof ResizeObserver === "undefined") return;
        const observer = new ResizeObserver(([entry]) => {
            setViewportHeight(entry.contentRect.height);
        });
        observer.observe(viewport);
        return () => observer.disconnect();
    }, []);

    const range = useMemo(() => {
        const startRow = Math.max(0, Math.floor(scrollTop / rowHeight) - OVERSCAN);
        const rowCount = Math.ceil(viewportHeight / rowHeight) + OVERSCAN * 2;
        return {
            start: startRow * COLUMN_COUNT,
            end: Math.min(nodes.length, (startRow + rowCount) * COLUMN_COUNT),
        };
    }, [nodes.length, rowHeight, scrollTop, viewportHeight]);
    const visibleNodes = nodes.slice(range.start, range.end);
    const handleScroll = (event: UIEvent<HTMLDivElement>) => {
        setScrollState({ key: resetKey, top: event.currentTarget.scrollTop });
    };

    return (
        <section
            className={`explore-mobile-data-panel${dense ? " is-dense" : ""}`}
            aria-label={`${title}の一覧`}
        >
            <header>
                <span>{eyebrow}</span>
                <strong>{title}</strong>
                <small>{nodes.length.toLocaleString("ja-JP")}件</small>
            </header>
            {filters ? <div className="explore-mobile-data-filters">{filters}</div> : null}
            <div
                key={resetKey}
                ref={viewportRef}
                className="explore-mobile-data-viewport"
                onScroll={handleScroll}
            >
                <div
                    className="explore-mobile-data-spacer"
                    style={{ height: `${Math.ceil(nodes.length / COLUMN_COUNT) * rowHeight}px` }}
                >
                    {visibleNodes.map((node, offset) => {
                        const index = range.start + offset;
                        const fields = mobileRowFields(node, index, columns);
                        const content = (
                            <>
                                <span className="explore-mobile-data-rank">
                                    {String(index + 1).padStart(2, "0")}
                                </span>
                                <span className="explore-mobile-data-copy">
                                    <span className="explore-mobile-data-name">
                                        <strong>{fields.name}</strong>
                                        {fields.memberColor}
                                    </span>
                                    <span className="explore-mobile-data-details">
                                        {fields.details.length > 0
                                            ? fields.details.map((detail) => (
                                                  <small key={detail.key}>
                                                      <b>{detail.label}</b>
                                                      {detail.value}
                                                  </small>
                                              ))
                                            : <small>{node.kicker}</small>}
                                    </span>
                                </span>
                                {fields.metric ? (
                                    <span className="explore-mobile-data-stat">
                                        <strong>{fields.metric.value}</strong>
                                        <small>{fields.metric.label}</small>
                                    </span>
                                ) : null}
                                <span className="explore-mobile-data-open" aria-hidden="true">›</span>
                            </>
                        );
                        const row = Math.floor(index / COLUMN_COUNT);
                        const column = index % COLUMN_COUNT;
                        const style = {
                            width: `${100 / COLUMN_COUNT}%`,
                            transform: `translate(${column * 100}%, ${row * rowHeight}px)`,
                        };
                        return node.ref ? (
                            <button
                                type="button"
                                key={node.key}
                                className="explore-mobile-data-row"
                                style={style}
                                onClick={() => onFocus(node.ref!)}
                                aria-label={`${node.label}を中心に見る`}
                            >
                                {content}
                            </button>
                        ) : (
                            <div
                                key={node.key}
                                className="explore-mobile-data-row is-static"
                                style={style}
                            >
                                {content}
                            </div>
                        );
                    })}
                </div>
            </div>
        </section>
    );
}
