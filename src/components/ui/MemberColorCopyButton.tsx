import { useEffect, useState } from "react";

import { normalizeHexColor } from "../../lib/memberColors";

type CopyStatus = "idle" | "copied" | "failed";

type MemberColorCopyButtonProps = {
    colorCode: string;
    colorName?: string | null;
    size?: "sm" | "md";
};

const sizeClassNames = {
    sm: {
        button: "h-6 w-6",
        swatch: "h-3 w-3 border border-ui-strong",
    },
    md: {
        button: "h-8 w-8",
        swatch: "h-6 w-6 border-2 border-ui-strong",
    },
};

const copyTextToClipboard = async (text: string): Promise<void> => {
    if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return;
    }

    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.left = "-9999px";
    document.body.appendChild(textarea);
    textarea.select();
    try {
        if (!document.execCommand("copy")) {
            throw new Error("copy command failed");
        }
    } finally {
        document.body.removeChild(textarea);
    }
};

export function MemberColorCopyButton({
    colorCode,
    colorName,
    size = "sm",
}: MemberColorCopyButtonProps) {
    const [copyStatus, setCopyStatus] = useState<CopyStatus>("idle");
    const normalizedColorCode = normalizeHexColor(colorCode);
    const colorLabel = colorName?.trim() || "メンバーカラー";

    useEffect(() => {
        if (copyStatus === "idle") return;
        const timer = window.setTimeout(() => setCopyStatus("idle"), 1800);
        return () => window.clearTimeout(timer);
    }, [copyStatus]);

    const handleCopy = async () => {
        try {
            await copyTextToClipboard(normalizedColorCode);
            setCopyStatus("copied");
        } catch {
            setCopyStatus("failed");
        }
    };

    const statusMessage =
        copyStatus === "copied"
            ? `${normalizedColorCode} をコピーしました`
            : "コピーに失敗しました";

    return (
        <span className="relative inline-flex shrink-0">
            <button
                type="button"
                onClick={() => {
                    void handleCopy();
                }}
                className={`${sizeClassNames[size].button} inline-flex shrink-0 cursor-copy items-center justify-center rounded-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-1`}
                title={`${normalizedColorCode} をコピー`}
                aria-label={`${colorLabel}のカラーコード ${normalizedColorCode} をコピー`}
            >
                <span
                    aria-hidden="true"
                    className={`${sizeClassNames[size].swatch} shrink-0 rounded-none`}
                    style={{ backgroundColor: normalizedColorCode }}
                />
            </button>
            {copyStatus !== "idle" ? (
                <span
                    role="status"
                    className="pointer-events-none fixed bottom-4 left-1/2 z-50 -translate-x-1/2 whitespace-nowrap border-2 border-ui-strong bg-ui-surface px-3 py-2 text-xs font-semibold text-ui-secondary shadow-[3px_3px_0px_0px_rgba(31,41,55,0.8)]"
                >
                    {statusMessage}
                </span>
            ) : null}
        </span>
    );
}
