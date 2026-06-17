<template>
  <div class="init-page">
    <div class="card">
      <div class="header">
        <i class="fas fa-database"></i>
        <h2>数据库初始化</h2>
        <p>创建数据表并初始化默认数据</p>
      </div>

      <div class="info">
        <i class="fas fa-info-circle"></i>
        <span>该操作将创建所有必要的数据表（用户表、药品表、检验项目表、检验数据表、人员表、报告表、分类表、数据导入表、预警规则表、预警事件表、登录日志表等），并在表为空时插入默认数据（管理员账号、分类、预警规则等）。如表中已有数据则不会覆盖。</span>
      </div>

      <div class="actions">
        <button class="btn" :disabled="loading" @click="init">
          <i v-if="loading" class="fas fa-spinner fa-spin"></i>
          <i v-else class="fas fa-play"></i>
          {{ loading ? '初始化中...' : '开始初始化' }}
        </button>
      </div>

      <div v-if="result" class="result" :class="{ success: result.success, error: !result.success }">
        <i :class="result.success ? 'fas fa-check-circle' : 'fas fa-times-circle'"></i>
        <span>{{ result.message }}</span>
      </div>

      <div class="footer">
        <router-link to="/dashboard">返回首页</router-link>
        <router-link to="/login">去登录</router-link>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { authFetch } from '../utils/api.js'

const loading = ref(false)
const result = ref(null)

async function init() {
  loading.value = true
  result.value = null
  try {
    const r = await authFetch('/api/init-database', { method: 'POST' })
    result.value = r
  } catch {
    result.value = { success: false, message: '网络错误，请确保后端服务已启动' }
  }
  loading.value = false
}
</script>

<style scoped>
.init-page {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #f5f7fa;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
}
.card {
  background: white;
  border-radius: 16px;
  padding: 40px;
  width: 480px;
  box-shadow: 0 4px 25px rgba(0,0,0,0.08);
  text-align: center;
}
.header i {
  font-size: 48px;
  color: #1a237e;
  margin-bottom: 12px;
}
.header h2 {
  font-size: 22px;
  color: #1a237e;
  margin-bottom: 6px;
}
.header p {
  color: #90a4ae;
  font-size: 14px;
  margin-bottom: 24px;
}
.info {
  background: #e3f2fd;
  border-radius: 10px;
  padding: 14px 18px;
  display: flex;
  gap: 10px;
  align-items: flex-start;
  text-align: left;
  font-size: 13px;
  color: #1565c0;
  margin-bottom: 24px;
  line-height: 1.5;
}
.info i {
  font-size: 18px;
  margin-top: 1px;
  flex-shrink: 0;
}
.actions { margin-bottom: 20px; }
.btn {
  padding: 12px 36px;
  border: none;
  border-radius: 10px;
  background: linear-gradient(135deg, #1a237e, #3949ab);
  color: white;
  font-size: 15px;
  font-weight: 600;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
.btn:disabled { opacity: 0.6; cursor: not-allowed; }
.result {
  border-radius: 10px;
  padding: 12px 18px;
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 14px;
  font-weight: 500;
  margin-bottom: 20px;
}
.result.success { background: #e8f5e9; color: #2e7d32; }
.result.error { background: #ffebee; color: #c62828; }
.result i { font-size: 20px; }
.footer {
  display: flex;
  justify-content: center;
  gap: 16px;
}
.footer a {
  color: #1565c0;
  text-decoration: none;
  font-size: 13px;
}
.footer a:hover { text-decoration: underline; }
</style>
