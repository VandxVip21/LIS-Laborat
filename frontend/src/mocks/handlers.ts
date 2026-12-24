import { criticalHandlers } from './critical'
import { instrumentHandlers } from './instruments'
import { validationHandlers } from './validation'

/**
 * Hanya endpoint fitur nilai kritis, validasi WA, dan koneksi alat (daftar/simpan alat + tes koneksi).
 * Endpoint LIS lain diteruskan ke backend asli.
 */
export const handlers = [...criticalHandlers, ...validationHandlers, ...instrumentHandlers]
