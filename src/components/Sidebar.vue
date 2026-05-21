<template>
  <div class="sidebar">
    <div class="sidebar-header">
      <i class="fas fa-flask-vial"></i>
      <h3>药品检验实验室</h3>
    </div>
    <div class="nav-menu">
      <router-link to="/dashboard" class="nav-item" :class="{ active: $route.path === '/dashboard' }">
        <i class="fas fa-chart-line"></i> 数据趋势分析
      </router-link>
      <router-link v-if="canManage" to="/drugs" class="nav-item" :class="{ active: $route.path === '/drugs' }">
        <i class="fas fa-capsules"></i> 品种管理
      </router-link>
      <router-link v-if="canManage" to="/test-items" class="nav-item" :class="{ active: $route.path === '/test-items' }">
        <i class="fas fa-vial"></i> 检验项目管理
      </router-link>
      <router-link v-if="canManage" to="/data" class="nav-item" :class="{ active: $route.path === '/data' }">
        <i class="fas fa-database"></i> 检验数据管理
      </router-link>
      <router-link to="/reports" class="nav-item" :class="{ active: $route.path === '/reports' }">
        <i class="fas fa-file-alt"></i> 检验报告管理
      </router-link>
      <router-link to="/personnel" class="nav-item" :class="{ active: $route.path === '/personnel' }">
        <i class="fas fa-users"></i> 人员管理
      </router-link>
      <router-link v-if="isAdmin" to="/settings" class="nav-item" :class="{ active: $route.path === '/settings' }">
        <i class="fas fa-cog"></i> 系统设置
      </router-link>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { isAdmin as checkAdmin, canManage as checkCanManage } from '../role.js'

const userRole = computed(() => {
  try {
    const user = JSON.parse(localStorage.getItem('current_user'))
    return user?.role || ''
  } catch { return '' }
})

const isAdmin = computed(() => checkAdmin(userRole.value))
const canManage = computed(() => checkCanManage(userRole.value))
</script>

<style scoped>
.sidebar {
  position: fixed; left: 0; top: 0; width: 240px; height: 100vh;
  background: var(--sidebar-bg, #1a237e);
  color: white; z-index: 100; overflow-y: auto;
}
.sidebar-header {
  padding: 25px 20px; text-align: center;
  border-bottom: 1px solid rgba(255,255,255,0.1);
}
.sidebar-header i { font-size: 36px; margin-bottom: 10px; display: block; }
.sidebar-header h3 { font-size: 15px; font-weight: 600; }
.nav-menu { padding: 15px 0; }
.nav-item {
  display: flex; align-items: center; padding: 14px 24px;
  cursor: pointer; transition: all 0.3s; font-size: 14px;
  text-decoration: none; color: white;
}
.nav-item:hover, .nav-item.active {
  background: rgba(255,255,255,0.15);
  border-left: 4px solid var(--accent, #64b5f6);
}
.nav-item i { width: 24px; margin-right: 12px; font-size: 16px; }
.nav-item.active { background: rgba(255,255,255,0.2); }
</style>
