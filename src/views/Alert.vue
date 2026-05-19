<template>
  <div class="layout">
    <Sidebar />
    <div class="main-content">
      <TopBar breadcrumbHtml='首页 / 质量控制 / <span>预警与异常管理</span>' />
      <div class="content">
        <div class="page-header">
          <button class="back-btn" @click="goBack"><i class="fas fa-arrow-left"></i> 返回</button>
          <div>
            <h2 class="page-title">预警与异常管理</h2>
            <p class="page-subtitle">实时监控检验数据异常，自动触发预警规则，支持偏差调查与OOS/OOT管理</p>
          </div>
        </div>

        <div class="alert-stats">
          <div
            class="alert-stat-card"
            v-for="s in alertStats"
            :key="s.label"
            :class="s.type"
          >
            <div class="alert-stat-icon"><i :class="s.icon"></i></div>
            <div class="alert-stat-info">
              <h4>{{ s.value }}</h4>
              <p>{{ s.label }}</p>
            </div>
          </div>
        </div>

        <div class="rules-section">
          <div class="rules-header">
            <h3><i class="fas fa-sliders-h"></i> 智能预警规则配置</h3>
            <button class="add-rule-btn" @click="addRule"><i class="fas fa-plus"></i> 新增规则</button>
          </div>
          <div class="rule-item" v-for="(rule, idx) in rules" :key="idx">
            <div class="rule-info">
              <h4>{{ rule.name }}</h4>
              <p>{{ rule.desc }}</p>
            </div>
            <div class="rule-meta">
              <span class="rule-status" :class="rule.statusClass" @click="toggleRule(idx)">
                {{ rule.statusText }}
              </span>
              <div class="rule-actions">
                <i class="fas fa-edit edit" @click="editRule(idx)" title="编辑"></i>
                <i class="fas fa-trash delete" @click="deleteRule(idx)" title="删除"></i>
              </div>
            </div>
          </div>
        </div>

        <div class="control-chart-card">
          <h3><i class="fas fa-chart-line"></i> 控制图实时监控 - 阿莫西林胶囊含量测定</h3>
          <svg viewBox="0 0 900 240" style="width:100%">
            <rect x="0" y="0" width="900" height="240" fill="#fafafa" rx="8"/>
            <line x1="60" y1="20" x2="60" y2="200" stroke="#e0e0e0" stroke-width="1"/>
            <text x="45" y="25" fill="#90a4ae" font-size="10" text-anchor="end">UCL 105%</text>
            <text x="45" y="75" fill="#90a4ae" font-size="10" text-anchor="end">+2σ 103%</text>
            <text x="45" y="110" fill="#90a4ae" font-size="10" text-anchor="end">CL 100%</text>
            <text x="45" y="145" fill="#90a4ae" font-size="10" text-anchor="end">-2σ 97%</text>
            <text x="45" y="195" fill="#90a4ae" font-size="10" text-anchor="end">LCL 95%</text>
            <line x1="60" y1="30" x2="880" y2="30" stroke="#c62828" stroke-width="1.5" stroke-dasharray="6,3"/>
            <text x="865" y="28" fill="#c62828" font-size="9" font-weight="600">UCL</text>
            <line x1="60" y1="80" x2="880" y2="80" stroke="#ff9800" stroke-width="1" stroke-dasharray="4,2" opacity="0.6"/>
            <line x1="60" y1="110" x2="880" y2="110" stroke="#1a237e" stroke-width="1.5"/>
            <text x="865" y="108" fill="#1a237e" font-size="9" font-weight="600">CL</text>
            <line x1="60" y1="140" x2="880" y2="140" stroke="#ff9800" stroke-width="1" stroke-dasharray="4,2" opacity="0.6"/>
            <line x1="60" y1="190" x2="880" y2="190" stroke="#c62828" stroke-width="1.5" stroke-dasharray="6,3"/>
            <text x="865" y="205" fill="#c62828" font-size="9" font-weight="600">LCL</text>
            <polyline points="90,115 140,112 190,108 240,105 290,100 340,95 390,92 440,88 490,85 540,82 590,78 640,75 690,72 740,68 790,65 840,62"
              fill="none" stroke="#1a237e" stroke-width="2"/>
            <circle cx="90" cy="115" r="4" fill="#1a237e"/>
            <circle cx="140" cy="112" r="4" fill="#1a237e"/>
            <circle cx="190" cy="108" r="4" fill="#1a237e"/>
            <circle cx="240" cy="105" r="4" fill="#1a237e"/>
            <circle cx="290" cy="100" r="4" fill="#1a237e"/>
            <circle cx="340" cy="95" r="4" fill="#1a237e"/>
            <circle cx="390" cy="92" r="4" fill="#1a237e"/>
            <circle cx="440" cy="88" r="4" fill="#1a237e"/>
            <circle cx="490" cy="85" r="4" fill="#1a237e"/>
            <circle cx="540" cy="82" r="4" fill="#1a237e"/>
            <circle cx="590" cy="78" r="4" fill="#1a237e"/>
            <circle cx="640" cy="75" r="4" fill="#1a237e"/>
            <circle cx="690" cy="72" r="4" fill="#1a237e"/>
            <circle cx="740" cy="68" r="4" fill="#ff9800"/>
            <circle cx="790" cy="65" r="4" fill="#ff9800"/>
            <circle cx="840" cy="62" r="6" fill="#c62828" stroke="white" stroke-width="2"/>
            <text x="840" y="52" fill="#c62828" font-size="10" text-anchor="middle" font-weight="700">OOT!</text>
            <text x="90" y="220" fill="#90a4ae" font-size="9" text-anchor="middle">1</text>
            <text x="240" y="220" fill="#90a4ae" font-size="9" text-anchor="middle">5</text>
            <text x="390" y="220" fill="#90a4ae" font-size="9" text-anchor="middle">10</text>
            <text x="540" y="220" fill="#90a4ae" font-size="9" text-anchor="middle">15</text>
            <text x="690" y="220" fill="#90a4ae" font-size="9" text-anchor="middle">20</text>
            <text x="840" y="220" fill="#c62828" font-size="9" text-anchor="middle" font-weight="600">25</text>
            <text x="465" y="235" fill="#78909c" font-size="11" text-anchor="middle">批次序号</text>
            <rect x="680" y="5" width="10" height="10" fill="#1a237e" rx="2"/>
            <text x="695" y="14" fill="#78909c" font-size="10">正常</text>
            <rect x="740" y="5" width="10" height="10" fill="#ff9800" rx="2"/>
            <text x="755" y="14" fill="#78909c" font-size="10">警告</text>
            <rect x="800" y="5" width="10" height="10" fill="#c62828" rx="2"/>
            <text x="815" y="14" fill="#78909c" font-size="10">异常</text>
          </svg>
        </div>

        <div class="alert-list-card">
          <div class="alert-list-header">
            <h3><i class="fas fa-list"></i> 预警事件列表</h3>
            <div class="alert-tabs">
              <button
                v-for="tab in alertTabs"
                :key="tab.label"
                class="alert-tab"
                :class="{ active: activeAlertTab === tab.label }"
                @click="switchTab(tab.label)"
              >{{ tab.label }} ({{ getTabCount(tab.label) }})</button>
            </div>
          </div>

          <div class="alert-item" v-for="(evt, idx) in filteredEvents" :key="idx">
            <div class="alert-icon" :class="evt.type"><i :class="evt.icon"></i></div>
            <div class="alert-content">
              <h4>{{ evt.title }}</h4>
              <p>{{ evt.desc }}</p>
              <div class="alert-detail">
                <span v-for="d in evt.details" :key="d.text" :style="d.style || {}">
                  <i :class="d.icon"></i> {{ d.text }}
                </span>
              </div>
            </div>
            <div class="alert-time">{{ evt.time }}</div>
            <div class="alert-actions-right">
              <template v-if="evt.status === 'pending'">
                <button class="btn-handle" @click="handleAlert(idx)">处理</button>
                <button class="btn-ignore" @click="ignoreAlert(idx)">忽略</button>
              </template>
              <template v-else-if="evt.status === 'processing'">
                <button class="btn-handle" @click="handleAlert(idx)">处理中</button>
              </template>
              <template v-else>
                <span style="font-size:12px;color:#2e7d32;font-weight:600"><i class="fas fa-check"></i> 已处理</span>
              </template>
            </div>
          </div>

          <div class="no-alert" v-if="filteredEvents.length === 0">
            <i class="fas fa-check-circle" style="font-size:36px;color:#4caf50;margin-bottom:12px;display:block"></i>
            <p>暂无{{ activeAlertTab }}预警事件</p>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import Sidebar from '../components/Sidebar.vue'
import TopBar from '../components/TopBar.vue'
import { fetchAlertStats, fetchAlertRules, fetchAlertEvents, updateAlertRule, updateAlertEvent } from '../utils/api.js'

const router = useRouter()

const alertStats = ref([
  { value: '0', label: '严重异常 (OOS)', icon: 'fas fa-exclamation-circle', type: 'critical' },
  { value: '0', label: '趋势预警 (OOT)', icon: 'fas fa-exclamation-triangle', type: 'warning' },
  { value: '0', label: '待处理预警', icon: 'fas fa-bell', type: 'info' },
  { value: '0', label: '本月已处理', icon: 'fas fa-check-circle', type: 'success' },
])

const rules = ref([])

const allAlertEvents = ref([])

onMounted(async () => {
  await loadAlertStats()
  await loadRules()
  await loadEvents()
})

async function loadAlertStats() {
  try {
    const res = await fetchAlertStats()
    if (res.success) {
      alertStats.value = [
        { value: String(res.data.critical), label: '严重异常 (OOS)', icon: 'fas fa-exclamation-circle', type: 'critical' },
        { value: String(res.data.warning), label: '趋势预警 (OOT)', icon: 'fas fa-exclamation-triangle', type: 'warning' },
        { value: String(res.data.pending), label: '待处理预警', icon: 'fas fa-bell', type: 'info' },
        { value: String(res.data.processed), label: '本月已处理', icon: 'fas fa-check-circle', type: 'success' },
      ]
    }
  } catch {}
}

async function loadRules() {
  try {
    const res = await fetchAlertRules()
    if (res.success) rules.value = res.data
  } catch {}
}

async function loadEvents() {
  try {
    const res = await fetchAlertEvents()
    if (res.success) allAlertEvents.value = res.data
  } catch {}
}

const ruleStatuses = ref({})

const alertTabs = [
  { label: '全部' },
  { label: '未处理' },
  { label: '处理中' },
  { label: '已关闭' },
]

const activeAlertTab = ref('全部')

const filteredEvents = computed(() => {
  if (activeAlertTab.value === '全部') return allAlertEvents.value
  if (activeAlertTab.value === '未处理') return allAlertEvents.value.filter(e => e.status === 'pending')
  if (activeAlertTab.value === '处理中') return allAlertEvents.value.filter(e => e.status === 'processing')
  if (activeAlertTab.value === '已关闭') return allAlertEvents.value.filter(e => e.status === 'closed')
  return allAlertEvents.value
})

function getTabCount(tab) {
  if (tab === '全部') return allAlertEvents.value.length
  if (tab === '未处理') return allAlertEvents.value.filter(e => e.status === 'pending').length
  if (tab === '处理中') return allAlertEvents.value.filter(e => e.status === 'processing').length
  if (tab === '已关闭') return allAlertEvents.value.filter(e => e.status === 'closed').length
  return 0
}

function switchTab(tab) {
  activeAlertTab.value = tab
}

function toggleRule(idx) {
  const rule = rules.value[idx]
  const old = rule.statusClass
  rule.statusClass = rule.statusClass === 'on' ? 'off' : 'on'
  rule.statusText = rule.statusClass === 'on' ? '已启用' : '已停用'
}

function addRule() {
  const name = prompt('请输入预警规则名称：')
  if (!name) return
  const desc = prompt('请输入预警规则描述：')
  if (!desc) return
  rules.value.push({ name, desc, statusClass: 'on', statusText: '已启用' })
}

function editRule(idx) {
  const rule = rules.value[idx]
  const newName = prompt('请输入新的规则名称：', rule.name)
  if (!newName) return
  const newDesc = prompt('请输入新的规则描述：', rule.desc)
  if (!newDesc) return
  rule.name = newName
  rule.desc = newDesc
}

function deleteRule(idx) {
  if (confirm('确定要删除这条预警规则吗？')) {
    rules.value.splice(idx, 1)
  }
}

function handleAlert(idx) {
  const evt = filteredEvents.value[idx]
  if (evt.status === 'pending') {
    if (confirm('确认开始处理该预警事件？')) {
      evt.status = 'processing'
      alert('已将预警状态变更为"处理中"，请尽快完成调查处理')
    }
  } else if (evt.status === 'processing') {
    if (confirm('确认完成处理并关闭该预警事件？')) {
      evt.status = 'closed'
      alert('预警事件已关闭')
    }
  }
}

function ignoreAlert(idx) {
  if (confirm('确定要忽略该预警事件吗？')) {
    allAlertEvents.value.splice(allAlertEvents.value.indexOf(filteredEvents.value[idx]), 1)
    alert('预警事件已忽略')
  }
}

function goBack() {
  router.push('/dashboard')
}
</script>

<style scoped>
.layout { display: flex; }
* { margin: 0; padding: 0; box-sizing: border-box; }
.main-content { margin-left: 240px; flex: 1; min-height: 100vh; background: #f5f7fa; color: #37474f; }
.content { padding: 25px 30px; }
.page-header {
  display: flex; align-items: flex-start; gap: 16px; margin-bottom: 20px;
}
.back-btn {
  padding: 8px 16px; border: 1px solid #e0e0e0; border-radius: 8px;
  background: white; color: #546e7a; font-size: 13px; cursor: pointer;
  display: flex; align-items: center; gap: 6px;
}
.back-btn:hover { background: #f5f5f5; color: #1a237e; }
.page-title { font-size: 20px; font-weight: 700; color: #1a237e; margin-bottom: 5px; }
.page-subtitle { color: #90a4ae; font-size: 13px; margin-bottom: 0; }

.alert-stats {
  display: grid; grid-template-columns: repeat(4, 1fr); gap: 20px; margin-bottom: 25px;
}
.alert-stat-card {
  background: white; border-radius: 16px; padding: 22px;
  box-shadow: 0 4px 15px rgba(0,0,0,0.05);
  display: flex; align-items: center; gap: 16px;
  border-left: 4px solid;
  transition: transform 0.3s;
}
.alert-stat-card:hover { transform: translateY(-3px); }
.alert-stat-card.critical { border-left-color: #c62828; }
.alert-stat-card.warning { border-left-color: #ef6c00; }
.alert-stat-card.info { border-left-color: #1565c0; }
.alert-stat-card.success { border-left-color: #2e7d32; }
.alert-stat-icon {
  width: 50px; height: 50px; border-radius: 12px;
  display: flex; align-items: center; justify-content: center; font-size: 22px;
}
.alert-stat-card.critical .alert-stat-icon { background: #ffebee; color: #c62828; }
.alert-stat-card.warning .alert-stat-icon { background: #fff3e0; color: #ef6c00; }
.alert-stat-card.info .alert-stat-icon { background: #e3f2fd; color: #1565c0; }
.alert-stat-card.success .alert-stat-icon { background: #e8f5e9; color: #2e7d32; }
.alert-stat-info h4 { font-size: 28px; font-weight: 700; }
.alert-stat-card.critical h4 { color: #c62828; }
.alert-stat-card.warning h4 { color: #ef6c00; }
.alert-stat-card.info h4 { color: #1565c0; }
.alert-stat-card.success h4 { color: #2e7d32; }
.alert-stat-info p { font-size: 13px; color: #90a4ae; margin-top: 3px; }

.rules-section {
  background: white; border-radius: 16px;
  box-shadow: 0 4px 15px rgba(0,0,0,0.05); padding: 24px; margin-bottom: 25px;
}
.rules-header {
  display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px;
}
.rules-header h3 { font-size: 16px; color: #1a237e; }
.add-rule-btn {
  background: linear-gradient(135deg, #1a237e, #3949ab);
  color: white; border: none; padding: 8px 18px;
  border-radius: 8px; font-size: 13px; cursor: pointer;
  display: flex; align-items: center; gap: 6px;
}
.rule-item {
  border: 1px solid #f0f0f0; border-radius: 12px; padding: 18px 20px;
  margin-bottom: 12px; display: flex; justify-content: space-between; align-items: center;
  transition: all 0.3s;
}
.rule-item:hover { border-color: #1a237e; box-shadow: 0 4px 12px rgba(26,35,126,0.08); }
.rule-info h4 { font-size: 14px; color: #37474f; margin-bottom: 6px; }
.rule-info p { font-size: 12px; color: #90a4ae; }
.rule-meta { display: flex; gap: 15px; align-items: center; }
.rule-status {
  padding: 4px 12px; border-radius: 20px; font-size: 11px; font-weight: 600;
  cursor: pointer;
}
.rule-status.on { background: #e8f5e9; color: #2e7d32; }
.rule-status.off { background: #ffebee; color: #c62828; }
.rule-actions { display: flex; gap: 8px; }
.rule-actions i {
  width: 32px; height: 32px; border-radius: 8px;
  display: flex; align-items: center; justify-content: center;
  cursor: pointer; font-size: 13px; transition: all 0.3s;
}
.rule-actions i.edit { background: #e3f2fd; color: #1565c0; }
.rule-actions i.delete { background: #ffebee; color: #c62828; }

.control-chart-card {
  background: white; border-radius: 16px;
  box-shadow: 0 4px 15px rgba(0,0,0,0.05); padding: 24px; margin-bottom: 25px;
}
.control-chart-card h3 { font-size: 16px; color: #1a237e; margin-bottom: 18px; }

.alert-list-card {
  background: white; border-radius: 16px;
  box-shadow: 0 4px 15px rgba(0,0,0,0.05); overflow: hidden;
}
.alert-list-header {
  padding: 18px 24px; border-bottom: 1px solid #f0f0f0;
  display: flex; justify-content: space-between; align-items: center;
}
.alert-list-header h3 { font-size: 16px; color: #1a237e; }
.alert-tabs { display: flex; gap: 4px; }
.alert-tab {
  padding: 6px 14px; border-radius: 8px; font-size: 12px;
  cursor: pointer; border: none; background: transparent; color: #78909c; font-weight: 600;
}
.alert-tab.active { background: #1a237e; color: white; }

.alert-item {
  padding: 18px 24px; border-bottom: 1px solid #f5f5f5;
  display: flex; gap: 16px; align-items: flex-start;
  transition: background 0.3s;
}
.alert-item:hover { background: #fafafa; }
.alert-icon {
  width: 44px; height: 44px; border-radius: 12px;
  display: flex; align-items: center; justify-content: center;
  font-size: 18px; flex-shrink: 0;
}
.alert-icon.critical { background: #ffebee; color: #c62828; }
.alert-icon.warning { background: #fff3e0; color: #ef6c00; }
.alert-icon.info { background: #e3f2fd; color: #1565c0; }
.alert-content { flex: 1; }
.alert-content h4 { font-size: 14px; color: #37474f; margin-bottom: 5px; }
.alert-content p { font-size: 12px; color: #90a4ae; line-height: 1.6; }
.alert-content .alert-detail {
  display: flex; gap: 15px; margin-top: 8px; flex-wrap: wrap;
}
.alert-detail span {
  font-size: 11px; padding: 3px 10px; border-radius: 6px; background: #f5f5f5; color: #78909c;
}
.alert-time { font-size: 12px; color: #90a4ae; white-space: nowrap; }
.alert-actions-right { display: flex; gap: 8px; align-items: center; }
.alert-actions-right button {
  padding: 6px 14px; border-radius: 6px; font-size: 12px;
  cursor: pointer; border: none; font-weight: 600;
}
.btn-handle { background: #e3f2fd; color: #1565c0; }
.btn-ignore { background: #f5f5f5; color: #78909c; }

.no-alert {
  text-align: center; padding: 40px; color: #90a4ae;
}
</style>