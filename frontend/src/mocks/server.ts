import { setupServer } from 'msw/node'
import { handlers } from './handlers'

/** Server MSW untuk Vitest. */
export const server = setupServer(...handlers)
