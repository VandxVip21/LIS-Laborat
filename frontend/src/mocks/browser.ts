import { setupWorker } from 'msw/browser'
import { handlers } from './handlers'

/**
 * Dipanggil dari main.ts hanya saat `npm run dev:mock` (mode Vite "mock").
 * Permintaan tanpa handler diteruskan ke backend asli, jadi login dan menu LIS lain tetap jalan.
 */
export async function startMocks() {
  const worker = setupWorker(...handlers)
  await worker.start({ onUnhandledFrame: 'bypass', quiet: true })
}
