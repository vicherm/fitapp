import { setClassificationLabel } from '../../features/setClassification'

export default function SetClassification({ isWarmup, compact = false }: { isWarmup: boolean | undefined; compact?: boolean }) {
  const label = setClassificationLabel(isWarmup)
  const text = compact ? (isWarmup === undefined ? '?' : isWarmup ? 'WU' : 'Work') : label
  return <span className="set-classification" aria-label={`${label} set`} title={`${label} set`}>{text}</span>
}
