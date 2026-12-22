import { criticalHandlers } from './critical'
import { validationHandlers } from './validation'

/** Hanya endpoint fitur nilai kritis dan validasi WA. Endpoint LIS lain diteruskan ke backend asli. */
export const handlers = [...criticalHandlers, ...validationHandlers]
