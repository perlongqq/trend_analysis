<template>
  <div class="top-bar">
    <div class="breadcrumb" v-html="breadcrumbHtml"></div>
    <div class="user-info">
      <div class="user-avatar">{{ userInitial }}</div>
      <span style="font-size:13px;font-weight:600;">{{ userDisplayName }}</span>
      <button class="logout-btn" @click="handleLogout" title="退出登录"><i class="fas fa-sign-out-alt"></i></button>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useRouter } from 'vue-router'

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
}
.breadcrumb { color: #78909c; font-size: 13px; }
.breadcrumb :deep(span) { color: #1a237e; font-weight: 600; }
.user-info { display: flex; align-items: center; gap: 15px; }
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
</style>
