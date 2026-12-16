<template>
  <div v-if="sidebarOpen" class="sidebar-backdrop" @click="closeSidebar"></div>
  <div class="sidebar" :class="{ open: sidebarOpen }">
    <div class="sidebar-header">
      <button class="sidebar-close" @click="closeSidebar" aria-label="关闭导航菜单">
        <i class="fas fa-times"></i>
      </button>
      <i class="fas fa-flask-vial"></i>
      <h3>药品检验实验室</h3>
    </div>
    <div class="nav-menu">
      <router-link to="/dashboard" class="nav-item" :class="{ active: $route.path === '/dashboard' }" @click="closeSidebar">
        <i class="fas fa-chart-line"></i> 数据趋势分析
      </router-link>
      <router-link v-if="canManage" to="/drugs" class="nav-item" :class="{ active: $route.path === '/drugs' }" @click="closeSidebar">
        <i class="fas fa-capsules"></i> 品种管理
      </router-link>
      <router-link v-if="canManage" to="/test-items" class="nav-item" :class="{ active: $route.path === '/test-items' }" @click="closeSidebar">
        <i class="fas fa-vial"></i> 检验项目管理
      </router-link>
      <router-link to="/data" class="nav-item" :class="{ active: $route.path === '/data' }" @click="closeSidebar">
        <i class="fas fa-database"></i> 检验数据管理
      </router-link>
      <router-link to="/reports" class="nav-item" :class="{ active: $route.path === '/reports' }" @click="closeSidebar">
        <i class="fas fa-file-alt"></i> 检验报告管理
      </router-link>
      <router-link to="/personnel" class="nav-item" :class="{ active: $route.path === '/personnel' }" @click="closeSidebar">
        <i class="fas fa-users"></i> 人员管理
      </router-link>
      <router-link v-if="isAdmin" to="/settings" class="nav-item" :class="{ active: $route.path === '/settings' }" @click="closeSidebar">
        <i class="fas fa-cog"></i> 系统设置
      </router-link>
    </div>
  </div>
</template>

<script setup>
import { computed, watch, onBeforeUnmount } from 'vue'
import { useRoute } from 'vue-router'
import { isAdmin as checkAdmin, canManage as checkCanManage } from '../role.js'
import { sidebarOpen, closeSidebar } from '../utils/mobileNav.js'

const route = useRoute()

const userRole = computed(() => {
  try {
    const user = JSON.parse(localStorage.getItem('current_user'))
    return user?.role || ''
  } catch { return '' }
})

const isAdmin = computed(() => checkAdmin(userRole.value))
const canManage = computed(() => checkCanManage(userRole.value))

// 路由切换时自动关闭移动端抽屉
watch(() => route.fullPath, () => closeSidebar())

// 抽屉打开时锁定页面滚动
watch(sidebarOpen, (open) => {
  if (typeof document === 'undefined') return
  document.body.style.overflow = open ? 'hidden' : ''
})

onBeforeUnmount(() => {
  if (typeof document !== 'undefined') document.body.style.overflow = ''
  closeSidebar()
})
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
  position: relative;
}
.sidebar-header > i { font-size: 36px; margin-bottom: 10px; display: block; }
.sidebar-header h3 { font-size: 15px; font-weight: 600; }
.sidebar-close { display: none; }
.sidebar-backdrop { display: none; }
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

/* 移动端：侧边栏变为从左侧滑出的抽屉 */
@media (max-width: 900px) {
  .sidebar {
    transform: translateX(-100%);
    transition: transform 0.25s ease;
    z-index: 1100;
  }
  .sidebar.open {
    transform: translateX(0);
    box-shadow: 8px 0 30px rgba(0, 0, 0, 0.25);
  }
  .sidebar-backdrop {
    display: block;
    position: fixed;
    inset: 0;
    z-index: 1050;
    background: rgba(15, 28, 51, 0.45);
  }
  .sidebar-header {
    padding: 20px 16px;
  }
  .sidebar-close {
    display: flex;
    align-items: center;
    justify-content: center;
    position: absolute;
    right: 10px;
    top: 10px;
    width: 34px;
    height: 34px;
    border: none;
    border-radius: 8px;
    background: rgba(255, 255, 255, 0.12);
    color: #fff;
    font-size: 16px;
    cursor: pointer;
  }
  .sidebar-header > i {
    font-size: 30px;
    margin-bottom: 8px;
  }
  .nav-item {
    padding: 13px 20px;
  }
}
</style>
