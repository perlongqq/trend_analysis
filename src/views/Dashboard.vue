<template>
  <div class="layout">
    <Sidebar />
    <div class="main-content">
      <TopBar breadcrumbHtml='首页 / <span>数据趋势分析</span>' />
      <div class="dashboard-content">
        <h2 class="page-title">品种-项目数据趋势分析</h2>
        <p class="page-subtitle">按品种维度分析各检验项目的历史数据趋势，支持多维度筛选与对比</p>

        <div class="stats-grid">
          <div class="stat-card" v-for="s in stats" :key="s.label" :class="{ clickable: s.clickable }" @click="s.clickable && filterByStatus(s.statusFilter)">
            <div class="stat-icon" :class="s.color"><i :class="s.icon"></i></div>
            <div class="stat-info">
              <h4>{{ s.value }}</h4>
              <p>{{ s.label }}</p>
              <div class="trend" :class="s.trendDir"><i :class="s.trendIcon"></i> {{ s.trend }}</div>
            </div>
          </div>
        </div>

        <div class="filter-bar">
          <div class="filter-group">
            <label>分类</label>
            <select v-model="filters.category" @change="filters.drugId = ''; handleFilter()">
              <option value="">全部分类</option>
              <option v-for="c in categories" :key="c.id" :value="c.name">{{ c.name }}</option>
            </select>
          </div>
          <div class="filter-group">
            <label>品名</label>
            <select v-model="filters.drugId" @change="filters.project = ''; handleFilter()">
              <option value="">全部品名</option>
              <option v-for="d in filteredDrugOptions" :key="d.id" :value="d.id">{{ d.label }}</option>
            </select>
          </div>
          <div class="filter-group">
            <label>检验项目</label>
            <select v-model="filters.project" @change="handleFilter">
              <option value="">全部项目</option>
              <option v-for="n in filteredItemNames" :key="n" :value="n">{{ n }}</option>
            </select>
          </div>
          <div class="filter-group">
            <label>数据状态</label>
            <select v-model="filters.status" @change="handleFilter">
              <option value="">全部</option>
              <option value="合格">合格</option>
              <option value="OOT">预警</option>
              <option value="不合格">不合格</option>
            </select>
          </div>
          <button class="filter-btn" @click="handleFilter"><i class="fas fa-search"></i> 查询</button>
          <button class="filter-btn" style="background:#78909c" @click="resetFilter"><i class="fas fa-undo"></i> 重置</button>
          <button v-if="filters.drugId" class="filter-btn" style="background:#00695c" @click="$router.push('/quality-standard/' + filters.drugId)"><i class="fas fa-eye"></i> 标准查看</button>
        </div>

        <div class="table-card">
          <div class="table-header">
            <h3><i class="fas fa-list"></i> 品种-项目检验数据列表 <span style="font-size:13px;color:#90a4ae;font-weight:400">（共 {{ filteredData.length }} 条）</span></h3>
            <div class="header-right">
              <div class="page-size">
                <span>每页</span>
                <select v-model="pageSize" @change="currentPage = 1">
                  <option value="10">10</option>
                  <option value="25">25</option>
                  <option value="50">50</option>
                  <option value="100">100</option>
                </select>
                <span>条</span>
              </div>
              <button class="action-btn" @click="exportExcel"><i class="fas fa-download"></i> 导出</button>
            </div>
          </div>
          <div class="table-responsive">
          <table>
            <thead>
              <tr>
                <th>品种名称</th><th>报告日期</th><th>批号</th><th>检验项目</th><th>标准范围</th><th>检验结果</th><th>合格率</th><th>状态</th><th>OOT</th><th>操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in pagedData" :key="row.id">
                <td><strong>{{ row.name }}</strong><br><span style="color:#90a4ae;font-size:11px">{{ row.spec }}</span></td>
                <td>{{ row.testDate || '-' }}</td>
                <td>
                  <button v-if="row.batch_number" class="batch-link" :title="`查看批号 ${row.batch_number} 的全部数据`" @click="openBatch(row)">{{ row.batch_number }}</button>
                  <span v-else>-</span>
                </td>
                <td>{{ row.project }}</td>
                <td>{{ row.range }}</td>
                <td><strong :style="row.statusText === '不合格' ? 'color:#c62828' : row.statusText === '预警' ? 'color:#ef6c00' : ''">{{ row.result }}</strong></td>
                <td>
                  <div style="display:flex;align-items:center;gap:8px">
                    <div class="progress-bar"><div class="progress-fill" :class="row.progressClass" :style="{ width: row.progressPct + '%' }"></div></div>
                    <span style="font-size:12px;font-weight:600" :style="{ color: row.progressColor }">{{ row.progressPct }}%</span>
                  </div>
                </td>
                <td><span class="status-badge" :class="row.statusClass">{{ row.statusText }}</span></td>
                <td><span v-if="row.oot" class="oot-badge">OOT</span><span v-else class="oot-none">-</span></td>
                <td><a href="javascript:void(0)" style="color:#1565c0;font-size:13px;font-weight:600" @click="viewTrend(row)"><i class="fas fa-chart-line"></i> 查看</a></td>
              </tr>
              <tr v-if="pagedData.length === 0">
                <td colspan="10" style="text-align:center;padding:40px;color:#90a4ae">
                  <i class="fas fa-inbox" style="font-size:36px;display:block;margin-bottom:12px"></i>暂无匹配数据
                </td>
              </tr>
            </tbody>
          </table>
          </div>
          <div class="pagination" v-if="totalPages > 1">
            <span :class="{ disabled: currentPage <= 1 }" @click="goPage(currentPage - 1)">上一页</span>
            <span v-for="p in pageNumbers" :key="p" :class="{ active: p === currentPage }" @click="p !== '...' && goPage(p)">{{ p }}</span>
            <span :class="{ disabled: currentPage >= totalPages }" @click="goPage(currentPage + 1)">下一页</span>
          </div>
        </div>
      </div>
    </div>
  </div>

  <BatchDataModal
    v-model="batchModal.show"
    :drug-id="batchModal.drugId"
    :drug-name="batchModal.drugName"
    :drug-spec="batchModal.drugSpec"
    :batch="batchModal.batch"
  />

  <LoadingOverlay
    :show="overlayVisible"
    title="正在加载趋势数据"
    subtitle="正在读取检验数据并生成趋势分析列表，请稍候…"
    :progress="loadingProgress"
    :offset-left="240"
  />
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import Sidebar from '../components/Sidebar.vue'
import TopBar from '../components/TopBar.vue'
import BatchDataModal from '../components/BatchDataModal.vue'
import LoadingOverlay from '../components/LoadingOverlay.vue'
import { authFetch } from '../utils/api.js'

const router = useRouter()

const stats = ref([
  { value: '0', label: '在检品种总数', icon: 'fas fa-capsules', color: 'blue', trend: '加载中...', trendDir: 'up', trendIcon: 'fas fa-arrow-up' },
  { value: '0', label: '检验数据总数', icon: 'fas fa-vial', color: 'green', trend: '加载中...', trendDir: 'up', trendIcon: 'fas fa-arrow-up' },
  { value: '0', label: '预警', icon: 'fas fa-exclamation-triangle', color: 'orange', trend: '加载中...', trendDir: 'down', trendIcon: 'fas fa-arrow-down' },
  { value: '0', label: '不合格记录', icon: 'fas fa-times-circle', color: 'red', trend: '加载中...', trendDir: 'down', trendIcon: 'fas fa-arrow-down' },
])

const filters = ref({ category: '', drugId: '', project: '', status: '' })
const allData = ref([])
const itemNames = ref([])
const categories = ref([])
const drugs = ref([])
const pageSize = ref(10)
const currentPage = ref(1)
const batchModal = ref({ show: false, batch: '', drugId: '', drugName: '', drugSpec: '' })

// 全屏加载遮罩：用计数支持嵌套加载，避免多个请求之间闪烁
const overlayVisible = ref(true)
const loadingCount = ref(0)
const loadingProgress = ref(0)
let overlayHideTimer = null

function setLoadingProgress(value) {
  const next = Math.max(0, Math.min(100, Number(value) || 0))
  if (next > loadingProgress.value) loadingProgress.value = next
}

async function withPageLoading(task) {
  loadingCount.value++
  if (loadingCount.value === 1) {
    clearTimeout(overlayHideTimer)
    loadingProgress.value = 8
    overlayVisible.value = true
  }
  try {
    return await task()
  } finally {
    loadingCount.value--
    if (loadingCount.value === 0) {
      loadingProgress.value = 100
      clearTimeout(overlayHideTimer)
      overlayHideTimer = setTimeout(() => {
        if (loadingCount.value === 0) overlayVisible.value = false
      }, 180)
    }
  }
}

const filteredItemNames = computed(() => {
  if (!filters.value.drugId) return itemNames.value
  const id = String(filters.value.drugId)
  return [...new Set(allData.value.filter(r => String(r.drug_id) === id).map(r => r.project).filter(Boolean))].sort()
})

const filteredDrugOptions = computed(() => {
  let list = drugs.value
  if (filters.value.category) list = list.filter(d => d.category === filters.value.category)
  return list.map(d => ({ id: String(d.id), label: d.spec ? `${d.name} ${d.spec}` : d.name })).sort((a, b) => a.label.localeCompare(b.label))
})

const filteredData = computed(() => {
  return allData.value.filter(row => {
    if (filters.value.drugId && String(row.drug_id) !== String(filters.value.drugId)) return false
    if (filters.value.project && row.project !== filters.value.project) return false
    if (filters.value.status) {
      if (filters.value.status === 'OOT') {
        if (!row.oot) return false
      } else if (row.statusText !== filters.value.status) {
        return false
      }
    }
    return true
  })
})

const totalPages = computed(() => Math.max(1, Math.ceil(filteredData.value.length / pageSize.value)))

const pagedData = computed(() => {
  const start = (currentPage.value - 1) * pageSize.value
  return filteredData.value.slice(start, start + pageSize.value)
})

const pageNumbers = computed(() => {
  const total = totalPages.value
  if (total <= 7) return Array.from({length: total}, (_, i) => i + 1)
  const pages = [1]
  if (currentPage.value > 3) pages.push('...')
  for (let i = Math.max(2, currentPage.value - 1); i <= Math.min(total - 1, currentPage.value + 1); i++) pages.push(i)
  if (currentPage.value < total - 2) pages.push('...')
  pages.push(total)
  return pages
})

function goPage(p) { if (p >= 1 && p <= totalPages.value) currentPage.value = p }

onMounted(async () => {
  await withPageLoading(async () => {
    try {
      setLoadingProgress(15)
      const [s, d, c] = await Promise.all([
        authFetch('/api/stats'),
        authFetch('/api/test-data'),
        authFetch('/api/drug-categories')
      ])
      setLoadingProgress(70)
      if (s.success) {
        stats.value = [
          { value: String(s.data.drugCount), label: '在检品种总数', icon: 'fas fa-capsules', color: 'blue', trend: '数据库统计', trendDir: 'up', trendIcon: 'fas fa-arrow-up', clickable: true, statusFilter: '' },
          { value: String(s.data.itemCount), label: '检验数据总数', icon: 'fas fa-vial', color: 'green', trend: '数据库统计', trendDir: 'up', trendIcon: 'fas fa-arrow-up', clickable: true, statusFilter: '' },
          { value: String(s.data.ootCount), label: '预警', icon: 'fas fa-exclamation-triangle', color: 'orange', trend: '需关注', trendDir: 'down', trendIcon: 'fas fa-arrow-down', clickable: true, statusFilter: 'OOT' },
          { value: String(s.data.failCount), label: '不合格记录', icon: 'fas fa-times-circle', color: 'red', trend: '待处理', trendDir: 'down', trendIcon: 'fas fa-arrow-down', clickable: true, statusFilter: '不合格' },
        ]
      }
      if (d.success) {
        allData.value = d.data
        const names = [...new Set(d.data.map(r => r.project).filter(Boolean))]
        itemNames.value = names.sort()
      }
      if (c.success) categories.value = c.data
      setLoadingProgress(90)
      const drugRes = await authFetch('/api/drugs')
      if (drugRes.success) drugs.value = drugRes.data
      setLoadingProgress(96)
    } catch {}
  })
})

function handleFilter() {
  if (filters.value.project && filters.value.drugId && !filteredItemNames.value.includes(filters.value.project)) {
    filters.value.project = ''
  }
  currentPage.value = 1
}

function resetFilter() {
  filters.value = { category: '', drugId: '', project: '', status: '' }
  currentPage.value = 1
}

function filterByStatus(status) {
  filters.value.status = status
  currentPage.value = 1
}

function viewTrend(row) {
  router.push({ path: '/trend-detail', query: { drugId: row.drug_id, project: row.project } })
}

function openBatch(row) {
  if (!row.batch_number) return
  batchModal.value = {
    show: true,
    batch: row.batch_number,
    drugId: row.drug_id,
    drugName: row.name,
    drugSpec: row.spec || ''
  }
}

function exportExcel() { alert('正在导出数据列表为Excel文件...') }
</script>

<style scoped>
.layout { display: flex; }
* { margin: 0; padding: 0; box-sizing: border-box; }
.main-content { margin-left: 240px; flex: 1; min-height: 100vh; background: #f5f7fa; }
.dashboard-content { padding: 25px 30px; }
.page-title { font-size: 20px; font-weight: 700; color: #1a237e; margin-bottom: 5px; }
.page-subtitle { color: #90a4ae; font-size: 13px; margin-bottom: 25px; }
.stats-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 20px; margin-bottom: 25px; }
.stat-card { background: white; border-radius: 16px; padding: 22px; box-shadow: 0 4px 15px rgba(0,0,0,0.05); display: flex; align-items: center; gap: 18px; transition: transform 0.3s; }
.stat-card:hover { transform: translateY(-3px); }
.stat-card.clickable { cursor: pointer; }
.stat-icon { width: 56px; height: 56px; border-radius: 14px; display: flex; align-items: center; justify-content: center; font-size: 24px; }
.stat-icon.blue { background: #e3f2fd; color: #1565c0; }
.stat-icon.green { background: #e8f5e9; color: #2e7d32; }
.stat-icon.orange { background: #fff3e0; color: #ef6c00; }
.stat-icon.red { background: #ffebee; color: #c62828; }
.stat-info h4 { font-size: 28px; font-weight: 700; color: #263238; }
.stat-info p { font-size: 13px; color: #90a4ae; margin-top: 3px; }
.stat-info .trend { font-size: 12px; margin-top: 6px; font-weight: 600; }
.trend.up { color: #2e7d32; }
.trend.down { color: #c62828; }
.filter-bar { background: white; border-radius: 14px; padding: 18px 22px; box-shadow: 0 4px 15px rgba(0,0,0,0.05); margin-bottom: 25px; display: flex; gap: 15px; align-items: flex-end; flex-wrap: wrap; }
.filter-group { display: flex; flex-direction: column; gap: 4px; }
.filter-group label { font-size: 12px; color: #78909c; font-weight: 600; }
.filter-group select, .filter-group input { padding: 9px 14px; border: 1px solid #e0e0e0; border-radius: 8px; font-size: 13px; min-width: 140px; outline: none; }
.filter-btn { background: linear-gradient(135deg, #1a237e, #3949ab); color: white; border: none; padding: 10px 24px; border-radius: 8px; font-size: 13px; cursor: pointer; font-weight: 600; }
.table-card { background: white; border-radius: 16px; box-shadow: 0 4px 15px rgba(0,0,0,0.05); overflow: hidden; }
.table-header { padding: 18px 24px; border-bottom: 1px solid #f0f0f0; display: flex; justify-content: space-between; align-items: center; }
.table-header h3 { font-size: 16px; color: #1a237e; }
.header-right { display: flex; align-items: center; gap: 12px; }
.page-size { display: flex; align-items: center; gap: 6px; font-size: 12px; color: #78909c; }
.page-size select { padding: 4px 8px; border: 1px solid #e0e0e0; border-radius: 6px; font-size: 12px; outline: none; }
.action-btn { padding: 7px 14px; border: 1px solid #e0e0e0; border-radius: 8px; background: white; font-size: 12px; cursor: pointer; color: #546e7a; display: flex; align-items: center; gap: 6px; }
table { width: 100%; border-collapse: collapse; }
th { background: #f8f9fa; padding: 14px 18px; text-align: left; font-size: 12px; color: #78909c; font-weight: 600; }
td { padding: 14px 18px; font-size: 13px; border-bottom: 1px solid #f5f5f5; }
tr:hover { background: #fafafa; }
.batch-link { background: none; border: none; padding: 0; color: #1565c0; cursor: pointer; font-size: 13px; text-decoration: underline; text-underline-offset: 3px; }
.batch-link:hover { color: #0d47a1; }
.status-badge { padding: 4px 10px; border-radius: 12px; font-size: 11px; font-weight: 600; }
.status-pass { background: #e8f5e9; color: #2e7d32; }
.status-warn { background: #fff3e0; color: #ef6c00; }
.status-fail { background: #ffebee; color: #c62828; }
.progress-bar { width: 80px; height: 6px; background: #e0e0e0; border-radius: 3px; overflow: hidden; }
.progress-fill { height: 100%; border-radius: 3px; }
.progress-fill.green { background: #4caf50; }
.progress-fill.orange { background: #ff9800; }
.progress-fill.red { background: #f44336; }
.pagination { padding: 15px 24px; display: flex; justify-content: flex-end; gap: 8px; }
.pagination span { padding: 6px 12px; border-radius: 6px; font-size: 12px; cursor: pointer; border: 1px solid #e0e0e0; color: #546e7a; }
.pagination span.active { background: #1a237e; color: white; border-color: #1a237e; }
.oot-badge { display:inline-block;padding:2px 8px;border-radius:10px;font-size:11px;font-weight:700;background:#fff3e0;color:#ef6c00;border:1px solid #ffcc80; }
.oot-none { color:#cfd8dc; }
.pagination span.disabled { opacity: 0.4; cursor: not-allowed; }
</style>
