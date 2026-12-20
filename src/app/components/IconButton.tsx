import type { Icon } from '@phosphor-icons/react'

interface IconButtonProps {
  icon: Icon
  label: string
  active?: boolean
  busy?: boolean
  onClick(): void
}

export function IconButton({ icon: IconComponent, label, active = false, busy = false, onClick }: IconButtonProps) {
  return (
    <button
      className={`icon-button${active ? ' is-active' : ''}${busy ? ' is-busy' : ''}`}
      type="button"
      aria-label={label}
      aria-pressed={active}
      onClick={onClick}
      title={label}
    >
      <IconComponent size={20} weight="regular" aria-hidden="true" />
    </button>
  )
}
