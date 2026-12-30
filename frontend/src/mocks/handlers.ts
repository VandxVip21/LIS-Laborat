import { criticalHandlers } from './critical'
import { dashboardHandlers } from './dashboard'
import { instrumentHandlers } from './instruments'
import { validationHandlers } from './validation'

/**
 * Hanya endpoint fitur nilai kritis, validasi WA, koneksi alat (daftar/simpan alat + tes koneksi), dan dashboard
 * (hanya pada skenario dashboard_*). Endpoint LIS lain diteruskan ke backend asli.
 * Dashboard sebelum koneksi alat: pada skenario dashboard_* ia yang menjawab /alat/status.
 */
export const handlers = [...criticalHandlers, ...validationHandlers, ...dashboardHandlers, ...instrumentHandlers]
