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

          <div class="setting-card full-width">
            <div class="card-icon"><i class="fas fa-robot"></i></div>
            <h3>AI 智能校验</h3>
            <div class="card-body">
              <p class="ai-hint">配置兼容 OpenAI 协议的 AI 接口后，系统会按设定周期分批校验「检验数据管理」中的数据：每次校验设定条数，下次自动接着校验尚未校验的部分，全部完成后自动开始新一轮循环校验。未配置 API Key 时仍会执行本地规则校验。</p>

              <div class="ai-form-grid">
                <div class="field">
                  <label>周期校验</label>
                  <select v-model="aiConfig.enabled">
                    <option value="1">开启</option>
                    <option value="0">关闭</option>
                  </select>
                </div>
                <div class="field">
                  <label>校验周期</label>
                  <div class="inline-field">
                    <input type="number" min="1" step="1" v-model="aiConfig.intervalHours" placeholder="24">
                    <span>小时</span>
                  </div>
                </div>
                <div class="field">
                  <label>每次校验条数</label>
                  <div class="inline-field">
                    <input type="number" min="1" max="100000" step="100" v-model="aiConfig.batchSize" placeholder="2000">
                    <span>条</span>
                  </div>
                </div>
                <div class="field">
                  <label>API 地址（OpenAI 兼容）</label>
                  <input type="text" v-model="aiConfig.baseUrl" placeholder="https://api.openai.com/v1">
                </div>
                <div class="field">
                  <label>模型名称</label>
                  <input type="text" v-model="aiConfig.model" placeholder="gpt-4o-mini">
                </div>
                <div class="field ai-key-field">
                  <label>
                    API Key
                    <span class="key-state" :class="{ ok: aiConfig.hasKey }">{{ aiConfig.hasKey ? '已配置' : '未配置' }}</span>
                  </label>
                  <input type="password" v-model="aiConfig.apiKey" :placeholder="aiConfig.hasKey ? '已保存，留空则不修改' : 'sk-...'" autocomplete="new-password">
                  <label class="clear-key" v-if="aiConfig.hasKey">
                    <input type="checkbox" v-model="aiConfig.clearKey"> 清除已保存的密钥
                  </label>
                </div>
                <div class="field ai-prompt-field">
                  <label>审核提示词（可选）</label>
                  <textarea v-model="aiConfig.prompt" rows="3" placeholder="例如：重点关注含量项目的趋势变化"></textarea>
                </div>
              </div>

              <div class="ai-actions">
                <button class="save-btn" @click="saveAi" :disabled="aiSaving">{{ aiSaving ? '保存中…' : '保存配置' }}</button>
                <button class="tool-btn" @click="testAi" :disabled="aiTesting"><i class="fas fa-plug"></i> {{ aiTesting ? '测试中…' : '测试连接' }}</button>
                <button class="tool-btn" @click="runAiNow" :disabled="aiRunning"><i class="fas fa-play"></i> {{ aiRunning ? '校验中…' : '立即校验一批' }}</button>
                <span v-if="aiMessage" class="ai-message" :class="aiMessageOk ? 'ok' : 'err'">{{ aiMessage }}</span>
              </div>

              <div class="ai-status">
                <div class="info-row"><span>运行状态</span><strong>{{ aiStatus.running ? '校验进行中…' : (aiStatus.enabled ? '已启用' : '未启用') }}</strong></div>
                <div class="info-row"><span>上次校验</span><strong>{{ fmtTime(aiStatus.lastRunAt) }}</strong></div>
                <div class="info-row"><span>下次校验</span><strong>{{ aiStatus.enabled ? fmtTime(aiStatus.nextRunAt) : '—' }}</strong></div>
              </div>

              <div class="ai-result" v-if="aiStatus.latest">
                <div class="ai-result-head">
                  <strong>最近一次结果</strong>
                  <span class="ai-badge" :class="aiStatus.latest.status">{{ aiStatusLabel(aiStatus.latest.status) }}</span>
                  <span class="ai-run-time">{{ fmtTime(aiStatus.latest.started_at) }} · {{ aiStatus.latest.trigger_type === 'manual' ? '手动' : '定时' }}</span>
                </div>
                <div class="ai-stats">
                  <span>本轮 <b>{{ aiStatus.latest.total || 0 }}</b></span>
                  <span>合格 <b class="ok">{{ aiStatus.latest.pass_count || 0 }}</b></span>
                  <span>不合格 <b class="err">{{ aiStatus.latest.fail_count || 0 }}</b></span>
                  <span>定性 <b>{{ aiStatus.latest.qualitative_count || 0 }}</b></span>
                  <span>OOT <b class="warn">{{ aiStatus.latest.oot_count || 0 }}</b></span>
                </div>
                <div class="ai-progress" v-if="aiStatus.latest.dataset_total">
                  <div class="ai-progress-text">
                    累计已校验 <strong>{{ aiStatus.latest.validated_after || 0 }}</strong> / {{ aiStatus.latest.dataset_total }} 条，剩余 <strong>{{ aiStatus.latest.remaining_count || 0 }}</strong> 条
                  </div>
                  <div class="ai-progress-track">
                    <div class="ai-progress-fill" :style="{ width: aiProgressPercent + '%' }"></div>
                  </div>
                </div>
                <div class="ai-summary" v-if="aiStatus.latest.ai_summary">{{ aiStatus.latest.ai_summary }}</div>
                <div class="ai-error" v-if="aiStatus.latest.ai_error">AI 审核未完成：{{ aiStatus.latest.ai_error }}</div>
                <div class="ai-history" v-if="aiStatus.runs && aiStatus.runs.length > 1">
                  <div class="ai-history-title">历史记录</div>
                  <div class="ai-history-row" v-for="r in aiStatus.runs" :key="r.id">
                    <span>{{ fmtTime(r.started_at) }}</span>
                    <span>{{ r.trigger_type === 'manual' ? '手动' : '定时' }}</span>
                    <span class="ai-badge" :class="r.status">{{ aiStatusLabel(r.status) }}</span>
                    <span>本轮 {{ r.total || 0 }} 条：合格 {{ r.pass_count || 0 }} / 不合格 {{ r.fail_count || 0 }} / 定性 {{ r.qualitative_count || 0 }} / OOT {{ r.oot_count || 0 }}</span>
                  </div>
                </div>
              </div>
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
import { authFetch, fetchAiValidationStatus, runAiValidation, testAiConnection } from '../utils/api.js'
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
let aiPollTimer = null

// === AI 接入配置 ===
const aiConfig = ref({
  enabled: '0',
  intervalHours: 24,
  batchSize: 2000,
  baseUrl: 'https://api.openai.com/v1',
  model: 'gpt-4o-mini',
  apiKey: '',
  prompt: '',
  hasKey: false,
  clearKey: false
})
const aiStatus = ref({
  enabled: false,
  running: false,
  lastRunAt: null,
  nextRunAt: null,
  latest: null,
  runs: []
})
const aiSaving = ref(false)
const aiTesting = ref(false)
const aiRunning = ref(false)
const aiMessage = ref('')
const aiMessageOk = ref(true)

const aiProgressPercent = computed(() => {
  const l = aiStatus.value.latest
  if (!l || !Number(l.dataset_total)) return 0
  return Math.max(0, Math.min(100, Math.round((Number(l.validated_after || 0) / Number(l.dataset_total)) * 100)))
})

function fmtTime(value) {
  if (!value) return '—'
  const s = String(value)
  // MySQL datetime 字符串按原样显示，避免时区二次换算
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}/.test(s)) return s.slice(0, 19).replace('T', ' ')
  const d = new Date(s)
  return isNaN(d.getTime()) ? s : d.toLocaleString('zh-CN', { hour12: false })
}

function aiStatusLabel(status) {
  return {
    success: '已完成',
    partial: '校验完成（AI 未完成）',
    failed: '失败',
    running: '进行中'
  }[status] || status || '未知'
}

async function loadAiStatus() {
  try {
    const r = await fetchAiValidationStatus()
    if (r.success && r.data) {
      aiStatus.value = r.data
      aiRunning.value = !!r.data.running
    }
  } catch {}
}

function stopAiPolling() {
  if (aiPollTimer) {
    clearInterval(aiPollTimer)
    aiPollTimer = null
  }
}

function startAiPolling() {
  stopAiPolling()
  let ticks = 0
  aiPollTimer = setInterval(async () => {
    ticks++
    await loadAiStatus()
    if (!aiStatus.value.running || ticks > 160) {
      stopAiPolling()
      aiRunning.value = false
      const latest = aiStatus.value.latest
      if (latest && latest.status === 'failed') {
        aiMessage.value = '校验失败：' + (latest.message || '未知错误')
        aiMessageOk.value = false
      } else if (latest && latest.status === 'partial') {
        aiMessage.value = '本地校验已完成，但 AI 审核未完成'
        aiMessageOk.value = false
      } else {
        aiMessage.value = '校验已完成'
        aiMessageOk.value = true
      }
    }
  }, 2500)
}

async function saveAi() {
  if (aiSaving.value) return
  aiSaving.value = true
  aiMessage.value = ''
  try {
    const payload = {
      aiEnabled: aiConfig.value.enabled,
      aiIntervalHours: Math.max(1, Number(aiConfig.value.intervalHours) || 24),
      aiBatchSize: Math.max(1, Math.min(100000, Math.round(Number(aiConfig.value.batchSize) || 2000))),
      aiBaseUrl: aiConfig.value.baseUrl.trim(),
      aiModel: aiConfig.value.model.trim(),
      aiPrompt: aiConfig.value.prompt
    }
    if (aiConfig.value.clearKey) payload.aiClearApiKey = true
    else if (aiConfig.value.apiKey.trim()) payload.aiApiKey = aiConfig.value.apiKey.trim()

    const r = await authFetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    })
    if (r.success) {
      if (payload.aiClearApiKey) aiConfig.value.hasKey = false
      else if (payload.aiApiKey) aiConfig.value.hasKey = true
      aiConfig.value.apiKey = ''
      aiConfig.value.clearKey = false
      aiMessage.value = 'AI 配置已保存'
      aiMessageOk.value = true
      await loadAiStatus()
    } else {
      aiMessage.value = r.message || '保存失败'
      aiMessageOk.value = false
    }
  } catch (e) {
    aiMessage.value = '保存失败'
    aiMessageOk.value = false
  } finally {
    aiSaving.value = false
  }
}

async function testAi() {
  if (aiTesting.value) return
  aiTesting.value = true
  aiMessage.value = ''
  try {
    const payload = {
      aiBaseUrl: aiConfig.value.baseUrl.trim(),
      aiModel: aiConfig.value.model.trim(),
      aiClearApiKey: aiConfig.value.clearKey
    }
    if (aiConfig.value.apiKey.trim()) payload.aiApiKey = aiConfig.value.apiKey.trim()
    const r = await testAiConnection(payload)
    if (r.success) {
      const reply = r.data && r.data.reply ? `：${r.data.reply}` : ''
      aiMessage.value = `连接成功${reply}`
      aiMessageOk.value = true
    } else {
      aiMessage.value = r.message || '连接失败'
      aiMessageOk.value = false
    }
  } catch (e) {
    aiMessage.value = '连接失败'
    aiMessageOk.value = false
  } finally {
    aiTesting.value = false
  }
}

async function runAiNow() {
  if (aiRunning.value) return
  aiMessage.value = ''
  try {
    const r = await runAiValidation()
    if (!r.success) {
      aiMessage.value = r.message || '启动失败'
      aiMessageOk.value = false
      await loadAiStatus()
      return
    }
    aiRunning.value = true
    aiMessage.value = '已开始校验，请稍候…'
    aiMessageOk.value = true
    startAiPolling()
  } catch (e) {
    aiMessage.value = '启动失败'
    aiMessageOk.value = false
  }
}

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
      if (r.data.aiEnabled !== undefined) aiConfig.value.enabled = String(r.data.aiEnabled) === '1' ? '1' : '0'
      if (r.data.aiIntervalHours) aiConfig.value.intervalHours = Number(r.data.aiIntervalHours) || 24
      if (r.data.aiBatchSize) aiConfig.value.batchSize = Number(r.data.aiBatchSize) || 2000
      if (r.data.aiBaseUrl) aiConfig.value.baseUrl = r.data.aiBaseUrl
      if (r.data.aiModel) aiConfig.value.model = r.data.aiModel
      if (r.data.aiPrompt) aiConfig.value.prompt = r.data.aiPrompt
      aiConfig.value.hasKey = !!r.data.aiApiKey
    }
  } catch {}
  updateLocalTime()
  timer = setInterval(updateLocalTime, 1000)
  await loadAiStatus()
  if (aiStatus.value.running) startAiPolling()
})

onUnmounted(() => {
  if (timer) clearInterval(timer)
  stopAiPolling()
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
.save-btn:disabled, .tool-btn:disabled { opacity: 0.6; cursor: not-allowed; }

/* ===== AI 智能校验 ===== */
.setting-card.full-width { grid-column: 1 / -1; }
.ai-hint { font-size: 12px; color: #90a4ae; line-height: 1.6; margin-top: -6px; }
.ai-form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
.ai-prompt-field { grid-column: 1 / -1; }
.ai-key-field .key-state { font-weight: 500; color: #ef6c00; margin-left: 6px; }
.ai-key-field .key-state.ok { color: #2e7d32; }
.clear-key { display: flex; align-items: center; gap: 6px; font-size: 12px; color: #78909c; font-weight: 400; }
.inline-field { display: flex; align-items: center; gap: 8px; }
.inline-field input { flex: 1; min-width: 0; }
.inline-field span { font-size: 12px; color: #78909c; }
.field textarea {
  padding: 8px 12px; border: 1px solid #e0e0e0; border-radius: 8px;
  font-size: 13px; outline: none; resize: vertical; font-family: inherit;
}
.field textarea:focus { border-color: var(--primary, #1a237e); box-shadow: 0 0 0 3px rgba(26,35,126,0.08); }
.ai-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
.tool-btn {
  padding: 8px 16px; border: 1px solid #e0e0e0; border-radius: 8px;
  background: #fff; color: #546e7a; font-size: 13px; cursor: pointer;
}
.tool-btn:hover:not(:disabled) { border-color: var(--primary, #1a237e); color: var(--primary, #1a237e); }
.ai-message { font-size: 12px; }
.ai-message.ok { color: #2e7d32; }
.ai-message.err { color: #c62828; }
.ai-status { border-top: 1px solid #f0f0f0; padding-top: 10px; display: flex; flex-direction: column; gap: 2px; }
.ai-result { margin-top: 4px; border: 1px solid #eceff1; border-radius: 12px; padding: 14px; background: #fafbfc; }
.ai-result-head { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; margin-bottom: 10px; }
.ai-run-time { margin-left: auto; font-size: 12px; color: #90a4ae; }
.ai-badge { font-size: 11px; padding: 2px 8px; border-radius: 999px; background: #eceff1; color: #546e7a; }
.ai-badge.success { background: #e8f5e9; color: #2e7d32; }
.ai-badge.partial { background: #fff8e1; color: #ef6c00; }
.ai-badge.failed { background: #ffebee; color: #c62828; }
.ai-badge.running { background: #e3f2fd; color: #1565c0; }
.ai-stats { display: flex; flex-wrap: wrap; gap: 16px; font-size: 13px; color: #607d8b; margin-bottom: 10px; }
.ai-stats b { font-size: 15px; color: #37474f; }
.ai-stats b.ok { color: #2e7d32; }
.ai-stats b.err { color: #c62828; }
.ai-stats b.warn { color: #ef6c00; }
.ai-progress { margin-bottom: 10px; }
.ai-progress-text { font-size: 12px; color: #78909c; margin-bottom: 6px; }
.ai-progress-text strong { color: #37474f; }
.ai-progress-track { height: 8px; border-radius: 999px; background: #eceff1; overflow: hidden; }
.ai-progress-fill { height: 100%; border-radius: 999px; background: linear-gradient(90deg, #1a237e, #42a5f5); transition: width 0.3s ease; }
.ai-summary {
  font-size: 13px; line-height: 1.7; color: #455a64; white-space: pre-wrap;
  background: #fff; border: 1px solid #eceff1; border-radius: 10px; padding: 12px;
}
.ai-error { font-size: 12px; color: #c62828; margin-top: 8px; }
.ai-history { margin-top: 12px; border-top: 1px dashed #e0e0e0; padding-top: 10px; }
.ai-history-title { font-size: 12px; color: #78909c; font-weight: 600; margin-bottom: 6px; }
.ai-history-row { display: flex; flex-wrap: wrap; gap: 6px 14px; font-size: 12px; color: #78909c; padding: 4px 0; }
</style>
