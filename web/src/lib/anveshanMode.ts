import { createModeStore, type ModeScope } from './modeStore'
import { IS_ENABLED_ANVESHAN } from '@/config/features'

const store = createModeStore()

/** Staff Anveshan mode: all users, only Anveshan users, or everyone except them. */
export const getAnveshanScope = (): ModeScope =>
  IS_ENABLED_ANVESHAN ? store.get() : 'all'

/** Changes the Anveshan mode and notifies subscribed components. */
export const setAnveshanScope = (scope: ModeScope): void => {
  if (!IS_ENABLED_ANVESHAN) return
  store.set(scope)
}

/** React hook returning the current Anveshan mode. */
export const useAnveshanScope = (): ModeScope => {
  const scope = store.useScope()
  return IS_ENABLED_ANVESHAN ? scope : 'all'
}
