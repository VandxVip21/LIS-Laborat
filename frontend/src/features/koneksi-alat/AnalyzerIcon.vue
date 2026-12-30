<script setup lang="ts">
/** Ilustrasi analyzer: badan alat, layar kecil, rak tiga tabung, dan baki. Dekoratif (teks ada di sampingnya). */
withDefaults(defineProps<{ size?: number }>(), { size: 96 })
</script>

<template>
  <svg class="analyzer" :width="size" :height="size * 0.8" viewBox="0 0 96 76" aria-hidden="true" focusable="false">
    <!-- badan -->
    <rect x="6" y="10" width="84" height="54" rx="6" class="badan" />
    <rect x="6" y="10" width="84" height="12" rx="6" class="tutup" />
    <rect x="6" y="16" width="84" height="6" class="tutup" />
    <!-- layar kecil -->
    <rect x="58" y="28" width="24" height="17" rx="2" class="layar" />
    <rect x="61" y="32" width="12" height="2" rx="1" class="isi-layar" />
    <rect x="61" y="36" width="18" height="2" rx="1" class="isi-layar" />
    <rect x="61" y="40" width="9" height="2" rx="1" class="isi-layar" />
    <circle cx="64" cy="53" r="2.4" class="tombol" />
    <circle cx="71" cy="53" r="2.4" class="tombol" />
    <!-- rak tiga tabung -->
    <rect x="17" y="27" width="6" height="20" rx="3" class="tabung" />
    <rect x="27" y="27" width="6" height="20" rx="3" class="tabung" />
    <rect x="37" y="27" width="6" height="20" rx="3" class="tabung" />
    <rect x="17" y="25" width="6" height="5" rx="1.5" class="tutup-1" />
    <rect x="27" y="25" width="6" height="5" rx="1.5" class="tutup-2" />
    <rect x="37" y="25" width="6" height="5" rx="1.5" class="tutup-3" />
    <rect x="17" y="38" width="6" height="9" rx="3" class="cairan" />
    <rect x="27" y="36" width="6" height="11" rx="3" class="cairan" />
    <rect x="37" y="39" width="6" height="8" rx="3" class="cairan" />
    <rect x="13" y="45" width="34" height="5" rx="1.5" class="rak" />
    <!-- baki -->
    <rect x="12" y="56" width="38" height="4" rx="2" class="baki" />
    <!-- kaki -->
    <rect x="14" y="64" width="12" height="4" rx="1" class="kaki" />
    <rect x="70" y="64" width="12" height="4" rx="1" class="kaki" />
  </svg>
</template>

<style scoped>
.badan { fill: var(--surface); stroke: var(--ink-2); stroke-width: 1.6; }
.tutup { fill: var(--steel-bg); }
.layar { fill: var(--steel); }
.isi-layar { fill: #ffffff; opacity: 0.85; }
.tombol { fill: var(--rule); stroke: var(--ink-3); stroke-width: 0.8; }
.tabung { fill: #ffffff; stroke: var(--ink-3); stroke-width: 1; }
.cairan { fill: #f3c9c9; }
.tutup-1 { fill: var(--critical); }
.tutup-2 { fill: var(--steel); }
.tutup-3 { fill: var(--good); }
.rak { fill: var(--ink-3); }
.baki { fill: var(--rule); stroke: var(--ink-3); stroke-width: 0.8; }
.kaki { fill: var(--ink-3); }
</style>
