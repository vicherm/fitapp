import { setClassificationLabel } from '../../features/setClassification'

interface Props {
  isWarmup: boolean | undefined
  onChange?: (isWarmup: boolean) => void
  disabled?: boolean
  preserveFocus?: boolean
}

export default function SetClassification({ isWarmup, onChange, disabled = false, preserveFocus = false }: Props) {
  const label = setClassificationLabel(isWarmup)
  const type = isWarmup === undefined ? 'unknown' : isWarmup ? 'warmup' : 'working'
  const icon = (
    <svg className={`set-classification-icon is-${type}`} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M1 11h2V8h2V6h3v5h8V6h3v2h2v3h2v2h-2v3h-2v2h-3v-5H8v5H5v-2H3v-3H1z" fill="currentColor" />
    </svg>
  )

  if (onChange) {
    const next = isWarmup !== true
    const description = `${label} set. Change to ${setClassificationLabel(next).toLowerCase()}`
    return (
      <button className="set-classification-control" type="button" aria-label={description} title={description}
        disabled={disabled} tabIndex={preserveFocus ? -1 : undefined}
        onPointerDown={preserveFocus ? (event) => event.preventDefault() : undefined}
        onClick={() => onChange(next)}>
        {icon}
      </button>
    )
  }

  return <span className="set-classification" role="img" aria-label={`${label} set`} title={`${label} set`}>{icon}</span>
}
