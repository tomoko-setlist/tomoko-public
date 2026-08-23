import { useEffect, useMemo, type MouseEvent } from "react";
import { createPortal } from "react-dom";

import {
    ExternalLinkIcon,
    SearchIcon,
    XIcon,
} from "../ui";

type CommercialRecordingLinkModalProps = {
    open: boolean;
    onClose: () => void;
    title: string;
    officialUrl: string;
    distributionKind?: string;
    searchQuery?: string;
};

const buildWebSearchUrl = (query: string): string =>
    `https://www.google.com/search?q=${encodeURIComponent(query)}`;

export function CommercialRecordingLinkModal({
    open,
    onClose,
    title,
    officialUrl,
    distributionKind,
    searchQuery = title,
}: CommercialRecordingLinkModalProps) {
    const webSearchUrl = buildWebSearchUrl(searchQuery.trim() || title.trim());
    const isFcLimitedAnnouncement = distributionKind === "FC_LIMITED" ||
        /^https:\/\/(?:www\.)?youtube\.com\/watch\?/u.test(officialUrl);

    useEffect(() => {
        if (!open) return;
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape") onClose();
        };
        document.addEventListener("keydown", onKeyDown);
        return () => document.removeEventListener("keydown", onKeyDown);
    }, [onClose, open]);

    const content = useMemo(() => {
        if (!open) return null;
        const handleBackdropClick = (event: MouseEvent<HTMLDivElement>) => {
            if (event.target === event.currentTarget) onClose();
        };

        return (
            <div
                className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/65 p-4"
                role="presentation"
                onMouseDown={handleBackdropClick}
            >
                <section
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="commercial-recording-modal-title"
                    className="w-full max-w-lg border-2 border-ui-strong bg-ui-surface p-4 shadow-[7px_7px_0_rgba(15,23,42,0.7)] md:p-5"
                >
                    <div className="flex items-start justify-between gap-3">
                        <div>
                            <p className="text-[10px] font-black tracking-[0.16em] text-violet-700">
                                RECORDING LINKS
                            </p>
                            <h2
                                id="commercial-recording-modal-title"
                                className="mt-1 text-base font-bold leading-snug text-ui-primary"
                            >
                                {title}
                            </h2>
                        </div>
                        <button
                            type="button"
                            onClick={onClose}
                            className="inline-flex h-8 w-8 shrink-0 items-center justify-center border border-ui-strong bg-ui-surface text-ui-secondary hover:bg-ui-subtle"
                            aria-label="閉じる"
                        >
                            <XIcon className="h-5 w-5" />
                        </button>
                    </div>

                    <div className="mt-4 border-t border-ui-default pt-3">
                        <p className="mb-2 text-[10px] font-bold tracking-[0.08em] text-ui-muted-text">
                            外部リンク
                        </p>
                        <div className="grid grid-cols-2 gap-2">
                        <a
                            href={officialUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-11 items-center justify-center gap-1.5 border-2 border-ui-strong bg-ui-surface px-3 py-2 text-center text-xs font-bold text-ui-primary hover:bg-ui-subtle"
                        >
                            {isFcLimitedAnnouncement ? "公式DVD告知へ" : "UF公式へ"}
                            <ExternalLinkIcon className="h-3.5 w-3.5" />
                        </a>
                        <a
                            href={webSearchUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-11 items-center justify-center gap-1.5 border-2 border-ui-strong bg-slate-700 px-3 py-2 text-center text-xs font-bold text-white hover:bg-slate-800"
                        >
                            Web検索
                            <SearchIcon className="h-3.5 w-3.5" />
                        </a>
                        </div>
                    </div>
                </section>
            </div>
        );
    }, [
        isFcLimitedAnnouncement,
        officialUrl,
        onClose,
        open,
        title,
        webSearchUrl,
    ]);

    return content ? createPortal(content, document.body) : null;
}
