<template>
  <div class="top-bar">
    <button class="menu-toggle" @click="toggleSidebar" aria-label="打开导航菜单">
      <i class="fas fa-bars"></i>
    </button>
    <div class="breadcrumb" v-html="breadcrumbHtml"></div>
    <div class="user-info">
      <div class="notification-wrap" ref="notificationWrap">
        <button
          class="notification-btn"
          :class="{ active: showNotifications }"
          @click="toggleNotifications"
          :title="notifications.total > 0 ? `${notifications.total} 条待处理消息` : '消息通知'"
          aria-label="消息通知"
        >
          <i class="fas fa-bell"></i>
          <span v-if="notifications.total > 0" class="notification-badge">{{ notifications.total > 99 ? '99+' : notifications.total }}</span>
        </button>
        <div v-if="showNotifications" class="notification-panel" @click.stop>
          <div class="notification-panel-header">
            <strong>消息通知</strong>
            <span v-if="notifications.total > 0" class="notification-total">待处理 {{ notifications.total }} 条</span>
          </div>
          <div v-if="notifications.total > 0" class="notification-summary">
            <span v-if="notifications.analysisPendingCount > 0">分析申请 {{ notifications.analysisPendingCount }} 条</span>
            <span v-if="notifications.accountPendingCount > 0">账号申请 {{ notifications.accountPendingCount }} 条</span>
          </div>
          <div v-if="notifications.items.length" class="notification-list">
            <button
              v-for="item in notifications.items"
              :key="item.key"
              class="notification-item"
              @click="goNotification(item)"
            >
              <span class="notification-icon" :class="item.category">
                <i class="fas" :class="item.category === 'analysis' ? 'fa-chart-line' : (item.type === 'register' ? 'fa-user-plus' : 'fa-key')"></i>
              </span>
              <span class="notification-body">
                <span class="notification-title">{{ item.title }}</span>
                <span class="notification-desc">{{ item.description }}</span>
                <span class="notification-time">{{ formatNotificationTime(item.created_at) }}</span>
              </span>
              <i class="fas fa-chevron-right notification-arrow"></i>
            </button>
          </div>
          <div v-else class="notification-empty">
            <i class="fas fa-bell-slash"></i>
            <span>暂无待处理消息</span>
          </div>
          <div v-if="notifications.total > notifications.items.length" class="notification-more">
            仅显示最近 {{ notifications.items.length }} 条
          </div>
        </div>
      </div>
      <div class="user-avatar">{{ userInitial }}</div>
      <span class="user-name">{{ userDisplayName }}</span>
      <button class="logout-btn" @click="handleLogout" title="退出登录"><i class="fas fa-sign-out-alt"></i></button>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { toggleSidebar } from '../utils/mobileNav.js'
import { fetchNotificationsSummary } from '../utils/api.js'
import { formatUTCDateTime } from '../utils/useTimezone.js'

const router = useRouter()
const route = useRoute()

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

const notificationWrap = ref(null)
const showNotifications = ref(false)
const notifications = ref({
  total: 0,
  analysisPendingCount: 0,
  accountPendingCount: 0,
  items: []
})
let notificationTimer = null

async function loadNotifications(silent = true) {
  try {
    const res = await fetchNotificationsSummary()
    if (res && res.success && res.data) {
      notifications.value = {
        total: Number(res.data.total || 0),
        analysisPendingCount: Number(res.data.analysisPendingCount || 0),
        accountPendingCount: Number(res.data.accountPendingCount || 0),
        items: Array.isArray(res.data.items) ? res.data.items : []
      }
    }
  } catch (e) {
    if (!silent) console.warn('加载消息通知失败:', e)
  }
}

function toggleNotifications() {
  showNotifications.value = !showNotifications.value
  if (showNotifications.value) loadNotifications()
}

function goNotification(item) {
  showNotifications.value = false
  if (item && item.target) router.push(item.target)
}

function formatNotificationTime(value) {
  if (!value) return ''
  try { return formatUTCDateTime(value) } catch { return String(value) }
}

function handleDocumentClick(e) {
  if (!showNotifications.value) return
  if (notificationWrap.value && !notificationWrap.value.contains(e.target)) {
    showNotifications.value = false
  }
}

function handleKeydown(e) {
  if (e.key === 'Escape') showNotifications.value = false
}

function refreshNotifications() {
  loadNotifications()
}

watch(() => route.fullPath, () => {
  showNotifications.value = false
  loadNotifications()
})

onMounted(() => {
  loadNotifications()
  notificationTimer = setInterval(() => loadNotifications(), 30000)
  document.addEventListener('click', handleDocumentClick)
  document.addEventListener('keydown', handleKeydown)
  window.addEventListener('focus', refreshNotifications)
  window.addEventListener('notifications:refresh', refreshNotifications)
})

onBeforeUnmount(() => {
  if (notificationTimer) clearInterval(notificationTimer)
  document.removeEventListener('click', handleDocumentClick)
  document.removeEventListener('keydown', handleKeydown)
  window.removeEventListener('focus', refreshNotifications)
  window.removeEventListener('notifications:refresh', refreshNotifications)
})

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
.notification-wrap { position: relative; display: flex; align-items: center; }
.notification-btn {
  position: relative; width: 38px; height: 38px; border-radius: 50%;
  border: 1px solid #e0e6f0; background: #f8faff; color: #1a237e;
  display: flex; align-items: center; justify-content: center;
  cursor: pointer; font-size: 16px; transition: all 0.2s;
}
.notification-btn:hover, .notification-btn.active { background: #e8eaf6; border-color: #c5cae9; }
.notification-badge {
  position: absolute; top: -4px; right: -4px; min-width: 18px; height: 18px;
  padding: 0 5px; border-radius: 9px; background: #e53935; color: white;
  font-size: 11px; font-weight: 700; line-height: 1;
  display: flex; align-items: center; justify-content: center;
  box-sizing: border-box; box-shadow: 0 0 0 2px #fff;
}
.notification-panel {
  position: absolute; top: calc(100% + 14px); right: 0; width: 360px;
  max-width: calc(100vw - 24px); background: white; border-radius: 14px;
  border: 1px solid #eef1f7; box-shadow: 0 14px 40px rgba(15, 28, 51, 0.18);
  z-index: 1200; overflow: hidden; text-align: left;
}
.notification-panel-header {
  padding: 14px 16px; display: flex; align-items: center; justify-content: space-between;
  gap: 10px; border-bottom: 1px solid #f0f2f7; color: #1a237e; font-size: 14px;
}
.notification-total { font-size: 12px; color: #ef6c00; background: #fff3e0; padding: 3px 8px; border-radius: 10px; }
.notification-summary {
  display: flex; flex-wrap: wrap; gap: 8px; padding: 9px 16px;
  background: #f8faff; border-bottom: 1px solid #f0f2f7; font-size: 12px; color: #607d8b;
}
.notification-list { max-height: 400px; overflow-y: auto; }
.notification-item {
  width: 100%; border: none; background: white; padding: 12px 14px;
  display: flex; align-items: flex-start; gap: 11px; cursor: pointer;
  text-align: left; border-bottom: 1px solid #f5f6fa; transition: background 0.2s;
}
.notification-item:hover { background: #f8faff; }
.notification-item:last-child { border-bottom: none; }
.notification-icon {
  width: 34px; height: 34px; border-radius: 10px; flex-shrink: 0;
  display: flex; align-items: center; justify-content: center; font-size: 14px;
}
.notification-icon.analysis { background: #e8eaf6; color: #1a237e; }
.notification-icon.account { background: #e8f5e9; color: #2e7d32; }
.notification-body { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 3px; }
.notification-title { font-size: 13px; font-weight: 700; color: #263238; line-height: 1.4; }
.notification-desc { font-size: 12px; color: #607d8b; line-height: 1.45; word-break: break-all; }
.notification-time { font-size: 11px; color: #90a4ae; }
.notification-arrow { font-size: 11px; color: #b0bec5; margin-top: 10px; flex-shrink: 0; }
.notification-empty {
  padding: 30px 16px; text-align: center; color: #90a4ae; font-size: 13px;
  display: flex; flex-direction: column; align-items: center; gap: 8px;
}
.notification-empty i { font-size: 24px; color: #cfd8dc; }
.notification-more { padding: 8px 14px; text-align: center; font-size: 11px; color: #90a4ae; background: #fafbfd; border-top: 1px solid #f0f2f7; }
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
  .notification-btn {
    width: 32px;
    height: 32px;
    font-size: 14px;
  }
  .notification-badge {
    min-width: 16px;
    height: 16px;
    font-size: 10px;
    padding: 0 4px;
  }
  .notification-panel {
    position: fixed;
    top: 58px;
    left: 12px;
    right: 12px;
    width: auto;
    max-width: none;
    max-height: calc(100vh - 80px);
    display: flex;
    flex-direction: column;
  }
  .notification-list {
    max-height: none;
    overflow-y: auto;
    flex: 1 1 auto;
    min-height: 0;
  }
  .notification-panel-header,
  .notification-summary,
  .notification-more {
    flex-shrink: 0;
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
