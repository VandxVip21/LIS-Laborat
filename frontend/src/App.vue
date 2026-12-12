<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { dateIdID, idID, NConfigProvider, NDialogProvider, NMessageProvider, type GlobalThemeOverrides } from 'naive-ui'
import AppLayout from '@/layouts/AppLayout.vue'

const route = useRoute()
const polos = computed(() => route.meta.polos)

// Locale Indonesia tanpa placeholder bawaan "Mohon isi" di setiap kolom.
const locale = { ...idID, Input: { ...idID.Input, placeholder: '' } }

const tema: GlobalThemeOverrides = {
  common: {
    fontFamily: 'Lato, "Segoe UI", system-ui, sans-serif',
    fontFamilyMono: '"DejaVu Sans Mono", "Liberation Mono", monospace',
    fontSize: '15px',
    fontSizeMedium: '15px',
    textColorBase: '#1d2b2a',
    textColor1: '#1d2b2a',
    textColor2: '#1d2b2a',
    textColor3: '#4d5c5a',
    primaryColor: '#1f5f8b',
    primaryColorHover: '#2a73a6',
    primaryColorPressed: '#174a6c',
    primaryColorSuppl: '#2a73a6',
    errorColor: '#dc3c3d',
    errorColorHover: '#e45a5b',
    errorColorPressed: '#b92f30',
    warningColor: '#c98a00',
    successColor: '#0a8f1f',
    borderColor: '#dbe2e0',
    dividerColor: '#dbe2e0',
    bodyColor: '#f4f7f6',
    borderRadius: '4px',
    borderRadiusSmall: '3px',
  },
  DataTable: { thColor: '#f4f7f6', thFontWeight: '700', tdColorHover: '#f4f7f6' },
}
</script>

<template>
  <NConfigProvider :theme-overrides="tema" :locale="locale" :date-locale="dateIdID">
    <NMessageProvider placement="top-right" :duration="4000">
      <NDialogProvider>
        <RouterView v-if="polos" />
        <AppLayout v-else>
          <RouterView />
        </AppLayout>
      </NDialogProvider>
    </NMessageProvider>
  </NConfigProvider>
</template>
