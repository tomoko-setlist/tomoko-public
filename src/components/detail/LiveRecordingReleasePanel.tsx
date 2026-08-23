import { dedupeLiveRecordingReleases } from "../../lib/liveRecordingRelease/dedupe";
import { findEditionForCoverage } from "../../lib/liveRecordingRelease/editionLookup";
import {
    formatCoverageKindLabel,
    formatDistributionKindLabel,
    formatPackageKindLabel,
    formatVideoPlacementLabel,
    parseRelevantEditionsJson,
    withEditionAnchor,
    type LiveRecordingRelevantEdition,
} from "../../lib/liveRecordingRelease/releaseReview";
import { ExternalLinkIcon, SearchIcon, VideoWorkIcon } from "../ui";

import type { LiveRecordingReleaseDetail } from "../../lib/setlistSearchDb/types";

type LiveRecordingReleasePanelProps = {
    releases: LiveRecordingReleaseDetail[];
    title?: string;
    showUnspecifiedStages?: boolean;
};

type InlineProductLinksProps = {
    officialUrl: string;
    title: string;
    distributionKind: string;
};

const buildWebSearchUrl = (query: string): string =>
    `https://www.google.com/search?q=${encodeURIComponent(query)}`;

function InlineProductLinks({ officialUrl, title, distributionKind }: InlineProductLinksProps) {
    return (
        <div className="mt-3 border-t border-ui-default pt-3">
            <div className="grid grid-cols-2 gap-2">
                <a
                    href={officialUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-10 items-center justify-center gap-1 border-2 border-ui-strong bg-ui-surface px-2 py-2 text-center text-[11px] font-bold text-ui-primary hover:bg-ui-subtle"
                >
                    {distributionKind === "FC_LIMITED" ? "公式DVD告知へ" : "UF公式へ"}
                    <ExternalLinkIcon className="h-3 w-3" />
                </a>
                <a
                    href={buildWebSearchUrl(title.trim())}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-10 items-center justify-center gap-1 border-2 border-ui-strong bg-slate-700 px-2 py-2 text-center text-[11px] font-bold text-white hover:bg-slate-800"
                >
                    Web検索
                    <SearchIcon className="h-3 w-3" />
                </a>
            </div>
        </div>
    );
}

const formatReleaseDate = (value: string | null): string => {
    if (!value) return "発売日未設定";
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return value.slice(0, 10);
    return date.toISOString().slice(0, 10);
};

const parseEditions = (json: string): LiveRecordingRelevantEdition[] =>
    parseRelevantEditionsJson(json).editions;

const buildOfficialUrl = (
    baseUrl: string,
    editions: LiveRecordingRelevantEdition[],
    release: LiveRecordingReleaseDetail,
): string => {
    if (release.distributionKind !== "GENERAL_RETAIL") return baseUrl;
    if (baseUrl.includes("#")) return baseUrl;
    const edition = findEditionForCoverage(editions, {
        sourceKey: release.coverageSourceKey,
    });
    if (edition) {
        return withEditionAnchor(baseUrl, editions, edition) ?? baseUrl;
    }
    if (
        Number.isFinite(release.officialEditionAnchorIndex) &&
        release.officialEditionAnchorIndex >= 0
    ) {
        return `${baseUrl}#edition-${release.officialEditionAnchorIndex}`;
    }
    return baseUrl;
};

export function LiveRecordingReleasePanel({
    releases,
    title = "この公演に関連する映像作品",
    showUnspecifiedStages = false,
}: LiveRecordingReleasePanelProps) {
    const visibleReleases = showUnspecifiedStages
        ? dedupeLiveRecordingReleases(releases)
        : releases.filter((release) => release.stageId !== null);
    if (visibleReleases.length === 0) return null;

    return (
        <section className="ui-panel p-4">
            <h2 className="mb-3 flex items-center gap-1.5 text-sm font-bold text-ui-primary">
                <VideoWorkIcon className="h-5 w-5 shrink-0" />
                {title}
            </h2>
            <ul className="space-y-3">
                {visibleReleases.map((release) => {
                    const editions = parseEditions(release.relevantEditionsJson);
                    const officialInfoUrl = buildOfficialUrl(
                        release.officialInfoUrl,
                        editions,
                        release,
                    );
                    return (
                        <li
                            key={release.coverageId}
                            className="border border-ui-subtle-border bg-ui-muted p-3"
                        >
                            <div className="flex items-start gap-3">
                                <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-start justify-between gap-2">
                                        <div className="min-w-0">
                                            <p className="text-sm font-semibold text-ui-primary">
                                                {release.title}
                                            </p>
                                            <p className="mt-1 text-xs text-ui-secondary">
                                                {release.artistLabel} /{" "}
                                                {release.releaseDate
                                                    ? formatReleaseDate(release.releaseDate)
                                                    : release.announcedAt
                                                      ? `告知 ${formatReleaseDate(release.announcedAt)}`
                                                      : "発売日未設定"}
                                            </p>
                                            {release.distributionKind !== "GENERAL_RETAIL" ? (
                                                <p className="mt-1 text-[11px] font-semibold text-violet-700">
                                                    {formatDistributionKindLabel(release.distributionKind)}
                                                    {release.salesDeadline
                                                        ? ` / 受付締切 ${formatReleaseDate(release.salesDeadline)}`
                                                        : ""}
                                                </p>
                                            ) : null}
                                        </div>
                                        <span className="inline-flex border-2 border-ui-strong bg-ui-surface px-2 py-0.5 text-[10px] font-semibold text-ui-secondary">
                                            {formatCoverageKindLabel(
                                                    release.coverageKind as
                                                    | "FULL"
                                                    | "PARTIAL"
                                                    | "DIGEST"
                                                    | "UNKNOWN",
                                            )}
                                        </span>
                                    </div>
                                    {release.stageId === null ? (
                                        <p className="mt-2 text-xs font-semibold text-amber-700">
                                            収録公演未特定
                                        </p>
                                    ) : null}
                                    {editions.length > 0 ? (
                                        <ul className="mt-2 space-y-1 text-xs text-ui-secondary">
                                            {editions.map((edition) => (
                                                <li key={`${release.coverageId}-${edition.label}`}>
                                                    <span className="font-semibold">
                                                        {edition.label}
                                                    </span>
                                                    {edition.catalogNumber ? (
                                                        <span className="text-ui-muted-text">
                                                            {" "}
                                                            ({edition.catalogNumber})
                                                        </span>
                                                    ) : null}
                                                    <span className="text-ui-muted-text">
                                                        {" "}
                                                        / {formatPackageKindLabel(edition.packageKind)} /{" "}
                                                        {formatVideoPlacementLabel(
                                                            edition.videoPlacement,
                                                        )}
                                                    </span>
                                                </li>
                                            ))}
                                        </ul>
                                    ) : null}
                                    <InlineProductLinks
                                        officialUrl={officialInfoUrl}
                                        title={release.title}
                                        distributionKind={release.distributionKind}
                                    />
                                </div>
                            </div>
                        </li>
                    );
                })}
            </ul>
        </section>
    );
}
