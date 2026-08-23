import { BarChartHorizontalIcon, TableIcon } from "../ui";

type DetailViewMode = "list" | "analysis";

type DetailViewModeToggleProps = {
    value: DetailViewMode;
    onChange: (next: DetailViewMode) => void;
    className?: string;
};

export function DetailViewModeToggle({
    value,
    onChange,
    className = "",
}: DetailViewModeToggleProps) {
    return (
        <div className={`inline-flex p-1 ${className}`.trim()}>
            <button
                type="button"
                onClick={() => onChange("list")}
                className={`inline-flex items-center gap-1 rounded-none border-2 px-2 py-1 text-xs ${
                    value === "list"
                        ? "border-ui-strong bg-ui-control text-ui-primary"
                        : "border-transparent text-ui-secondary hover:border-ui-default hover:bg-ui-subtle"
                }`}
            >
                <TableIcon className="h-4 w-4" />
                一覧
            </button>
            <button
                type="button"
                onClick={() => onChange("analysis")}
                className={`inline-flex items-center gap-1 rounded-none border-2 px-2 py-1 text-xs ${
                    value === "analysis"
                        ? "border-ui-strong bg-ui-control text-ui-primary"
                        : "border-transparent text-ui-secondary hover:border-ui-default hover:bg-ui-subtle"
                }`}
            >
                <BarChartHorizontalIcon className="h-4 w-4" />
                分析
            </button>
        </div>
    );
}

