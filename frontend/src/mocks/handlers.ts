import { criticalHandlers } from './critical'
import { dashboardHandlers } from './dashboard'
import { instrumentHandlers } from './instruments'
import { userHandlers } from './users'
import { validationHandlers } from './validation'

/**
 * Hanya endpoint fitur nilai kritis, validasi WA, koneksi alat (daftar/simpan alat + tes koneksi), dashboard
 * (hanya pada skenario dashboard_*), dan Pengguna (hanya pada skenario pengguna_no_wa). Endpoint LIS lain diteruskan
 * ke backend asli.
 * Dashboard sebelum koneksi alat: pada skenario dashboard_* ia yang menjawab /alat/status.
 */
export const handlers = [...criticalHandlers, ...validationHandlers, ...dashboardHandlers, ...instrumentHandlers, ...userHandlers]
