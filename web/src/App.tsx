import { PrefetchProvider } from '@/stores/PrefetchContext'
import { LockedAccountModal } from '@/components/user/LockedAccountModal'
import { AppRoutes } from '@/routes'

/**
 * Outer shell — provides PrefetchContext and global account-lock modal
 * around the application routes.
 */
export default function App() {
  return (
    <PrefetchProvider>
      {/* Locked account modal rendered outside the protected layout so it
          survives navigation to /login after a 423 lock response. */}
      <LockedAccountModal />
      <AppRoutes />
    </PrefetchProvider>
  )
}
