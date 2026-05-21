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
            <div class="card-icon"><i class="fas fa-chart-bar"></i></div>
            <h3>显示设置</h3>
            <div class="card-body">
              <div class="field">
                <label>每页显示条数</label>
                <select v-model="display.pageSize">
                  <option value="5">5 条</option>
                  <option value="10">10 条</option>
                  <option value="20">20 条</option>
                  <option value="50">50 条</option>
                </select>
              </div>
              <div class="field">
                <label>默认时间范围</label>
                <select v-model="display.timeRange">
                  <option value="近30天">近30天</option>
                  <option value="近90天">近90天</option>
                  <option value="近半年">近半年</option>
                  <option value="近一年">近一年</option>
                </select>
              </div>
              <div class="field">
                <label>图表配色方案</label>
                <div class="theme-selector">
                  <div
                    v-for="(t, key) in themeList"
                    :key="key"
                    class="theme-option"
                    :class="{ active: display.theme === key }"
                    @click="selectTheme(key)"
                  >
                    <span class="theme-swatch" :style="{ background: t.primary }"></span>
                    <span class="theme-label">{{ t.name }}</span>
                  </div>
                </div>
              </div>
              <div class="field" v-if="display.theme === 'custom'">
                <label>主题色</label>
                <input type="color" v-model="customColor" @input="applyCustomColor">
              </div>
              <button class="save-btn" @click="saveDisplay">保存</button>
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
import { ref, onMounted } from 'vue'
import Sidebar from '../components/Sidebar.vue'
import TopBar from '../components/TopBar.vue'
import { getThemes, getTheme, applyTheme, getSavedTheme } from '../theme.js'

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

const display = ref({
  pageSize: '10',
  timeRange: '近30天',
  theme: 'default'
})

const customColor = ref('#1a237e')

const themeList = ref(getThemes())

const dbInfo = ref({
  version: 'MySQL 8.0',
  drugCount: '-',
  userCount: '-',
  recordCount: '-',
  serverTime: new Date().toLocaleString()
})

const version = ref('v2.1.0')

function selectTheme(key) {
  display.value.theme = key
  if (key !== 'custom') {
    applyTheme(key)
  }
}

function applyCustomColor() {
  const t = { ...getTheme('default'), primary: customColor.value, primaryLight: customColor.value, sidebarBg: customColor.value, headerColor: customColor.value, accent: customColor.value, chartLine: customColor.value }
  const root = document.documentElement
  for (const [k, v] of Object.entries(t)) {
    if (k === 'name') continue
    root.style.setProperty(`--${k.replace(/([A-Z])/g, '-$1').toLowerCase()}`, v)
  }
}

onMounted(async () => {
  try {
    const v = await fetch('/version.txt')
    if (v.ok) version.value = (await v.text()).trim()
  } catch {}
  try {
    const d = await (await fetch('/api/drugs')).json()
    if (d.success) dbInfo.value.drugCount = d.data.length
    const p = await (await fetch('/api/personnel')).json()
    if (p.success) dbInfo.value.userCount = p.data.length
    const s = await (await fetch('/api/stats')).json()
    if (s.success) dbInfo.value.recordCount = s.data.itemCount
    const v = await (await fetch('/api/db-version')).json()
    if (v.success) dbInfo.value.version = v.data
    dbInfo.value.serverTime = new Date().toLocaleString()
  } catch {}
  try {
    const r = await (await fetch('/api/settings')).json()
    if (r.success && r.data) {
      if (r.data.ootRule) alertConfig.value.ootRule = r.data.ootRule
      if (r.data.oosNotify !== undefined) alertConfig.value.oosNotify = r.data.oosNotify
      if (r.data.rsdLimit) alertConfig.value.rsdLimit = r.data.rsdLimit
      if (r.data.calibrateDays) alertConfig.value.calibrateDays = r.data.calibrateDays
      if (r.data.pageSize) display.value.pageSize = r.data.pageSize
      if (r.data.timeRange) display.value.timeRange = r.data.timeRange
      if (r.data.theme) display.value.theme = r.data.theme
    }
  } catch {}
  // 应用已保存的主题
  const saved = getSavedTheme()
  if (display.value.theme === 'default' && saved !== 'default') {
    display.value.theme = saved
  }
  applyTheme(display.value.theme)
})

async function saveLab() { alert('实验室信息已保存') }
async function saveAlert() {
  try {
    const r = await (await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(alertConfig.value)
    })).json()
    if (r.success) alert('预警参数已保存')
    else alert(r.message || '保存失败')
  } catch { alert('保存失败') }
}
async function saveDisplay() {
  try {
    const r = await (await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(display.value)
    })).json()
    if (r.success) alert('显示设置已保存')
    else alert(r.message || '保存失败')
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

.theme-selector { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
.theme-option { display: flex; align-items: center; gap: 8px; padding: 8px 10px; border: 2px solid #e0e0e0; border-radius: 8px; cursor: pointer; transition: all 0.2s; }
.theme-option:hover { border-color: var(--primary, #1a237e); }
.theme-option.active { border-color: var(--primary, #1a237e); background: #e8eaf6; }
.theme-swatch { display: inline-block; width: 20px; height: 20px; border-radius: 50%; border: 1px solid #e0e0e0; flex-shrink: 0; }
.theme-label { font-size: 12px; color: #37474f; }
</style>
