import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import App from './App.vue'
import { router } from './router'
import { pasangRouter } from './api/client'
import './styles/tokens.css'

pasangRouter(router)

// Dipakai fitur nilai kritis dan status WhatsApp (polling). Halaman lama tetap memakai pola fetch biasa.
const queryClient = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: true, staleTime: 5_000 } } })

async function mulai() {
  // Mock MSW hanya di mode demo (`npm run dev:mock`). Di build produksi blok ini dibuang (MODE bukan "mock").
  if (import.meta.env.MODE === 'mock') {
    const { startMocks } = await import('./mocks/browser')
    await startMocks()
  }
  createApp(App).use(createPinia()).use(router).use(VueQueryPlugin, { queryClient }).mount('#app')
}
mulai()
