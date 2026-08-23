import { PlusIcon } from "./Icons";

type ConditionAddButtonProps = {
  onClick: () => void;
  disabled?: boolean;
  title?: string;
  ariaLabel?: string;
  className?: string;
};

export function ConditionAddButton({
  onClick,
  disabled = false,
  title = "条件を追加",
  ariaLabel = "条件を追加",
  className = "",
}: ConditionAddButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={ariaLabel}
      className={`inline-flex h-9 w-9 items-center justify-center rounded-none border-2 border-ui-strong bg-ui-surface text-ui-secondary shadow-[3px_3px_0_var(--ui-shadow-hard)] transition-all duration-150 hover:-translate-y-0.5 hover:bg-ui-muted hover:shadow-[4px_4px_0_var(--ui-shadow-hard)] active:translate-y-[1px] active:shadow-[2px_2px_0_var(--ui-shadow-hard)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ui-focus disabled:cursor-not-allowed disabled:translate-y-0 disabled:opacity-40 disabled:shadow-[1px_1px_0_var(--ui-shadow-soft)] ${className}`}
    >
      <PlusIcon className="h-[18px] w-[18px]" />
    </button>
  );
}
