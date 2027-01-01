<script setup lang="ts">
/**
 * Ilustrasi PC server LIS: monitor dengan isi layar dan tower dengan lampu indikator hijau. Dekoratif.
 * `aktif`: lampu berkedip pelan selama tes berjalan (mati saat prefers-reduced-motion).
 */
withDefaults(defineProps<{ size?: number; aktif?: boolean }>(), { size: 96, aktif: false })
</script>

<template>
  <svg class="server" :class="{ aktif }" :width="size" :height="size * 0.8" viewBox="0 0 96 76" aria-hidden="true" focusable="false">
    <!-- monitor -->
    <rect x="3" y="8" width="58" height="40" rx="3" class="bingkai" />
    <rect x="7" y="12" width="50" height="30" rx="1.5" class="layar" />
    <rect x="11" y="16" width="18" height="3" rx="1" class="judul" />
    <rect x="11" y="22" width="40" height="2" rx="1" class="baris" />
    <rect x="11" y="26" width="34" height="2" rx="1" class="baris" />
    <rect x="11" y="30" width="38" height="2" rx="1" class="baris" />
    <rect x="11" y="34" width="22" height="2" rx="1" class="baris-hijau" />
    <rect x="28" y="48" width="8" height="8" class="kaki" />
    <rect x="19" y="56" width="26" height="4" rx="2" class="kaki" />
    <!-- tower -->
    <rect x="67" y="6" width="26" height="60" rx="3" class="tower" />
    <rect x="71" y="12" width="18" height="3" rx="1" class="slot" />
    <rect x="71" y="18" width="18" height="3" rx="1" class="slot" />
    <rect x="71" y="24" width="18" height="3" rx="1" class="slot" />
    <circle cx="80" cy="55" r="3.2" class="lampu" />
    <circle cx="80" cy="55" r="1.2" class="kilau" />
  </svg>
</template>

<style scoped>
.bingkai { fill: var(--ink-2); }
.layar { fill: var(--steel-bg); }
.judul { fill: var(--steel); }
.baris { fill: #b9cbd8; }
.baris-hijau { fill: var(--good); opacity: 0.7; }
.kaki { fill: var(--ink-3); }
.tower { fill: var(--surface); stroke: var(--ink-2); stroke-width: 1.6; }
.slot { fill: var(--rule); }
.lampu { fill: var(--good); }
.kilau { fill: #ffffff; opacity: 0.6; }
.aktif .lampu { animation: kedip 1.2s ease-in-out infinite; }
@keyframes kedip { 50% { opacity: 0.35; } }
@media (prefers-reduced-motion: reduce) { .aktif .lampu { animation: none; } }
</style>
