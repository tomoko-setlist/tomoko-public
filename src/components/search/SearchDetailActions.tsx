import { FilterIcon, ResetIcon } from '../ui'

type SearchDetailActionsProps = {
  expanded: boolean
  onToggle: () => void
  onClear: () => void
  clearDisabled?: boolean
  openLabel?: string
  closeLabel?: string
  clearLabel?: string
  className?: string
  showToggle?: boolean
  showClear?: boolean
  compact?: boolean
}

export function SearchDetailActions({
  expanded,
  onToggle,
  onClear,
  clearDisabled = false,
  openLabel = '詳細条件を開く',
  closeLabel = '詳細条件を閉じる',
  clearLabel = 'クリア',
  className = 'flex items-center gap-2',
  showToggle = true,
  showClear = true,
  compact = false,
}: SearchDetailActionsProps) {
  const baseIconButtonClass =
    `inline-flex ${compact ? 'h-7 w-7' : 'h-9 w-9'} items-center justify-center rounded-none border-2 border-ui-strong shadow-[2px_2px_0px_0px_rgba(31,41,55,0.7)] transition-all duration-200 hover:shadow-[1px_1px_0px_0px_rgba(31,41,55,0.8)] active:translate-x-0.5 active:translate-y-0.5 active:shadow-none`
  const toggleButtonClass = expanded
    ? `${baseIconButtonClass} bg-gray-800 text-white hover:bg-gray-900`
    : `${baseIconButtonClass} bg-ui-surface text-ui-secondary hover:bg-ui-subtle hover:text-ui-secondary`

  return (
    <div className={className}>
      {showToggle ? (
        <button
          type="button"
          onClick={onToggle}
          className={toggleButtonClass}
          title={expanded ? closeLabel : openLabel}
          aria-label={expanded ? closeLabel : openLabel}
        >
          <FilterIcon className={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
        </button>
      ) : null}
      {showClear ? (
        <button
          type="button"
          onClick={onClear}
          disabled={clearDisabled}
          className={
            clearDisabled
              ? `${baseIconButtonClass} cursor-not-allowed border-ui-default bg-ui-subtle text-ui-disabled shadow-none`
              : `${baseIconButtonClass} bg-ui-surface text-ui-secondary hover:bg-ui-subtle hover:text-ui-primary`
          }
          title={clearLabel}
          aria-label={clearLabel}
        >
          <ResetIcon className={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
        </button>
      ) : null}
    </div>
  )
}
