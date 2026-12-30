import { create } from 'zustand'

export type UpdateCheck = 'ready' | 'current' | 'failed'

interface AppUpdateState {
  /** A newer build is installed; reloading the page switches to it. */
  ready: boolean
  /** The user closed the notice; Settings still offers the reload. */
  dismissed: boolean
  dismiss: () => void
}

export const useAppUpdateStore = create<AppUpdateState>()((set) => ({
  ready: false,
  dismissed: false,
  dismiss: () => set({ dismissed: true }),
}))

const CHECK_EVERY_MS = 30 * 60_000
const MIN_GAP_MS = 5 * 60_000
const INSTALL_TIMEOUT_MS = 30_000

const isReady = () => useAppUpdateStore.getState().ready

export const updatesSupported = () => 'serviceWorker' in navigator

/** Resolves true once the installing build has taken over the page, false on timeout. */
function waitForTakeover(): Promise<boolean> {
  const sw = navigator.serviceWorker
  return new Promise((resolve) => {
    const finish = (tookOver: boolean) => {
      clearTimeout(timer)
      sw.removeEventListener('controllerchange', onTakeover)
      resolve(tookOver)
    }
    const onTakeover = () => finish(true)
    const timer = setTimeout(() => finish(false), INSTALL_TIMEOUT_MS)
    sw.addEventListener('controllerchange', onTakeover)
  })
}

/** Ask the server for a newer build and, if there is one, wait for it to install. */
export async function checkForUpdate(): Promise<UpdateCheck> {
  if (isReady()) return 'ready'
  try {
    const registration = await navigator.serviceWorker.getRegistration()
    if (!registration) return 'failed'
    await registration.update()
    const installing = registration.installing ?? registration.waiting
    if (installing && !isReady() && !(await waitForTakeover())) return 'failed'
    // A takeover without `ready` was the very first install: already current.
    return isReady() ? 'ready' : 'current'
  } catch {
    return 'failed' // offline, or the server is mid-deploy
  }
}

/**
 * The service worker installs a new build by itself (vite-plugin-pwa
 * `autoUpdate`), but an open page keeps running the old code. This notices the
 * takeover, and looks for new builds while the page stays open.
 */
export function watchForUpdates(): () => void {
  if (!updatesSupported()) return () => {}
  const sw = navigator.serviceWorker
  // The first takeover on a fresh visit is the initial install, not an update.
  let controlled = !!sw.controller
  let lastCheck = Date.now()

  const onTakeover = () => {
    if (controlled) useAppUpdateStore.setState({ ready: true, dismissed: false })
    controlled = true
  }
  const check = () => {
    lastCheck = Date.now()
    void checkForUpdate()
  }
  const onVisible = () => {
    if (document.visibilityState === 'visible' && Date.now() - lastCheck > MIN_GAP_MS) check()
  }

  sw.addEventListener('controllerchange', onTakeover)
  document.addEventListener('visibilitychange', onVisible)
  const timer = setInterval(check, CHECK_EVERY_MS)
  return () => {
    sw.removeEventListener('controllerchange', onTakeover)
    document.removeEventListener('visibilitychange', onVisible)
    clearInterval(timer)
  }
}
