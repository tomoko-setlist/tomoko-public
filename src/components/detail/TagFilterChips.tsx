type TagFilterChipsProps = {
    options: string[];
    selected: string[];
    onChange: (next: string[]) => void;
    className?: string;
};

export function TagFilterChips({
    options,
    selected,
    onChange,
    className = "",
}: TagFilterChipsProps) {
    if (options.length === 0) {
        return null;
    }

    return (
        <div className={`flex flex-wrap items-center gap-1 ${className}`.trim()}>
            {options.map((tag) => {
                const active = selected.includes(tag);
                return (
                    <button
                        key={tag}
                        type="button"
                        onClick={() =>
                            onChange(
                                active
                                    ? selected.filter((value) => value !== tag)
                                    : [...selected, tag],
                            )
                        }
                        className={`rounded-none border px-2 py-0.5 text-[11px] shadow-[1px_1px_0_rgba(15,23,42,0.25)] ${
                            active
                                ? "border-ui-strong bg-ui-control text-ui-primary"
                                : "border-ui-default bg-ui-surface text-ui-secondary hover:bg-ui-muted"
                        }`}
                    >
                        {tag}
                    </button>
                );
            })}
            {selected.length > 0 ? (
                <button
                    type="button"
                    onClick={() => onChange([])}
                    className="rounded-none border border-ui-default bg-ui-surface px-2 py-0.5 text-[11px] text-ui-secondary shadow-[1px_1px_0_rgba(15,23,42,0.25)] hover:bg-ui-muted"
                >
                    解除
                </button>
            ) : null}
        </div>
    );
}
