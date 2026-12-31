<template>
  <div class="layout">
    <Sidebar />
    <div class="main-content">
      <TopBar :breadcrumbHtml="breadcrumbHtml" />
      <div class="content">
        <div class="drug-header">
          <div class="drug-info">
            <h2><i class="fas fa-capsules" style="color:#1a237e;margin-right:10px"></i>{{ currentDrug.name }}</h2>
            <div class="drug-tags">
              <span class="tag blue">{{ currentDrug.category }}</span>
              <span class="tag green">{{ currentDrug.type }}</span>
              <span class="tag orange">{{ currentDrug.approval }}</span>
              <span class="tag blue">规格: {{ currentDrug.spec }}</span>
            </div>
            <div class="drug-meta">
              <span>上市许可持有人: <strong>{{ currentDrug.manufacturer }}</strong></span>
              <span>数据条数: <strong>{{ stats.count }}条</strong></span>
            </div>
          </div>
          <div class="drug-actions">
            <button class="btn btn-outline" @click="goBack"><i class="fas fa-arrow-left"></i> 返回</button>
            <button class="btn btn-outline" @click="exportReport" :disabled="exporting" title="导出该品种所有数值项目的 Excel 分析报告（定性项目不参与分析）"><i class="fas fa-file-export"></i> {{ exporting ? '生成中…' : '导出' }}</button>
          </div>
        </div>

        <div class="project-tabs">
          <button v-for="tab in projectTabs" :key="tab" class="project-tab" :class="{ active: activeTab === tab }" @click="switchTab(tab)">{{ tab }}</button>
        </div>

        <div class="date-filter" v-if="hasLimits">
          <div class="filter-group"><label>起始日期</label><input type="date" v-model="dateFrom"></div>
          <div class="filter-group"><label>结束日期</label><input type="date" v-model="dateTo"></div>
          <button class="btn btn-outline" style="padding:7px 16px" @click="applyDateFilter">查询</button>
        </div>

        <div class="chart-section" v-if="hasLimits && chartData.length > 1">
          <h3><i class="fas fa-chart-line"></i> {{ activeTab }}趋势图</h3>
          <svg :viewBox="'0 0 ' + chartW + ' ' + chartH" style="width:100%;height:300px">
            <!-- 合格范围区域 -->
            <rect v-if="upperLimit !== null && lowerLimit !== null" :x="margin" :y="yPos(upperLimit)" :width="chartW - margin * 2" :height="yPos(lowerLimit) - yPos(upperLimit)" fill="#e8f5e9" opacity="0.3" rx="4"/>
            <rect v-else-if="upperLimit !== null" :x="margin" :y="margin" :width="chartW - margin * 2" :height="yPos(upperLimit) - margin" fill="#e8f5e9" opacity="0.3" rx="4"/>
            <rect v-else-if="lowerLimit !== null" :x="margin" :y="yPos(lowerLimit)" :width="chartW - margin * 2" :height="chartH - margin - yPos(lowerLimit)" fill="#e8f5e9" opacity="0.3" rx="4"/>
            <!-- 上下限线 -->
            <line v-if="upperLimit !== null" :x1="margin" :y1="yPos(upperLimit)" :x2="chartW - margin" :y2="yPos(upperLimit)" stroke="#e53935" stroke-width="1.5" stroke-dasharray="5,3"/>
            <text v-if="upperLimit !== null" :x="chartW - margin" :y="yPos(upperLimit) - 4" fill="#e53935" font-size="10" text-anchor="end">上限 {{ upperLimit }}</text>
            <line v-if="lowerLimit !== null" :x1="margin" :y1="yPos(lowerLimit)" :x2="chartW - margin" :y2="yPos(lowerLimit)" stroke="#e53935" stroke-width="1.5" stroke-dasharray="5,3"/>
            <text v-if="lowerLimit !== null" :x="chartW - margin" :y="yPos(lowerLimit) + 14" fill="#e53935" font-size="10" text-anchor="end">下限 {{ lowerLimit }}</text>
            <!-- 中限线 -->
            <line v-if="midLimit !== null" :x1="margin" :y1="yPos(midLimit)" :x2="chartW - margin" :y2="yPos(midLimit)" stroke="#9c27b0" stroke-width="1.5" stroke-dasharray="5,3"/>
            <text v-if="midLimit !== null" :x="chartW - margin" :y="yPos(midLimit) + 14" fill="#9c27b0" font-size="10" text-anchor="end">中限 {{ midLimit }}</text>
            <!-- 控制限线（OOT） -->
            <line v-if="controlLimits?.ucl3 !== null" :x1="margin" :y1="yPos(controlLimits.ucl3)" :x2="chartW - margin" :y2="yPos(controlLimits.ucl3)" stroke="#ff9800" stroke-width="1.5" stroke-dasharray="8,4"/>
            <text v-if="controlLimits?.ucl3 !== null" :x="chartW - margin" :y="yPos(controlLimits.ucl3) - 4" fill="#ff9800" font-size="10" text-anchor="end">UCL {{ controlLimits.ucl3 }}</text>
            <line v-if="controlLimits?.lcl3 !== null" :x1="margin" :y1="yPos(controlLimits.lcl3)" :x2="chartW - margin" :y2="yPos(controlLimits.lcl3)" stroke="#ff9800" stroke-width="1.5" stroke-dasharray="8,4"/>
            <text v-if="controlLimits?.lcl3 !== null" :x="chartW - margin" :y="yPos(controlLimits.lcl3) + 14" fill="#ff9800" font-size="10" text-anchor="end">LCL {{ controlLimits.lcl3 }}</text>
            <line v-if="controlLimits?.ucl2 !== null" :x1="margin" :y1="yPos(controlLimits.ucl2)" :x2="chartW - margin" :y2="yPos(controlLimits.ucl2)" stroke="#ffb74d" stroke-width="1" stroke-dasharray="5,3"/>
            <text v-if="controlLimits?.ucl2 !== null" :x="chartW - margin" :y="yPos(controlLimits.ucl2) - 4" fill="#ffb74d" font-size="10" text-anchor="end">+2σ {{ controlLimits.ucl2 }}</text>
            <line v-if="controlLimits?.lcl2 !== null" :x1="margin" :y1="yPos(controlLimits.lcl2)" :x2="chartW - margin" :y2="yPos(controlLimits.lcl2)" stroke="#ffb74d" stroke-width="1" stroke-dasharray="5,3"/>
            <text v-if="controlLimits?.lcl2 !== null" :x="chartW - margin" :y="yPos(controlLimits.lcl2) + 14" fill="#ffb74d" font-size="10" text-anchor="end">-2σ {{ controlLimits.lcl2 }}</text>
            <line v-if="controlLimits?.mean !== null" :x1="margin" :y1="yPos(controlLimits.mean)" :x2="chartW - margin" :y2="yPos(controlLimits.mean)" stroke="#4caf50" stroke-width="1.5" stroke-dasharray="3,3"/>
            <text v-if="controlLimits?.mean !== null" :x="chartW - margin" :y="yPos(controlLimits.mean) - 4" fill="#4caf50" font-size="10" text-anchor="end">CL {{ controlLimits.mean }}</text>
            <!-- 数据折线 -->
            <polyline :points="chartLine" fill="none" stroke="#1a237e" stroke-width="2" stroke-linejoin="round"/>
            <!-- 数据点 -->
            <g v-for="(pt, i) in chartData" :key="i">
              <circle :cx="pt.x" :cy="pt.y" :r="i === chartData.length - 1 ? 6 : 4" :fill="i === chartData.length - 1 ? '#ff5722' : '#1a237e'" stroke="white" stroke-width="1.5"/>
              <circle v-if="pt.oot" :cx="pt.x" :cy="pt.y" r="7" fill="none" stroke="#e53935" stroke-width="2.5"/>
              <circle :cx="pt.x" :cy="pt.y" r="12" fill="transparent" stroke="none"
                @mouseenter="showTooltip($event, pt)"
                @mouseleave="hideTooltip"
                @mousemove="moveTooltip($event)" />
            </g>
            <!-- X轴标签 -->
            <text v-for="(pt, i) in chartLabelX" :key="'x'+i" :x="pt.x" y="290" fill="#90a4ae" font-size="9" text-anchor="middle">{{ pt.label }}</text>
            <!-- 图例 -->
            <rect x="60" y="5" width="10" height="10" fill="#1a237e" rx="2"/><text x="75" y="14" fill="#78909c" font-size="10">实测值</text>
            <line x1="130" y1="10" x2="150" y2="10" stroke="#e53935" stroke-width="2" stroke-dasharray="4,2"/><text x="155" y="14" fill="#78909c" font-size="10">标准限值</text>
            <line v-if="midLimit !== null" x1="225" y1="10" x2="245" y2="10" stroke="#9c27b0" stroke-width="2" stroke-dasharray="4,2"/><text v-if="midLimit !== null" x="250" y="14" fill="#78909c" font-size="10">中限</text>
            <line v-if="controlLimits" x1="310" y1="10" x2="330" y2="10" stroke="#ff9800" stroke-width="2" stroke-dasharray="8,4"/><text v-if="controlLimits" x="335" y="14" fill="#78909c" font-size="10">控制限</text>
            <circle cx="415" cy="10" r="4" fill="none" stroke="#e53935" stroke-width="2"/><text x="420" y="14" fill="#78909c" font-size="10">OOT</text>
          </svg>
          <div v-if="tooltip.show" class="chart-tooltip" :style="{ left: tooltip.x + 'px', top: tooltip.y + 'px' }">
            <div class="tooltip-row"><span class="tooltip-label">批号：</span>{{ tooltip.data.batch }}</div>
            <div class="tooltip-row"><span class="tooltip-label">结果：</span>{{ tooltip.data.result }}</div>
            <div class="tooltip-row"><span class="tooltip-label">报告日期：</span>{{ tooltip.data.testDate }}</div>
          </div>
        </div>
        <div class="no-chart" v-else-if="hasLimits && chartData.length <= 1">
          <p style="text-align:center;padding:30px;color:#90a4ae">数据点不足，无法绘制趋势图</p>
        </div>

        <div class="stats-panel">
          <div class="stat-box" v-for="s in statBoxes" :key="s.label">
            <div class="stat-box-header"><h4>{{ s.label }}</h4><i :class="s.icon"></i></div>
            <div class="stat-value" :style="{ color: s.color }">{{ s.value }}</div>
            <div class="stat-detail">{{ s.detail }}</div>
          </div>
        </div>

        <div class="data-table-card">
          <div class="data-table-header">
            <h3><i class="fas fa-table"></i> {{ activeTab }}历史数据明细</h3>
            <button class="btn btn-outline" style="padding:7px 14px;font-size:12px" @click="exportData" :disabled="exporting" title="导出该品种所有数值项目的 Excel 分析报告（定性项目不参与分析）"><i class="fas fa-download"></i> {{ exporting ? '生成中…' : '导出' }}</button>
          </div>
          <div class="table-responsive">
          <table>
            <thead><tr><th>序号</th><th>批号</th><th>报告日期</th><th>检验结果</th><th>标准范围</th><th>偏差</th><th>数据上传者</th><th>状态</th><th>OOT</th></tr></thead>
            <tbody>
              <tr v-for="(row, idx) in historyData" :key="row.id">
                <td>{{ idx + 1 }}</td>
                <td><button class="batch-link" :title="`查看批号 ${row.batch} 的全部数据`" @click="openBatch(row.batch)">{{ row.batch }}</button></td>
                <td>{{ row.testDate }}</td>
                <td><strong :style="row.statusClass === 'red' ? 'color:#c62828' : row.statusClass === 'orange' ? 'color:#ef6c00' : ''">{{ row.result }}<span v-if="row.unit" style="font-weight:400;color:#90a4ae;margin-left:2px">{{ row.unit }}</span></strong></td>
                <td>{{ row.range }}</td><td>{{ row.deviation || '-' }}</td><td>{{ row.tester }}</td>
                <td><span class="status-dot" :class="row.statusClass"></span>{{ row.statusText }}</td>
                <td><span v-if="row.oot" class="oot-badge">OOT</span><span v-else class="oot-none">-</span></td>
              </tr>
              <tr v-if="historyData.length === 0"><td colspan="9" style="text-align:center;padding:40px;color:#90a4ae">暂无数据</td></tr>
            </tbody>
          </table>
          </div>
        </div>
      </div>
    </div>
  </div>

  <BatchDataModal
    v-model="batchModal.show"
    :drug-id="route.query.drugId"
    :drug-name="route.query.drug"
    :drug-spec="currentDrug.spec"
    :batch="batchModal.batch"
  />

  <div class="trend-modal-overlay" v-if="analysisModal.show" @click.self="closeAnalysisModal">
    <div class="modal trend-export-modal">
      <div class="modal-header">
        <h3>
          <i class="fas" :class="analysisModal.mode === 'records' ? 'fa-file-excel' : 'fa-paper-plane'"></i>
          {{ analysisModal.mode === 'records' ? '已分析文件下载' : '申请趋势分析' }}
        </h3>
        <i class="fas fa-times" @click="closeAnalysisModal"></i>
      </div>
      <div class="modal-body">
        <template v-if="analysisModal.mode === 'records'">
          <p class="modal-tip">所选日期范围内没有直接匹配的分析结果，以下为该品种已分析过的文件，请选择下载：</p>
          <div class="record-list">
            <div v-for="r in analysisModal.records" :key="r.id" class="record-item">
              <div class="record-main">
                <div class="record-name"><i class="fas fa-file-excel"></i> {{ r.file_name }}</div>
                <div class="record-meta">
                  <span v-if="r.drug_spec">规格：{{ r.drug_spec }} · </span>
                  覆盖日期：{{ r.date_from || '不限' }} ~ {{ r.date_to || '不限' }}
                  <span v-if="r.created_at"> · 分析时间：{{ formatRecordTime(r.created_at) }}</span>
                </div>
              </div>
              <button class="btn btn-primary" :disabled="analysisModal.downloadingId === r.id" @click="downloadRecord(r)">
                <i class="fas" :class="analysisModal.downloadingId === r.id ? 'fa-spinner fa-spin' : 'fa-download'"></i>
                {{ analysisModal.downloadingId === r.id ? '下载中…' : '下载' }}
              </button>
            </div>
          </div>
          <p class="modal-tip modal-tip-extra">如欲分析批次未在以上覆盖范围内，可点击下方「申请分析」向管理员或数据管理员提交申请。</p>
        </template>
        <template v-else>
          <p class="modal-tip">{{ analysisModal.records.length ? '请确认申请日期范围，填写说明后提交申请；管理员或数据管理员处理后可下载分析文件。' : '该品种暂无已分析文件。普通用户不能使用 AI 分析，可向管理员或数据管理员提交分析申请。' }}</p>
          <div class="request-info">
            <div><span>品种：</span><strong>{{ currentDrug.name || route.query.drug || '-' }}</strong></div>
            <div v-if="currentDrug.spec || route.query.spec"><span>规格：</span><strong>{{ currentDrug.spec || route.query.spec }}</strong></div>
            <div><span>申请日期范围：</span><strong>{{ requestRangeText }}</strong></div>
          </div>
          <div v-if="analysisModal.pendingRequest" class="request-pending">
            <i class="fas fa-clock"></i>
            已提交申请，等待管理员或数据管理员处理<span v-if="analysisModal.pendingRequest.created_at">（提交时间：{{ formatRecordTime(analysisModal.pendingRequest.created_at) }}）</span>
          </div>
          <div v-else class="form-group request-remark">
            <label>申请说明（选填）</label>
            <textarea v-model="analysisModal.remark" rows="3" maxlength="500" placeholder="可填写需要分析的原因或补充说明"></textarea>
          </div>
        </template>
      </div>
      <div class="modal-footer">
        <button v-if="analysisModal.mode === 'records'" class="btn btn-outline btn-apply-request" @click="switchToRequest">
          <i class="fas fa-paper-plane"></i> 申请分析
        </button>
        <button class="btn btn-outline" @click="closeAnalysisModal">关闭</button>
        <button v-if="analysisModal.mode === 'request' && !analysisModal.pendingRequest" class="btn btn-primary" :disabled="analysisModal.submitting" @click="submitAnalysisRequest">
          <i class="fas" :class="analysisModal.submitting ? 'fa-spinner fa-spin' : 'fa-paper-plane'"></i>
          {{ analysisModal.submitting ? '提交中…' : '提交申请' }}
        </button>
      </div>
    </div>
  </div>

  <LoadingOverlay
    :show="overlayVisible"
    :title="overlayTitle"
    :subtitle="overlaySubtitle"
    :progress="loadingProgress"
    :offset-left="240"
  />
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import Sidebar from '../components/Sidebar.vue'
import TopBar from '../components/TopBar.vue'
import BatchDataModal from '../components/BatchDataModal.vue'
import LoadingOverlay from '../components/LoadingOverlay.vue'
import { fetchAnalysis, authFetch, exportTrendReport, checkTrendExportCache, downloadTrendExportRecord, createTrendAnalysisRequest } from '../utils/api.js'
import { buildTrendChartImage } from '../utils/trendChart.js'
import { canManage } from '../role.js'
import { formatUTCDateTime } from '../utils/useTimezone.js'

const router = useRouter()
const route = useRoute()

const currentDrug = ref({ name: '', category: '', type: '', approval: '', spec: '', manufacturer: '' })
const projectTabs = ref([])
const activeTab = ref('')
const stats = ref({ mean: '-', sd: '-', cv: '-', min: '-', max: '-', count: 0 })
const historyData = ref([])
const lowerLimit = ref(null)
const upperLimit = ref(null)
const chartUnit = ref('')
const controlLimits = ref(null)
const dateFrom = ref('')
const dateTo = ref('')
const batchModal = ref({ show: false, batch: '' })
const exporting = ref(false)
const userCanManage = computed(() => {
  try {
    const user = JSON.parse(localStorage.getItem('current_user') || '{}')
    return canManage(user?.role)
  } catch { return false }
})
const analysisModal = ref({
  show: false,
  mode: 'request',
  records: [],
  pendingRequest: null,
  remark: '',
  submitting: false,
  downloadingId: null
})
const requestRangeText = computed(() => {
  const from = dateFrom.value || ''
  const to = dateTo.value || ''
  if (from && to) return `${from} 至 ${to}`
  if (from) return `${from} 起`
  if (to) return `截至 ${to}`
  return '全部日期'
})

// 全屏加载遮罩：用计数支持嵌套加载，避免多个请求之间闪烁
const overlayVisible = ref(true)
const overlayTitle = ref('正在加载趋势数据')
const overlaySubtitle = ref('正在读取检验数据并生成趋势图，请稍候…')
const loadingCount = ref(0)
const loadingProgress = ref(0)
let overlayHideTimer = null

function setLoadingProgress(value) {
  const next = Math.max(0, Math.min(100, Number(value) || 0))
  if (next > loadingProgress.value) loadingProgress.value = next
}

async function withPageLoading(task, options = {}) {
  const indeterminate = !!options.indeterminate
  loadingCount.value++
  if (loadingCount.value === 1) {
    clearTimeout(overlayHideTimer)
    overlayTitle.value = options.title || '正在加载趋势数据'
    overlaySubtitle.value = options.subtitle || '正在读取检验数据并生成趋势图，请稍候…'
    loadingProgress.value = indeterminate ? null : 8
    overlayVisible.value = true
  }
  try {
    return await task()
  } finally {
    loadingCount.value--
    if (loadingCount.value === 0) {
      if (!indeterminate) loadingProgress.value = 100
      clearTimeout(overlayHideTimer)
      overlayHideTimer = setTimeout(() => {
        if (loadingCount.value === 0) overlayVisible.value = false
      }, 180)
    }
  }
}

function defaultDateRange() {
  const now = new Date()
  dateTo.value = now.toISOString().slice(0, 10)
  const past = new Date(now)
  past.setFullYear(past.getFullYear() - 1)
  dateFrom.value = past.toISOString().slice(0, 10)
}

const margin = 60
const chartW = 900
const chartH = 300

const hasLimits = computed(() => lowerLimit.value !== null || upperLimit.value !== null)

const midLimit = computed(() => {
  if (upperLimit.value !== null && lowerLimit.value !== null) {
    const u = parseFloat(upperLimit.value)
    const l = parseFloat(lowerLimit.value)
    return parseFloat(((u + l) / 2).toFixed(4))
  }
  return null
})

const chartData = computed(() => {
  const pts = []
  for (let i = 0; i < historyData.value.length; i++) {
    const h = historyData.value[i]
    if (h.rawValue === null) continue
    const x = margin + (i / Math.max(historyData.value.length - 1, 1)) * (chartW - margin * 2)
    const y = yVal(h.rawValue)
    pts.push({ x, y, rawValue: h.rawValue, batch: h.batch, result: h.result, oot: h.oot, testDate: h.testDate })
  }
  return pts
})

const chartLine = computed(() => chartData.value.map(p => `${p.x},${p.y}`).join(' '))

const chartLabelX = computed(() => {
  const data = historyData.value.filter(h => h.rawValue !== null)
  if (data.length <= 1) return []
  const step = Math.max(1, Math.floor(data.length / 8))
  const labels = []
  for (let i = 0; i < data.length; i += step) {
    const x = margin + (i / Math.max(data.length - 1, 1)) * (chartW - margin * 2)
    labels.push({ x, label: data[i].batch || '' })
  }
  return labels
})

function yVal(v) {
  const data = historyData.value.filter(h => h.rawValue !== null).map(h => h.rawValue)
  if (!data.length) return 140
  const dataMin = Math.min(...data)
  const dataMax = Math.max(...data)
  const dataRange = dataMax - dataMin || 1
  const lo = parseFloat(lowerLimit.value)
  const hi = parseFloat(upperLimit.value)
  const min = Math.min(dataMin - dataRange * 0.5, isNaN(lo) ? dataMin : lo)
  const max = Math.max(dataMax + dataRange * 0.5, isNaN(hi) ? dataMax : hi)
  const range = max - min || 1
  return 20 + (1 - (v - min) / range) * 240
}

function yPos(limit) {
  if (!limit) return 20
  return yVal(parseFloat(limit))
}

const breadcrumbHtml = computed(() => `首页 / 数据趋势分析 / <span>${currentDrug.value.name} - ${activeTab.value}</span>`)

const tooltip = ref({
  show: false,
  x: 0,
  y: 0,
  data: { batch: '', result: '', testDate: '' }
})

function showTooltip(e, pt) {
  const el = e.currentTarget.closest('.chart-section')
  if (!el) return
  const rect = el.getBoundingClientRect()
  tooltip.value = {
    show: true,
    x: e.clientX - rect.left + el.scrollLeft + 15,
    y: e.clientY - rect.top - 10,
    data: pt
  }
}

function moveTooltip(e) {
  if (!tooltip.value.show) return
  const el = e.currentTarget.closest('.chart-section')
  if (!el) return
  const rect = el.getBoundingClientRect()
  tooltip.value.x = e.clientX - rect.left + el.scrollLeft + 15
  tooltip.value.y = e.clientY - rect.top - 10
}

function hideTooltip() {
  tooltip.value.show = false
}

const statBoxes = computed(() => {
  const u = chartUnit.value ? ' ' + chartUnit.value : ''
  const fmt = (v) => v !== '-' ? parseFloat(parseFloat(v).toFixed(4)) : '-'
  const fmu = (v) => v !== '-' ? fmt(v) + u : '-'
  const boxes = [
    { label: '平均值 (Mean)', value: fmu(stats.value.mean), icon: 'fas fa-calculator', color: '#1565c0', detail: `基于${stats.value.count}条数据` },
  ]
  if (controlLimits.value) {
    if (controlLimits.value.ucl3 !== null) {
      boxes.push({ label: 'UCL (+3σ)', value: fmt(controlLimits.value.ucl3) + u, icon: 'fas fa-arrow-up', color: '#ff9800', detail: '上控制限' })
    } else if (controlLimits.value.ucl2 !== null) {
      boxes.push({ label: 'UCL (+2σ)', value: fmt(controlLimits.value.ucl2) + u, icon: 'fas fa-arrow-up', color: '#ffb74d', detail: '上控制限' })
    }
    if (controlLimits.value.lcl3 !== null) {
      boxes.push({ label: 'LCL (-3σ)', value: fmt(controlLimits.value.lcl3) + u, icon: 'fas fa-arrow-down', color: '#ff9800', detail: '下控制限' })
    } else if (controlLimits.value.lcl2 !== null) {
      boxes.push({ label: 'LCL (-2σ)', value: fmt(controlLimits.value.lcl2) + u, icon: 'fas fa-arrow-down', color: '#ffb74d', detail: '下控制限' })
    }
    const ootCount = historyData.value.filter(h => h.oot).length
    boxes.push({ label: 'OOT 数量', value: `${ootCount}点`, icon: 'fas fa-exclamation-triangle', color: ootCount > 0 ? '#e53935' : '#4caf50', detail: `共${stats.value.count}个数据点` })
  }
  boxes.push(
    { label: '标准偏差 (SD)', value: fmu(stats.value.sd), icon: 'fas fa-chart-bar', color: '#ef6c00', detail: `最小值 ${fmu(stats.value.min)} / 最大值 ${fmu(stats.value.max)}` },
    { label: '变异系数 (CV)', value: stats.value.cv !== '-' ? fmt(stats.value.cv) + ' %' : '-', icon: 'fas fa-percentage', color: '#2e7d32', detail: `${stats.value.count}个数据点` },
  )
  return boxes
})

onMounted(async () => {
  await withPageLoading(async () => {
    const drugId = route.query.drugId
    const drugName = route.query.drug
    let projectName = route.query.project
    const queryFrom = route.query.dateFrom ? String(route.query.dateFrom) : ''
    const queryTo = route.query.dateTo ? String(route.query.dateTo) : ''
    if (queryFrom || queryTo) {
      dateFrom.value = queryFrom
      dateTo.value = queryTo
    }
    if (drugId || drugName) {
      setLoadingProgress(12)
      try {
        const url = drugId ? `/api/test-items?drugId=${drugId}` : `/api/test-items?drugName=${encodeURIComponent(drugName)}`
        const itemsRes = await authFetch(url)
        if (itemsRes.success && itemsRes.data.length) {
          projectTabs.value = [...new Set(itemsRes.data.map(i => i.name))]
        }
      } catch {}
      if (!projectName) projectName = projectTabs.value[0] || ''
      if (projectName) {
        activeTab.value = projectName
        if (!queryFrom && !queryTo) defaultDateRange()
        await loadAnalysis({ drugId, drugName }, projectName, dateFrom.value || undefined, dateTo.value || undefined)
        if (!queryFrom && !queryTo && historyData.value.length < 6) {
          dateFrom.value = ''
          dateTo.value = ''
          await loadAnalysis({ drugId, drugName }, projectName)
        }
        setLoadingProgress(92)
      }
    }
  })
})

async function loadAnalysis(drug, projectName, dFrom, dTo) {
  return withPageLoading(async () => {
    setLoadingProgress(35)
    const res = await fetchAnalysis(drug, projectName, dFrom, dTo)
    setLoadingProgress(82)
    if (res.success) {
      const d = res.data
      currentDrug.value = {
        name: d.drug.name, category: d.drug.category || '', type: d.drug.type || '',
        approval: d.drug.approval_number || '', spec: d.drug.spec || '',
        manufacturer: d.drug.manufacturer || ''
      }
      stats.value = d.stats
      historyData.value = d.history
      lowerLimit.value = d.lowerLimit
      upperLimit.value = d.upperLimit
      chartUnit.value = d.unit || ''
      controlLimits.value = d.controlLimits || null
    }
  })
}

async function applyDateFilter() {
  const drugId = route.query.drugId
  const drugName = route.query.drug
  const projectName = activeTab.value
  if ((drugId || drugName) && projectName) {
    await loadAnalysis({ drugId, drugName }, projectName, dateFrom.value || undefined, dateTo.value || undefined)
  }
}

async function switchTab(tab) {
  activeTab.value = tab
  const drugId = route.query.drugId
  const drugName = route.query.drug
  if (drugId || drugName) await loadAnalysis({ drugId, drugName }, tab)
}

function openBatch(batch) {
  if (!batch) return
  batchModal.value = { show: true, batch }
}

function closeBatchModal() { batchModal.value.show = false }

function goBack() { router.push('/dashboard') }

function triggerDownload(blob, fileName) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName || '趋势分析报告.xlsx'
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// 并发生成各项目趋势图图片（限制并发数，避免瞬时请求过多）
async function mapWithLimit(items, limit, worker) {
  const results = new Array(items.length)
  let nextIndex = 0
  async function run() {
    while (true) {
      const i = nextIndex++
      if (i >= items.length) return
      results[i] = await worker(items[i], i)
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => run()))
  return results
}

function formatRecordTime(value) {
  if (!value) return '-'
  return formatUTCDateTime(value)
}

function closeAnalysisModal() {
  if (analysisModal.value.submitting || analysisModal.value.downloadingId) return
  analysisModal.value.show = false
}

function switchToRequest() {
  if (analysisModal.value.submitting || analysisModal.value.downloadingId) return
  analysisModal.value.mode = 'request'
}

async function downloadRecord(record) {
  if (!record || analysisModal.value.downloadingId) return
  analysisModal.value.downloadingId = record.id
  try {
    const { blob, fileName } = await downloadTrendExportRecord(record.id)
    triggerDownload(blob, fileName || record.file_name)
    analysisModal.value.show = false
  } catch (e) {
    alert('下载失败：' + (e && e.message ? e.message : '未知错误'))
  } finally {
    analysisModal.value.downloadingId = null
  }
}

async function submitAnalysisRequest() {
  if (analysisModal.value.submitting) return
  analysisModal.value.submitting = true
  try {
    const res = await createTrendAnalysisRequest({
      drugId: route.query.drugId,
      drugName: route.query.drug,
      dateFrom: dateFrom.value || undefined,
      dateTo: dateTo.value || undefined,
      remark: analysisModal.value.remark || undefined
    })
    if (!res || !res.success) {
      alert((res && res.message) || '提交申请失败')
      return
    }
    analysisModal.value.pendingRequest = res.data?.already
      ? (analysisModal.value.pendingRequest || { created_at: null })
      : { id: res.data?.id, created_at: new Date().toISOString() }
    analysisModal.value.remark = ''
    alert(res.message || '分析申请已提交')
  } catch (e) {
    alert('提交申请失败：' + (e && e.message ? e.message : '未知错误'))
  } finally {
    analysisModal.value.submitting = false
  }
}

async function exportReport() {
  if (exporting.value) return
  exporting.value = true
  try {
    let pendingModal = null
    await withPageLoading(async () => {
      const drugId = route.query.drugId
      const drugName = route.query.drug
      const exportParams = {
        drugId,
        drugName,
        dateFrom: dateFrom.value || undefined,
        dateTo: dateTo.value || undefined
      }

      let cacheInfo = null
      try {
        const check = await checkTrendExportCache(exportParams)
        if (check && check.success && check.data) cacheInfo = check.data
      } catch (e) {
        console.warn('检查趋势分析缓存失败:', e)
      }

      // 已有该品种+覆盖日期的分析 Excel 时，直接下载缓存文件，跳过图表生成和 AI 分析
      if (cacheInfo && cacheInfo.hit) {
        const { blob, fileName } = await exportTrendReport(exportParams)
        triggerDownload(blob, fileName)
        return
      }

      const canAnalyze = cacheInfo ? !!cacheInfo.can_analyze : userCanManage.value

      // 普通用户不能使用 AI 分析：列出该品种已分析文件供选择下载，或提交分析申请
      if (!canAnalyze) {
        const records = Array.isArray(cacheInfo?.records) ? cacheInfo.records : []
        pendingModal = {
          mode: records.length ? 'records' : 'request',
          records,
          pendingRequest: cacheInfo?.pending_request || null
        }
        return
      }

      overlayTitle.value = '正在生成趋势分析报告'
      overlaySubtitle.value = '正在生成各数值项目趋势图并调用 AI 进行分析（性状、鉴别等定性项目不参与），项目较多时可能需要数分钟，请稍候…'

      const projectNames = [...projectTabs.value]
      if (!projectNames.length) throw new Error('未找到该品种的检验项目')
      const chartImages = {}
      await mapWithLimit(projectNames, 4, async (name) => {
        try {
          const res = await fetchAnalysis(
            { drugId, drugName },
            name,
            dateFrom.value || undefined,
            dateTo.value || undefined
          )
          if (res.success && res.data) {
            const image = await buildTrendChartImage(res.data)
            if (image) chartImages[name] = image
          }
        } catch (e) {
          console.warn(`生成项目「${name}」趋势图失败:`, e)
        }
      })

      const { blob, fileName } = await exportTrendReport({ ...exportParams, chartImages })
      triggerDownload(blob, fileName)
    }, {
      title: '正在检查分析记录',
      subtitle: '正在查找该品种已分析的趋势报告，请稍候…',
      indeterminate: true
    })
    if (pendingModal) {
      analysisModal.value = {
        show: true,
        mode: pendingModal.mode,
        records: pendingModal.records || [],
        pendingRequest: pendingModal.pendingRequest || null,
        remark: '',
        submitting: false,
        downloadingId: null
      }
    }
  } catch (e) {
    alert('导出失败：' + (e && e.message ? e.message : '未知错误'))
  } finally {
    exporting.value = false
  }
}

function exportData() { exportReport() }
</script>

<style scoped>
.layout { display: flex; }
* { margin: 0; padding: 0; box-sizing: border-box; }
.main-content { margin-left: 240px; flex: 1; min-height: 100vh; background: #f5f7fa; color: #37474f; }
.content { padding: 25px 30px; }
.drug-header { background: white; border-radius: 16px; padding: 24px 28px; box-shadow: 0 4px 15px rgba(0,0,0,0.05); margin-bottom: 25px; display: flex; justify-content: space-between; align-items: flex-start; }
.drug-info h2 { font-size: 22px; color: #1a237e; margin-bottom: 8px; }
.drug-tags { display: flex; gap: 10px; margin-bottom: 12px; flex-wrap: wrap; }
.tag { padding: 4px 12px; border-radius: 20px; font-size: 12px; font-weight: 600; }
.tag.blue { background: #e3f2fd; color: #1565c0; }
.tag.green { background: #e8f5e9; color: #2e7d32; }
.tag.orange { background: #fff3e0; color: #ef6c00; }
.drug-meta { display: flex; gap: 25px; font-size: 13px; color: #78909c; }
.drug-meta span strong { color: #37474f; }
.drug-actions { display: flex; gap: 10px; }
.btn { padding: 10px 20px; border-radius: 10px; font-size: 13px; font-weight: 600; cursor: pointer; border: none; display: flex; align-items: center; gap: 8px; }
.btn-outline { background: white; border: 1px solid #e0e0e0; color: #546e7a; }
.btn:disabled { opacity: .6; cursor: not-allowed; }
.project-tabs { display: flex; gap: 8px; margin-bottom: 16px; background: white; padding: 8px; border-radius: 14px; box-shadow: 0 4px 15px rgba(0,0,0,0.05); width: fit-content; flex-wrap: wrap; }
.project-tab { padding: 10px 20px; border-radius: 10px; font-size: 13px; font-weight: 600; cursor: pointer; color: #78909c; border: none; background: transparent; }
.project-tab.active { background: linear-gradient(135deg, #1a237e, #3949ab); color: white; }
.project-tab:hover:not(.active) { background: #f5f5f5; }
.date-filter { background: white; border-radius: 14px; padding: 14px 20px; box-shadow: 0 4px 15px rgba(0,0,0,0.05); margin-bottom: 20px; display: flex; gap: 16px; align-items: flex-end; }
.filter-group { display: flex; flex-direction: column; gap: 4px; }
.filter-group label { font-size: 12px; color: #78909c; font-weight: 600; }
.filter-group input { padding: 7px 12px; border: 1px solid #e0e0e0; border-radius: 8px; font-size: 13px; outline: none; }
.chart-section { position: relative; background: white; border-radius: 16px; box-shadow: 0 4px 15px rgba(0,0,0,0.05); padding: 24px; margin-bottom: 20px; }
.chart-section h3 { font-size: 16px; color: #1a237e; margin-bottom: 16px; }
.stats-panel { display: grid; grid-template-columns: repeat(6, 1fr); gap: 20px; margin-bottom: 25px; }
.stat-box { background: white; border-radius: 16px; padding: 22px; box-shadow: 0 4px 15px rgba(0,0,0,0.05); }
.stat-box-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 15px; }
.stat-box-header h4 { font-size: 14px; color: #78909c; }
.stat-box-header i { font-size: 20px; color: #1a237e; }
.stat-value { font-size: 32px; font-weight: 700; }
.stat-detail { font-size: 12px; color: #90a4ae; margin-top: 8px; }
.data-table-card { background: white; border-radius: 16px; box-shadow: 0 4px 15px rgba(0,0,0,0.05); overflow: hidden; }
.data-table-header { padding: 18px 24px; border-bottom: 1px solid #f0f0f0; display: flex; justify-content: space-between; align-items: center; }
.data-table-header h3 { font-size: 16px; color: #1a237e; }
table { width: 100%; border-collapse: collapse; }
th { background: #f8f9fa; padding: 12px 14px; text-align: left; font-size: 12px; color: #78909c; font-weight: 600; }
td { padding: 12px 14px; font-size: 13px; border-bottom: 1px solid #f5f5f5; }
tr:hover { background: #fafafa; }
.batch-link { background: none; border: none; padding: 0; color: #1565c0; cursor: pointer; font-size: 13px; text-decoration: underline; text-underline-offset: 3px; }
.batch-link:hover { color: #0d47a1; }
.status-dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; margin-right: 6px; }
.status-dot.green { background: #4caf50; }
.status-dot.orange { background: #ff9800; }
.status-dot.red { background: #f44336; }
.oot-badge { display:inline-block;padding:2px 8px;border-radius:10px;font-size:11px;font-weight:700;background:#fff3e0;color:#ef6c00;border:1px solid #ffcc80; }
.oot-none { color:#cfd8dc; }
.chart-tooltip { position: absolute; background: #1a237e; color: #fff; padding: 10px 16px; border-radius: 10px; font-size: 13px; line-height: 1.8; white-space: nowrap; pointer-events: none; z-index: 100; box-shadow: 0 6px 25px rgba(0,0,0,0.35); border: 1px solid rgba(255,255,255,0.15); transform: translateY(-100%); }
.chart-tooltip .tooltip-row { padding: 1px 0; }
.chart-tooltip .tooltip-label { color: #90caf9; }

.btn-primary { background: linear-gradient(135deg, #1a237e, #3949ab); color: white; }
.trend-modal-overlay { position: fixed; inset: 0; background: rgba(15, 28, 51, 0.45); display: flex; align-items: center; justify-content: center; z-index: 1200; padding: 20px; box-sizing: border-box; }
.trend-export-modal { background: white; border-radius: 16px; width: 560px; max-width: calc(100vw - 24px); max-height: 88vh; display: flex; flex-direction: column; box-shadow: 0 20px 60px rgba(0,0,0,0.25); overflow: hidden; }
.trend-export-modal .modal-header { padding: 18px 22px; border-bottom: 1px solid #f0f0f0; display: flex; justify-content: space-between; align-items: center; gap: 12px; }
.trend-export-modal .modal-header h3 { font-size: 16px; color: #1a237e; display: flex; align-items: center; gap: 8px; }
.trend-export-modal .modal-header > i { cursor: pointer; color: #90a4ae; font-size: 18px; }
.trend-export-modal .modal-body { padding: 18px 22px; overflow-y: auto; }
.trend-export-modal .modal-footer { padding: 14px 22px; border-top: 1px solid #f0f0f0; display: flex; justify-content: flex-end; gap: 10px; }
.modal-tip { font-size: 13px; color: #546e7a; line-height: 1.7; margin-bottom: 14px; }
.record-list { display: flex; flex-direction: column; gap: 10px; }
.record-item { display: flex; align-items: center; justify-content: space-between; gap: 14px; padding: 12px 14px; border: 1px solid #e8edf5; border-radius: 12px; background: #f8faff; }
.record-main { min-width: 0; flex: 1; }
.record-name { font-size: 13px; font-weight: 700; color: #1a237e; word-break: break-all; }
.record-name i { color: #2e7d32; margin-right: 6px; }
.record-meta { margin-top: 5px; font-size: 12px; color: #78909c; line-height: 1.5; }
.modal-tip-extra { margin: 14px 0 0; padding: 10px 12px; border-radius: 10px; background: #f5f7fa; color: #607d8b; }
.btn-apply-request { margin-right: auto; color: #1a237e; border-color: #c5cae9; background: #f5f7ff; }
.btn-apply-request:hover { background: #e8eaf6; }
.request-info { display: flex; flex-direction: column; gap: 8px; padding: 12px 14px; border-radius: 10px; background: #f5f7fa; font-size: 13px; color: #546e7a; }
.request-info strong { color: #263238; }
.request-pending { margin-top: 14px; padding: 12px 14px; border-radius: 10px; background: #fff8e1; color: #ef6c00; font-size: 13px; line-height: 1.6; }
.request-pending i { margin-right: 6px; }
.request-remark { margin-top: 14px; }
.request-remark label { display: block; font-size: 12px; color: #78909c; font-weight: 600; margin-bottom: 6px; }
.request-remark textarea { width: 100%; padding: 9px 12px; border: 1px solid #e0e0e0; border-radius: 8px; font-size: 13px; font-family: inherit; resize: vertical; outline: none; box-sizing: border-box; }
.request-remark textarea:focus { border-color: #3949ab; }
@media (max-width: 900px) {
  .trend-modal-overlay { padding: 10px; }
  .record-item { flex-direction: column; align-items: stretch; }
  .record-item .btn { justify-content: center; }
  .trend-export-modal .modal-footer { flex-wrap: wrap; }
  .trend-export-modal .modal-footer .btn { flex: 1 1 auto; justify-content: center; }
  .btn-apply-request { margin-right: 0; }
}
</style>