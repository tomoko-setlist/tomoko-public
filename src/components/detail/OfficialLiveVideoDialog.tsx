import { useEffect, useState } from "react";

import { OfficialLiveVideoPanel } from "./OfficialLiveVideoPanel";

import type {
    OfficialLiveVideoCueDetail,
    SetlistSearchDb,
} from "../../lib/setlistSearchDb/types";

type OfficialLiveVideoDialogProps = {
    db: SetlistSearchDb;
    stageId: number;
    songId: number;
    initialCueId?: number;
    showOpenStageButton?: boolean;
    onClose: () => void;
    onOpenStage: (stageId: number) => void;
};

export function OfficialLiveVideoDialog({
    db,
    stageId,
    songId,
    initialCueId,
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
                    const songCues = rows.filter((row) => row.songId === songId);
                    setCues(songCues);
                    setActiveCueId(
                        songCues.some((cue) => cue.cueId === initialCueId)
                            ? initialCueId ?? null
                            : songCues[0]?.cueId ?? null,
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
    }, [db, initialCueId, songId, stageId]);

    return (
        <div
            className="fixed inset-0 z-[70] overflow-y-auto bg-slate-950/45 p-3 sm:p-6"
            role="dialog"
            aria-modal="true"
            aria-labelledby="search-official-live-video-title"
        >
            <div className="mx-auto flex min-h-full max-w-6xl items-start justify-center py-4">
                <div className="w-full border-2 border-gray-800 bg-white p-2 shadow-xl sm:p-3">
                    <div className="mb-2 flex items-center justify-between gap-2">
                        <h2
                            id="search-official-live-video-title"
                            className="text-base font-semibold text-slate-900"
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
                                    className="border border-gray-800 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                                >
                                    セトリを見る
                                </button>
                            ) : null}
                            <button
                                type="button"
                                onClick={onClose}
                                className="border-2 border-gray-800 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                            >
                                閉じる
                            </button>
                        </div>
                    </div>
                    {loading ? (
                        <div className="border-2 border-gray-800 bg-white p-5 text-sm text-slate-600">
                            公式ライブ映像を読み込み中…
                        </div>
                    ) : error ? (
                        <div className="border-2 border-gray-800 bg-white p-5 text-sm text-red-700">
                            {error}
                        </div>
                    ) : cues.length === 0 ? (
                        <div className="border-2 border-gray-800 bg-white p-5 text-sm text-slate-600">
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
