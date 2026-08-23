import type {
    DashboardData,
    ReleaseNoteDetail,
    ReleaseNoteSummary,
} from "./setlistSearchDb/types";

export type AnnouncementData = {
    schemaVersion: 1;
    generatedAt: string;
    dashboard: DashboardData;
    details: ReleaseNoteDetail[];
};

const ANNOUNCEMENT_DATA_URL = "/data/announcements.json";

let announcementDataPromise: Promise<AnnouncementData> | null = null;

const isAnnouncementData = (value: unknown): value is AnnouncementData => {
    if (typeof value !== "object" || value === null) return false;
    const candidate = value as Partial<AnnouncementData>;
    return (
        candidate.schemaVersion === 1 &&
        typeof candidate.generatedAt === "string" &&
        typeof candidate.dashboard === "object" &&
        candidate.dashboard !== null &&
        Array.isArray(candidate.details)
    );
};

export const loadAnnouncementData = (): Promise<AnnouncementData> => {
    if (!announcementDataPromise) {
        announcementDataPromise = fetch(ANNOUNCEMENT_DATA_URL, {
            cache: "no-store",
        }).then(async (response) => {
            if (!response.ok) {
                throw new Error("お知らせデータを取得できませんでした。");
            }
            const payload: unknown = await response.json();
            if (!isAnnouncementData(payload)) {
                throw new Error("お知らせデータの形式が不正です。");
            }
            return payload;
        });
    }
    return announcementDataPromise;
};

export const listAnnouncementSummaries = (
    data: AnnouncementData,
): ReleaseNoteSummary[] =>
    data.dashboard.releases.map(({ changes: _changes, ...release }) => release);

export const findAnnouncementDetail = (
    data: AnnouncementData,
    releaseId: number,
): ReleaseNoteDetail | null =>
    data.details.find((detail) => detail.releaseId === releaseId) ?? null;
