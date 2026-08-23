import { GridIcon, TableIcon } from "../ui";

type SearchViewModeToggleProps = {
    viewMode: "table" | "card";
    onChange: (mode: "table" | "card") => void;
    className?: string;
};

export function SearchViewModeToggle({
    viewMode,
    onChange,
    className = "inline-flex items-center gap-1 rounded-none bg-ui-surface p-1",
}: SearchViewModeToggleProps) {
    return (
        <div className={className}>
            <button
                type="button"
                onClick={() => onChange("table")}
                aria-label="テーブル表示"
                title="テーブル表示"
                className={`inline-flex h-8 w-8 items-center justify-center rounded-none border-2 transition-colors ${
                    viewMode === "table"
                        ? "border-ui-strong bg-ui-control text-ui-primary"
                        : "border-transparent text-ui-secondary hover:border-ui-default hover:bg-ui-subtle"
                }`}
            >
                <TableIcon className="h-4 w-4" />
            </button>
            <button
                type="button"
                onClick={() => onChange("card")}
                aria-label="カード表示"
                title="カード表示"
                className={`inline-flex h-8 w-8 items-center justify-center rounded-none border-2 transition-colors ${
                    viewMode === "card"
                        ? "border-ui-strong bg-ui-control text-ui-primary"
                        : "border-transparent text-ui-secondary hover:border-ui-default hover:bg-ui-subtle"
                }`}
            >
                <GridIcon className="h-4 w-4" />
            </button>
        </div>
    );
}
