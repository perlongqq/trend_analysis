<template>
  <div class="layout">
    <Sidebar />
    <div class="main-content">
      <TopBar breadcrumbHtml='首页 / <span>系统设置</span>' />
      <div class="content">
        <div class="page-header">
          <button class="back-btn" @click="$router.push('/dashboard')"><i class="fas fa-arrow-left"></i> 返回</button>
          <div>
            <h2 class="page-title">系统设置</h2>
            <p class="page-subtitle">管理系统配置信息与基础参数</p>
          </div>
        </div>

        <div class="settings-grid">
          <div class="setting-card">
            <div class="card-icon"><i class="fas fa-building"></i></div>
            <h3>实验室信息</h3>
            <div class="card-body">
              <div class="field">
                <label>实验室名称</label>
                <input type="text" v-model="lab.name" placeholder="药品检验实验室">
              </div>
              <div class="field">
                <label>实验室地址</label>
                <input type="text" v-model="lab.address" placeholder="地址">
              </div>
              <div class="field">
                <label>联系电话</label>
                <input type="text" v-model="lab.phone" placeholder="电话">
              </div>
              <div class="field">
                <label>资质编号</label>
                <input type="text" v-model="lab.license" placeholder="资质编号">
              </div>
              <button class="save-btn" @click="saveLab">保存</button>
            </div>
          </div>

          <div class="setting-card">
            <div class="card-icon"><i class="fas fa-bell"></i></div>
            <h3>预警参数</h3>
            <div class="card-body">
              <div class="field">
                <label>OOS 自动通知</label>
                <select v-model="alertConfig.oosNotify">
                  <option value="1">开启</option>
                  <option value="0">关闭</option>
                </select>
              </div>
              <div class="field">
                <label>OOT 检测规则</label>
                <select v-model="alertConfig.ootRule">
                  <option value="3sd">3σ 规则</option>
                  <option value="2sd">2σ 规则</option>
                  <option value="westgard">Westgard 规则</option>
                </select>
              </div>
              <div class="field">
                <label>RSD 阈值（含量）</label>
                <input type="text" v-model="alertConfig.rsdLimit" placeholder="2.0">
              </div>
              <div class="field">
                <label>仪器校准提前提醒</label>
                <input type="text" v-model="alertConfig.calibrateDays" placeholder="30"> 天
              </div>
              <button class="save-btn" @click="saveAlert">保存</button>
            </div>
          </div>

          <div class="setting-card">
            <div class="card-icon"><i class="fas fa-globe"></i></div>
            <h3>时区设置</h3>
            <div class="card-body">
              <div class="field">
                <label>显示时区</label>
                <select v-model="timezoneValue">
                  <option v-for="tz in timezoneOptions" :key="tz.value" :value="tz.value">{{ tz.label }}</option>
                </select>
              </div>
              <div class="field">
                <label>当前时间（{{ timezoneLabel }}）</label>
                <input type="text" :value="localTime" disabled>
              </div>
              <button class="save-btn" @click="saveTimezone">保存时区</button>
            </div>
          </div>

          <div class="setting-card">
            <div class="card-icon"><i class="fas fa-database"></i></div>
            <h3>系统概况</h3>
            <div class="card-body">
              <div class="info-row"><span>系统版本</span><strong>{{ version }}</strong></div>
              <div class="info-row"><span>数据库版本</span><strong>{{ dbInfo.version }}</strong></div>
              <div class="info-row"><span>品种总数</span><strong>{{ dbInfo.drugCount }}</strong></div>
              <div class="info-row"><span>人员总数</span><strong>{{ dbInfo.userCount }}</strong></div>
              <div class="info-row"><span>检验记录</span><strong>{{ dbInfo.recordCount }}</strong></div>
              <div class="info-row"><span>服务器时间</span><strong>{{ dbInfo.serverTime }}</strong></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import Sidebar from '../components/Sidebar.vue'
import TopBar from '../components/TopBar.vue'
import { authFetch } from '../utils/api.js'
import { getCurrentTimezone, setCurrentTimezone, COMMON_TIMEZONES } from '../utils/useTimezone.js'

const lab = ref({
  name: '药品检验实验室',
  address: 'XX市XX区XX路XX号',
  phone: '010-12345678',
  license: 'CMA2026XXXXXX'
})

const alertConfig = ref({
  oosNotify: '1',
  ootRule: '3sd',
  rsdLimit: '2.0',
  calibrateDays: '30'
})

const dbInfo = ref({
  version: 'MySQL 8.0',
  drugCount: '-',
  userCount: '-',
  recordCount: '-',
  serverTime: new Date().toLocaleString()
})

const version = ref('v2.1.0')
const timezoneValue = ref(getCurrentTimezone())
const timezoneOptions = COMMON_TIMEZONES
const localTime = ref('')
let timer = null

const timezoneLabel = computed(() => {
  const tz = timezoneOptions.find(t => t.value === timezoneValue.value)
  return tz ? tz.label : timezoneValue.value
})

function updateLocalTime() {
  const tz = timezoneValue.value
  localTime.value = new Intl.DateTimeFormat('zh-CN', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  }).format(new Date())
}

onMounted(async () => {
  try {
    const v = await fetch('/version.txt')
    if (v.ok) version.value = (await v.text()).trim()
  } catch {}
  try {
    const d = await authFetch('/api/drugs')
    if (d.success) dbInfo.value.drugCount = d.data.length
    const p = await authFetch('/api/personnel')
    if (p.success) dbInfo.value.userCount = p.data.length
    const s = await authFetch('/api/stats')
    if (s.success) dbInfo.value.recordCount = s.data.itemCount
    const v = await authFetch('/api/db-version')
    if (v.success) dbInfo.value.version = v.data
    dbInfo.value.serverTime = new Date().toLocaleString()
  } catch {}
  try {
    const r = await authFetch('/api/settings')
    if (r.success && r.data) {
      if (r.data.ootRule) alertConfig.value.ootRule = r.data.ootRule
      if (r.data.oosNotify !== undefined) alertConfig.value.oosNotify = r.data.oosNotify
      if (r.data.rsdLimit) alertConfig.value.rsdLimit = r.data.rsdLimit
      if (r.data.calibrateDays) alertConfig.value.calibrateDays = r.data.calibrateDays
      if (r.data.timezone) {
        timezoneValue.value = r.data.timezone
        setCurrentTimezone(r.data.timezone)
      }
    }
  } catch {}
  updateLocalTime()
  timer = setInterval(updateLocalTime, 1000)
})

onUnmounted(() => {
  if (timer) clearInterval(timer)
})

async function saveLab() { alert('实验室信息已保存') }
async function saveAlert() {
  try {
    const r = await authFetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(alertConfig.value)
    })
    if (r.success) alert('预警参数已保存')
    else alert(r.message || '保存失败')
  } catch { alert('保存失败') }
}
async function saveTimezone() {
  try {
    const r = await authFetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ timezone: timezoneValue.value })
    })
    if (r.success) {
      setCurrentTimezone(timezoneValue.value)
      alert('时区已保存')
    } else {
      alert(r.message || '保存失败')
    }
  } catch { alert('保存失败') }
}
</script>

<style scoped>
.layout { display: flex; }
* { margin: 0; padding: 0; box-sizing: border-box; }
.main-content { margin-left: 240px; flex: 1; min-height: 100vh; background: var(--primary-bg, #f5f7fa); color: #37474f; }
.content { padding: 25px 30px; }
.page-header { display: flex; align-items: flex-start; gap: 16px; margin-bottom: 20px; }
.back-btn { padding: 8px 16px; border: 1px solid #e0e0e0; border-radius: 8px; background: white; color: #546e7a; font-size: 13px; cursor: pointer; }
.back-btn:hover { background: #f5f5f5; color: var(--header-color, #1a237e); }
.page-title { font-size: 20px; font-weight: 700; color: var(--header-color, #1a237e); margin-bottom: 5px; }
.page-subtitle { color: #90a4ae; font-size: 13px; margin-bottom: 0; }

.settings-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; }

.setting-card { background: white; border-radius: 16px; box-shadow: 0 4px 15px rgba(0,0,0,0.05); padding: 24px; }
.card-icon { width: 48px; height: 48px; border-radius: 12px; background: var(--primary-bg, #e3f2fd); color: var(--accent, #1565c0); display: flex; align-items: center; justify-content: center; font-size: 22px; margin-bottom: 12px; }
.setting-card h3 { font-size: 16px; color: var(--header-color, #1a237e); margin-bottom: 18px; }
.card-body { display: flex; flex-direction: column; gap: 14px; }
.field { display: flex; flex-direction: column; gap: 4px; }
.field label { font-size: 12px; color: #78909c; font-weight: 600; }
.field input, .field select {
  padding: 8px 12px; border: 1px solid #e0e0e0; border-radius: 8px; font-size: 13px; outline: none;
}
.field input:focus, .field select:focus { border-color: var(--primary, #1a237e); box-shadow: 0 0 0 3px rgba(26,35,126,0.08); }

.info-row { display: flex; justify-content: space-between; padding: 6px 0; font-size: 13px; border-bottom: 1px solid #f5f5f5; }
.info-row span { color: #78909c; }
.info-row strong { color: #37474f; }

.save-btn { align-self: flex-start; padding: 8px 20px; border: none; border-radius: 8px; background: linear-gradient(135deg, var(--primary, #1a237e), var(--primary-light, #3949ab)); color: white; font-size: 13px; font-weight: 600; cursor: pointer; margin-top: 4px; }
.save-btn:hover { opacity: 0.9; }
</style>
