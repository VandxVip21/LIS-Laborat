import { api } from './client'
import type { AcknowledgeResponse, CriticalCase, CriticalReportBody, CriticalReportResponse } from './types'

/** Nilai kritis di layar lab. Memakai sesi cookie petugas yang sama dengan seluruh LIS. */
export const criticalApi = {
  /** Dipanggil berkala (polling); `latar` agar polling tidak memperpanjang sesi idle petugas. */
  listToday: (latar = true) => api<CriticalCase[]>('GET', '/critical-cases?date=today', undefined, { latar }),
  acknowledge: (id: number) => api<AcknowledgeResponse>('POST', `/critical-cases/${id}/acknowledge`, {}),
  report: (id: number, body: CriticalReportBody) => api<CriticalReportResponse>('POST', `/critical-cases/${id}/report`, body),
}
