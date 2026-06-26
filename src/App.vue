<template>
  <router-view />
</template>

<script setup>
import { onMounted } from 'vue'
import { applyTheme } from './theme.js'

onMounted(() => {
  try {
    const prefs = JSON.parse(localStorage.getItem('trend-prefs'))
    if (prefs && prefs.theme) {
      applyTheme(prefs.theme)
    } else {
      const saved = localStorage.getItem('trend-theme')
      applyTheme(saved || 'default')
    }
  } catch {
    const saved = localStorage.getItem('trend-theme')
    applyTheme(saved || 'default')
  }
})
</script>

<style>
:root {
  --primary: #1a237e;
  --primary-light: #3949ab;
  --primary-bg: #e3f2fd;
  --sidebar-bg: #1a237e;
  --sidebar-text: #cfd8dc;
  --sidebar-active: #3949ab;
  --header-color: #1a237e;
  --accent: #1565c0;
  --chart-line: #1565c0;
  --chart-fill: rgba(21,101,192,0.1);
  --badge-pass: #2e7d32;
  --badge-pass-bg: #e8f5e9;
  --badge-fail: #c62828;
  --badge-fail-bg: #ffebee;
  --badge-warn: #ef6c00;
  --badge-warn-bg: #fff3e0;
  --control-limit: #ff9800;
  --center-line: #4caf50;
  --spec-limit: #e53935;
}
</style>
