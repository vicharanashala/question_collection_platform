/**
 * Parses a boolean environment flag ('true' | 'false'), falling back to
 * `defaultValue` when unset and throwing on invalid non-boolean values.
 */
export function parseBooleanFlag(
  raw: string | undefined,
  name: string,
  defaultValue = false,
): boolean {
  if (raw === undefined || raw.trim() === '') return defaultValue
  const normalized = raw.trim().toLowerCase()
  if (normalized === 'true') return true
  if (normalized === 'false') return false
  throw new Error(`Invalid ${name} value "${raw}" — expected "true" or "false".`)
}

/**
 * Global frontend feature toggle for Anveshan-specific pages, filters, and workflows.
 * Controlled via `VITE_IS_ENABLED_ANVESHAN` ('true' | 'false', default: false).
 */
export const IS_ENABLED_ANVESHAN = parseBooleanFlag(
  import.meta.env.VITE_IS_ENABLED_ANVESHAN,
  'VITE_IS_ENABLED_ANVESHAN',
  false,
)

/** Returns true only when the Anveshan feature is enabled AND the user belongs to Anveshan. */
export function isEffectiveAnveshanUser(
  user?: { isAnveshanUser?: boolean } | null,
): boolean {
  return IS_ENABLED_ANVESHAN && !!user?.isAnveshanUser
}
