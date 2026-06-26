<template>
  <div class="init-page">
    <div class="card">
      <div class="header">
        <i class="fas fa-database"></i>
        <h2>数据库初始化</h2>
        <p>数据库连接设置与初始化向导</p>
      </div>

      <!-- 已初始化提示 -->
      <div v-if="initialized" class="blocked">
        <i class="fas fa-check-circle"></i>
        <h3>数据库已初始化</h3>
        <p>检测到数据库中已有数据记录，初始化页面不可用。</p>
        <div class="btn-row" style="justify-content:center;">
          <button class="btn btn-primary" @click="$router.push('/login')"><i class="fas fa-sign-in-alt"></i> 去登录</button>
          <button class="btn btn-outline" @click="$router.push('/dashboard')"><i class="fas fa-home"></i> 返回首页</button>
        </div>
      </div>

      <!-- 步骤指示器 -->
      <template v-if="!initialized">
      <div class="steps">
        <div class="step" :class="{ active: step >= 1, done: step > 1 }">
          <div class="step-num"><i class="fas fa-cog"></i></div>
          <span>连接设置</span>
        </div>
        <div class="step-line" :class="{ active: step > 1 }"></div>
        <div class="step" :class="{ active: step >= 2, done: step > 2 }">
          <div class="step-num"><i class="fas fa-plug"></i></div>
          <span>测试连接</span>
        </div>
        <div class="step-line" :class="{ active: step > 2 }"></div>
        <div class="step" :class="{ active: step >= 3 }">
          <div class="step-num"><i class="fas fa-rocket"></i></div>
          <span>初始化</span>
        </div>
      </div>

      <!-- Step 1: 连接设置 -->
      <div v-if="step === 1" class="step-content">
        <h3><i class="fas fa-cog"></i> 数据库连接设置</h3>
        <p class="desc">请输入 MySQL 数据库的连接信息，这些信息将保存到服务器配置文件中。</p>
        <div class="form">
          <div class="form-row">
            <div class="form-group flex-1">
              <label>MySQL 主机地址</label>
              <input v-model="form.host" placeholder="127.0.0.1" />
            </div>
            <div class="form-group form-group-sm">
              <label>端口</label>
              <input v-model.number="form.port" type="number" placeholder="3306" />
            </div>
            <div class="form-group flex-1">
              <label>数据库名称</label>
              <input v-model="form.database" placeholder="lab_trend" />
            </div>
          </div>
          <div class="form-row">
            <div class="form-group flex-1">
              <label>用户名</label>
              <input v-model="form.user" placeholder="root" />
            </div>
            <div class="form-group flex-1">
              <label>密码</label>
              <input v-model="form.password" type="password" placeholder="数据库密码" />
            </div>
          </div>
          <div class="btn-row">
            <button class="btn btn-primary" :disabled="saving" @click="saveConfig">
              <i v-if="saving" class="fas fa-spinner fa-spin"></i>
              <i v-else class="fas fa-save"></i>
              {{ saving ? '保存中...' : '保存配置' }}
            </button>
          </div>
          <div v-if="configMsg" class="result" :class="{ success: configMsg.success, error: !configMsg.success }">
            <i :class="configMsg.success ? 'fas fa-check-circle' : 'fas fa-times-circle'"></i>
            <span>{{ configMsg.message }}</span>
          </div>
        </div>
      </div>

      <!-- Step 2: 测试连接 -->
      <div v-if="step === 2" class="step-content">
        <h3><i class="fas fa-plug"></i> 测试数据库连接</h3>
        <p class="desc">验证数据库连接信息是否正确。</p>
        <div class="info">
          <i class="fas fa-info-circle"></i>
          <span>{{ form.host }}:{{ form.port }} / {{ form.database }} / {{ form.user }}</span>
        </div>
        <div class="btn-row">
          <button class="btn btn-primary" :disabled="testing" @click="testConnection">
            <i v-if="testing" class="fas fa-spinner fa-spin"></i>
            <i v-else class="fas fa-plug"></i>
            {{ testing ? '测试中...' : '测试连接' }}
          </button>
          <button class="btn btn-outline" @click="step = 1">
            <i class="fas fa-arrow-left"></i> 返回修改
          </button>
        </div>
        <div v-if="testResult" class="result" :class="{ success: testResult.success, error: !testResult.success }">
          <i :class="testResult.success ? 'fas fa-check-circle' : 'fas fa-times-circle'"></i>
          <span>{{ testResult.message }}</span>
        </div>
        <div v-if="testResult && testResult.success" class="btn-row" style="margin-top: 20px;">
          <button class="btn btn-primary" @click="step = 3"><i class="fas fa-arrow-right"></i> 下一步，开始初始化</button>
        </div>
      </div>

      <!-- Step 3: 初始化 -->
      <div v-if="step === 3" class="step-content">
        <h3><i class="fas fa-rocket"></i> 初始化数据库</h3>
        <div class="info">
          <i class="fas fa-info-circle"></i>
          <span>该操作将创建所有必要的数据表（用户表、药品表、检验项目表、检验数据表（含取样日期、报告日期、包装规格、代表数量、生产厂家等列）、人员表、报告表、分类表、数据导入表、预警规则表、预警事件表、登录日志表、质量标准表等），并在表为空时插入默认数据（管理员账号、分类、预警规则等）。如表中已有数据则不会覆盖。</span>
        </div>
        <div class="btn-row">
          <button class="btn btn-outline" @click="step = 2"><i class="fas fa-arrow-left"></i> 返回</button>
          <button class="btn btn-primary" :disabled="loading" @click="init">
            <i v-if="loading" class="fas fa-spinner fa-spin"></i>
            <i v-else class="fas fa-play"></i>
            {{ loading ? '初始化中...' : '开始初始化' }}
          </button>
        </div>
        <div v-if="initResult" class="result" :class="{ success: initResult.success, error: !initResult.success }">
          <i :class="initResult.success ? 'fas fa-check-circle' : 'fas fa-times-circle'"></i>
          <span>{{ initResult.message }}</span>
        </div>
        <div v-if="initResult && initResult.success" class="done-actions">
          <p>初始化已完成！</p>
          <button class="btn btn-primary" @click="$router.push('/login')"><i class="fas fa-sign-in-alt"></i> 去登录</button>
          <button class="btn btn-outline" @click="$router.push('/dashboard')"><i class="fas fa-home"></i> 返回首页</button>
        </div>
      </div>

      <div class="footer" v-if="!(step === 3 && initResult && initResult.success)">
        <router-link to="/dashboard">返回首页</router-link>
        <router-link to="/login">去登录</router-link>
      </div>
      </template>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { authFetch } from '../utils/api.js'

const router = useRouter()

const step = ref(1)
const loading = ref(false)
const saving = ref(false)
const testing = ref(false)
const initialized = ref(false)
const configMsg = ref(null)
const testResult = ref(null)
const initResult = ref(null)

const form = ref({
  host: '127.0.0.1',
  port: 3306,
  user: 'root',
  password: '',
  database: 'lab_trend'
})

onMounted(async () => {
  try {
    const status = await fetch('/api/db-init-status').then(r => r.json())
    if (status.success && status.data.initialized) {
      initialized.value = true
      return
    }
  } catch {}
  try {
    const r = await fetch('/api/db-config').then(r => r.json())
    if (r.success && r.data) {
      form.value.host = r.data.host || form.value.host
      form.value.port = r.data.port || form.value.port
      form.value.user = r.data.user || form.value.user
      form.value.password = r.data.password || ''
      form.value.database = r.data.database || form.value.database
    }
  } catch {}
})

async function testConnection() {
  testing.value = true
  testResult.value = null
  try {
    const r = await fetch('/api/db-test-connection', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form.value)
    }).then(r => r.json())
    testResult.value = r
  } catch {
    testResult.value = { success: false, message: '网络错误，请确保后端服务已启动' }
  }
  testing.value = false
}

async function saveConfig() {
  saving.value = true
  configMsg.value = null
  try {
    const r = await fetch('/api/db-config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form.value)
    }).then(r => r.json())
    configMsg.value = r
    if (r.success) {
      step.value = 2
    }
  } catch {
    configMsg.value = { success: false, message: '网络错误，请确保后端服务已启动' }
  }
  saving.value = false
}

async function init() {
  loading.value = true
  initResult.value = null
  try {
    const r = await authFetch('/api/init-database', { method: 'POST' })
    initResult.value = r
  } catch {
    initResult.value = { success: false, message: '网络错误，请确保后端服务已启动' }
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
  width: 580px;
  box-shadow: 0 4px 25px rgba(0,0,0,0.08);
}
.header { text-align: center; margin-bottom: 32px; }
.header i { font-size: 48px; color: #1a237e; margin-bottom: 12px; }
.header h2 { font-size: 22px; color: #1a237e; margin-bottom: 6px; }
.header p { color: #90a4ae; font-size: 14px; margin: 0; }

/* Steps indicator */
.steps {
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 32px;
  gap: 0;
}
.step {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  opacity: 0.4;
  transition: all 0.3s;
}
.step.active { opacity: 1; }
.step.done { opacity: 0.7; }
.step-num {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 18px;
  background: #e0e0e0;
  color: #999;
  transition: all 0.3s;
}
.step.active .step-num {
  background: linear-gradient(135deg, #1a237e, #3949ab);
  color: white;
}
.step.done .step-num {
  background: #4caf50;
  color: white;
}
.step span { font-size: 12px; color: #666; white-space: nowrap; }
.step.active span { color: #1a237e; font-weight: 600; }
.step-line {
  width: 60px;
  height: 2px;
  background: #e0e0e0;
  margin: 0 8px 24px;
  transition: background 0.3s;
}
.step-line.active { background: #4caf50; }

/* Step content */
.step-content { margin-bottom: 24px; }
.step-content h3 {
  font-size: 16px;
  color: #1a237e;
  margin-bottom: 8px;
  display: flex;
  align-items: center;
  gap: 8px;
}
.step-content .desc {
  font-size: 13px;
  color: #90a4ae;
  margin-bottom: 20px;
}

/* Form */
.form { margin-bottom: 4px; }
.form-row {
  display: flex;
  gap: 12px;
  margin-bottom: 14px;
}
.form-group {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.form-group.flex-1 { flex: 1; }
.form-group-sm { width: 100px; flex-shrink: 0; }
.form-group label {
  font-size: 13px;
  font-weight: 600;
  color: #455a64;
}
.form-group input {
  padding: 10px 14px;
  border: 1.5px solid #e0e0e0;
  border-radius: 8px;
  font-size: 14px;
  outline: none;
  transition: border-color 0.2s;
  background: #fafafa;
  width: 100%;
  box-sizing: border-box;
}
.form-group input:focus {
  border-color: #3949ab;
  background: white;
}
.btn-row {
  display: flex;
  gap: 10px;
  margin-top: 16px;
  flex-wrap: wrap;
}
.btn {
  padding: 10px 24px;
  border: none;
  border-radius: 8px;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  transition: all 0.2s;
}
.btn:disabled { opacity: 0.5; cursor: not-allowed; }
.btn-primary {
  background: linear-gradient(135deg, #1a237e, #3949ab);
  color: white;
}
.btn-primary:hover:not(:disabled) { box-shadow: 0 4px 12px rgba(26,35,126,0.3); }
.btn-outline {
  background: white;
  color: #1a237e;
  border: 1.5px solid #1a237e;
}
.btn-outline:hover:not(:disabled) { background: #f0f0ff; }

/* Info */
.info {
  background: #e3f2fd;
  border-radius: 10px;
  padding: 12px 16px;
  display: flex;
  gap: 10px;
  align-items: center;
  text-align: left;
  font-size: 13px;
  color: #1565c0;
  margin-bottom: 20px;
  line-height: 1.5;
}
.info i { font-size: 18px; flex-shrink: 0; }

/* Blocked */
.blocked { text-align: center; padding: 40px 0; }
.blocked i { font-size: 64px; color: #4caf50; margin-bottom: 16px; }
.blocked h3 { font-size: 20px; color: #1a237e; margin-bottom: 10px; }
.blocked p { color: #90a4ae; font-size: 14px; margin-bottom: 24px; }

/* Result */
.result {
  border-radius: 10px;
  padding: 12px 16px;
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 14px;
  font-weight: 500;
  margin-top: 16px;
}
.result.success { background: #e8f5e9; color: #2e7d32; }
.result.error { background: #ffebee; color: #c62828; }
.result i { font-size: 20px; }

/* Done actions */
.done-actions {
  text-align: center;
  margin-top: 24px;
  padding-top: 20px;
  border-top: 1px solid #eee;
}
.done-actions p {
  font-size: 15px;
  color: #2e7d32;
  margin-bottom: 16px;
  font-weight: 600;
}
.done-actions .btn-row { justify-content: center; }

/* Footer */
.footer {
  display: flex;
  justify-content: center;
  gap: 16px;
  margin-top: 8px;
}
.footer a {
  color: #1565c0;
  text-decoration: none;
  font-size: 13px;
}
.footer a:hover { text-decoration: underline; }
</style>
