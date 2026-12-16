<template>
  <div class="top-bar">
    <button class="menu-toggle" @click="toggleSidebar" aria-label="打开导航菜单">
      <i class="fas fa-bars"></i>
    </button>
    <div class="breadcrumb" v-html="breadcrumbHtml"></div>
    <div class="user-info">
      <div class="user-avatar">{{ userInitial }}</div>
      <span class="user-name">{{ userDisplayName }}</span>
      <button class="logout-btn" @click="handleLogout" title="退出登录"><i class="fas fa-sign-out-alt"></i></button>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { toggleSidebar } from '../utils/mobileNav.js'

const router = useRouter()

defineProps({
  breadcrumbHtml: {
    type: String,
    default: '首页 / <span>数据趋势分析</span>',
  },
})

const user = computed(() => {
  try {
    return JSON.parse(localStorage.getItem('current_user')) || {}
  } catch { return {} }
})

const userDisplayName = computed(() => user.value.real_name || user.value.username || '未登录')
const userInitial = computed(() => userDisplayName.value.charAt(0))

function handleLogout() {
  if (confirm('确定要退出登录吗？')) {
    localStorage.removeItem('current_user')
    localStorage.removeItem('auth_token')
    router.push('/login')
  }
}
</script>

<style scoped>
.top-bar {
  background: white; padding: 15px 30px;
  display: flex; justify-content: space-between; align-items: center;
  box-shadow: 0 2px 10px rgba(0,0,0,0.05); position: sticky; top: 0; z-index: 50;
  gap: 12px;
}
.menu-toggle {
  display: none; align-items: center; justify-content: center;
  width: 36px; height: 36px; border: none; border-radius: 8px;
  background: #f1f4f9; color: #1a237e; font-size: 16px; cursor: pointer;
  flex-shrink: 0;
}
.breadcrumb { color: #78909c; font-size: 13px; min-width: 0; }
.breadcrumb :deep(span) { color: #1a237e; font-weight: 600; }
.user-info { display: flex; align-items: center; gap: 15px; flex-shrink: 0; }
.user-avatar {
  width: 38px; height: 38px; border-radius: 50%;
  background: linear-gradient(135deg, #1a237e, #3949ab);
  display: flex; align-items: center; justify-content: center;
  color: white; font-weight: 600;
}
.logout-btn {
  background: none; border: 1px solid #e0e0e0; border-radius: 8px;
  color: #78909c; padding: 6px 12px; cursor: pointer; font-size: 14px;
  transition: all 0.3s;
}
.logout-btn:hover { border-color: #c62828; color: #c62828; }

@media (max-width: 900px) {
  .top-bar {
    padding: 10px 12px;
    gap: 8px;
  }
  .menu-toggle {
    display: flex;
  }
  .breadcrumb {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 12px;
  }
  .user-info {
    gap: 8px;
  }
  .user-name {
    display: none;
  }
  .user-avatar {
    width: 32px;
    height: 32px;
    font-size: 13px;
  }
  .logout-btn {
    padding: 6px 9px;
    font-size: 13px;
  }
}
</style>
