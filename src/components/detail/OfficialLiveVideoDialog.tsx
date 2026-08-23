import { useEffect, useState } from "react";

import { OfficialLiveVideoPanel } from "./OfficialLiveVideoPanel";
import { LoadingMessage } from "../ui";

import type {
    OfficialLiveVideoCueDetail,
    SetlistSearchDb,
} from "../../lib/setlistSearchDb/types";

type OfficialLiveVideoDialogProps = {
    db: SetlistSearchDb;
    stageId: number;
    songId: number;
    initialCueId?: number;
    filterMode?: "all" | "song" | "cue";
    showOpenStageButton?: boolean;
    onClose: () => void;
    onOpenStage: (stageId: number) => void;
};

export function OfficialLiveVideoDialog({
    db,
    stageId,
    songId,
    initialCueId,
    filterMode = "all",
    showOpenStageButton = true,
    onClose,
    onOpenStage,
}: OfficialLiveVideoDialogProps) {
    const [cues, setCues] = useState<OfficialLiveVideoCueDetail[]>([]);
    const [activeCueId, setActiveCueId] = useState<number | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;

        void db
            .getStageOfficialLiveVideoCues(stageId)
            .then((rows) => {
                if (!cancelled) {
                    const filteredRows =
                        filterMode === "cue"
                            ? rows.filter((cue) => cue.cueId === initialCueId)
                            : filterMode === "song"
                              ? rows.filter((cue) => cue.songId === songId)
                              : rows;
                    setCues(filteredRows);
                    const preferredCue =
                        filteredRows.find((cue) => cue.cueId === initialCueId) ??
                        filteredRows.find((cue) => cue.songId === songId) ??
                        filteredRows[0] ??
                        null;
                    setActiveCueId(
                        preferredCue?.cueId ?? null,
                    );
                }
            })
            .catch(() => {
                if (!cancelled) setError("公式ライブ映像を読み込めませんでした。");
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });

        return () => {
            cancelled = true;
        };
    }, [db, filterMode, initialCueId, songId, stageId]);

    return (
        <div
            className="fixed inset-0 z-[70] overflow-y-auto bg-slate-950/45 p-3 sm:p-6"
            role="presentation"
            onClick={(event) => {
                if (event.target === event.currentTarget) onClose();
            }}
        >
            <div
                className="mx-auto flex min-h-full max-w-6xl items-start justify-center py-4"
                onClick={(event) => {
                    if (event.target === event.currentTarget) onClose();
                }}
            >
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="search-official-live-video-title"
                    className="w-full border-2 border-ui-strong bg-ui-surface p-2 shadow-xl sm:p-3"
                >
                    <div className="mb-2 flex items-center justify-between gap-2">
                        <h2
                            id="search-official-live-video-title"
                            className="text-base font-semibold text-ui-primary"
                        >
                            公式ライブ映像
                        </h2>
                        <div className="flex shrink-0 items-center gap-2">
                            {showOpenStageButton ? (
                                <button
                                    type="button"
                                    onClick={() => {
                                        onClose();
                                        onOpenStage(stageId);
                                    }}
                                    className="border border-ui-strong bg-ui-surface px-2.5 py-1.5 text-xs font-semibold text-ui-secondary hover:bg-ui-subtle"
                                >
                                    セトリを見る
                                </button>
                            ) : null}
                            <button
                                type="button"
                                onClick={onClose}
                                className="border-2 border-ui-strong bg-ui-surface px-3 py-1.5 text-xs font-semibold text-ui-secondary hover:bg-ui-subtle"
                            >
                                閉じる
                            </button>
                        </div>
                    </div>
                    {loading ? (
                        <div className="border-2 border-ui-strong bg-ui-surface p-5 text-sm text-ui-secondary">
                            <LoadingMessage label="公式ライブ映像を読み込み中…" />
                        </div>
                    ) : error ? (
                        <div className="border-2 border-ui-strong bg-ui-surface p-5 text-sm text-red-700">
                            {error}
                        </div>
                    ) : cues.length === 0 ? (
                        <div className="border-2 border-ui-strong bg-ui-surface p-5 text-sm text-ui-secondary">
                            再生できる公式ライブ映像が見つかりませんでした。
                        </div>
                    ) : (
                        <OfficialLiveVideoPanel
                            cues={cues}
                            activeCueId={activeCueId}
                            onSelectCue={setActiveCueId}
                            panelId="search-official-live-videos"
                            title="公式ライブ映像"
                            variant="dialog"
                            showTitle={false}
                        />
                    )}
                </div>
            </div>
        </div>
    );
}
