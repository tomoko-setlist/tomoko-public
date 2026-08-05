import { findEditionForCoverage } from "../../lib/liveRecordingRelease/editionLookup";
import {
    formatCoverageKindLabel,
    formatPackageKindLabel,
    formatVideoPlacementLabel,
    parseRelevantEditionsJson,
    parseRetailUrlsJson,
    withEditionAnchor,
    type LiveRecordingRelevantEdition,
    type LiveRecordingRetailUrl,
} from "../../lib/liveRecordingRelease/releaseReview";
import { AlbumIcon, ExternalLinkIcon } from "../ui";

import type { LiveRecordingReleaseDetail } from "../../lib/setlistSearchDb/types";

type LiveRecordingReleasePanelProps = {
    releases: LiveRecordingReleaseDetail[];
    title?: string;
    showUnspecifiedStages?: boolean;
};

const formatReleaseDate = (value: string | null): string => {
    if (!value) return "発売日未設定";
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return value.slice(0, 10);
    return date.toISOString().slice(0, 10);
};

const parseEditions = (json: string): LiveRecordingRelevantEdition[] =>
    parseRelevantEditionsJson(json).editions;

const parseRetailUrls = (json: string | null): LiveRecordingRetailUrl[] =>
    json ? parseRetailUrlsJson(json).retailUrls : [];

const buildOfficialUrl = (
    baseUrl: string,
    editions: LiveRecordingRelevantEdition[],
    release: LiveRecordingReleaseDetail,
): string => {
    if (baseUrl.includes("#")) return baseUrl;
    const edition = findEditionForCoverage(editions, {
        sourceKey: release.coverageSourceKey,
    });
    if (edition) {
        return withEditionAnchor(baseUrl, editions, edition as LiveRecordingRelevantEdition) ?? baseUrl;
    }
    if (release.officialEditionAnchorIndex > 0) {
        return `${baseUrl}#edition-${release.officialEditionAnchorIndex}`;
    }
    return baseUrl;
};

export function LiveRecordingReleasePanel({
    releases,
    title = "この公演を収録した商品",
    showUnspecifiedStages = false,
}: LiveRecordingReleasePanelProps) {
    const visibleReleases = showUnspecifiedStages
        ? releases
        : releases.filter((release) => release.stageId !== null);
    if (visibleReleases.length === 0) return null;

    return (
        <section className="rounded-none border-2 border-gray-800 bg-white p-4 shadow-[3px_3px_0px_0px_rgba(31,41,55,0.8)]">
            <h2 className="mb-3 flex items-center gap-1.5 text-sm font-bold text-gray-900">
                <AlbumIcon className="h-4 w-4" />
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
                    const officialStoreUrl = release.officialStoreUrl
                        ? buildOfficialUrl(release.officialStoreUrl, editions, release)
                        : null;
                    return (
                        <li
                            key={release.coverageId}
                            className="border border-slate-200 bg-slate-50 p-3"
                        >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="min-w-0">
                                    <a
                                        href={officialInfoUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1 text-sm font-semibold text-red-700 underline underline-offset-2 hover:text-red-800"
                                    >
                                        <AlbumIcon className="h-3.5 w-3.5 shrink-0" />
                                        {release.title}
                                    </a>
                                    <p className="mt-1 text-xs text-slate-600">
                                        {release.artistLabel} / {formatReleaseDate(release.releaseDate)}
                                    </p>
                                </div>
                                <span className="inline-flex border-2 border-gray-800 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                                    {formatCoverageKindLabel(
                                        release.coverageKind as "FULL" | "PARTIAL" | "DIGEST",
                                    )}
                                </span>
                            </div>
                            {release.stageId === null ? (
                                <p className="mt-2 text-xs font-semibold text-amber-700">
                                    収録公演未特定
                                </p>
                            ) : null}
                            {editions.length > 0 ? (
                                <ul className="mt-2 space-y-1 text-xs text-slate-700">
                                    {editions.map((edition) => (
                                        <li key={`${release.coverageId}-${edition.label}`}>
                                            <span className="font-semibold">{edition.label}</span>
                                            {edition.catalogNumber ? (
                                                <span className="text-slate-500">
                                                    {" "}
                                                    ({edition.catalogNumber})
                                                </span>
                                            ) : null}
                                            <span className="text-slate-500">
                                                {" "}
                                                / {formatPackageKindLabel(edition.packageKind)} /{" "}
                                                {formatVideoPlacementLabel(edition.videoPlacement)}
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            ) : null}
                            <div className="mt-2 flex flex-wrap gap-3 text-xs">
                                <a
                                    href={officialInfoUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 font-semibold text-slate-700 underline underline-offset-2 hover:text-slate-900"
                                >
                                    公式商品情報
                                    <ExternalLinkIcon className="h-3 w-3" />
                                </a>
                                {officialStoreUrl ? (
                                    <a
                                        href={officialStoreUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1 font-semibold text-slate-700 underline underline-offset-2 hover:text-slate-900"
                                    >
                                        公式ショップ
                                        <ExternalLinkIcon className="h-3 w-3" />
                                    </a>
                                ) : null}
                                {parseRetailUrls(release.retailUrlsJson).map(
                                    (retailUrl, index) => (
                                        <a
                                            key={`retail-${release.coverageId}-${index}-${retailUrl.label}`}
                                            href={buildOfficialUrl(
                                                retailUrl.url,
                                                editions,
                                                release,
                                            )}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-1 font-semibold text-slate-700 underline underline-offset-2 hover:text-slate-900"
                                        >
                                            {retailUrl.label}
                                            <ExternalLinkIcon className="h-3 w-3" />
                                        </a>
                                    ),
                                )}
                            </div>
                        </li>
                    );
                })}
            </ul>
        </section>
    );
}
