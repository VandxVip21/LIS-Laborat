import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import { router } from './router'
import { pasangRouter } from './api/client'
import './styles/tokens.css'

pasangRouter(router)
createApp(App).use(createPinia()).use(router).mount('#app')
