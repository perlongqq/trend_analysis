<template>
  <div class="layout">
    <Sidebar />
    <div class="main-content">
      <TopBar breadcrumbHtml='首页 / <span>数据管理</span>' />
      <div class="content">
        <div class="page-header">
          <button class="back-btn" @click="$router.push('/dashboard')"><i class="fas fa-arrow-left"></i> 返回</button>
          <div>
            <h2 class="page-title">数据管理</h2>
            <p class="page-subtitle">上传、查看和编辑检验数据</p>
          </div>
        </div>

        <div v-if="validating" class="validate-progress">
          <div class="validate-progress-head">
            <span><i class="fas fa-check-double"></i> 正在校验数据… {{ Math.round(validateProgress) }}%</span>
          </div>
          <div class="validate-progress-track">
            <div class="validate-progress-fill" :style="{ width: validateProgress + '%' }"></div>
          </div>
        </div>
        <div class="result-msg" v-else-if="resultMsg" :class="resultOk ? 'success' : 'error'">{{ resultMsg }}</div>
        <div class="result-details" :class="resultOk ? 'success' : 'error'" v-if="resultDetails.length">
          <div v-for="(line, idx) in resultDetails" :key="idx" :class="line.startsWith('  └') ? 'detail-line' : 'file-line'">{{ line }}</div>
        </div>

        <div class="divider"><span>数据浏览</span></div>

        <div class="search-bar">
          <div class="search-group">
            <label>分类</label>
            <select v-model="filterCategory" @change="filterCategoryChanged">
              <option value="">全部分类</option>
              <option v-for="c in categories" :key="c.id" :value="c.name">{{ c.name }}</option>
            </select>
          </div>
          <div class="search-group">
            <label>品种筛选</label>
            <select v-model="filterDrugId" @change="filterDrugChanged">
              <option value="">全部品种</option>
              <option v-for="d in filteredBrowseDrugs" :key="d.id" :value="d.id">{{ d.name }}{{ d.spec ? ' ' + d.spec : '' }}</option>
            </select>
          </div>
          <div class="search-group">
            <label>项目筛选</label>
            <select v-model="filterTestItemId" @change="loadData">
              <option value="">全部项目</option>
              <option v-for="ti in filterTestItemOptions" :key="ti.id" :value="ti.id">{{ ti.name }}</option>
            </select>
          </div>
          <div class="search-group">
            <label>年份</label>
            <select v-model="filterYear" @change="loadData">
              <option value="">全部年份</option>
              <option v-for="y in years" :key="y" :value="y">{{ y }}</option>
            </select>
          </div>
          <button class="tool-btn" @click="loadData"><i class="fas fa-search"></i> 查询</button>
          <button v-if="canManageData" class="tool-btn validate-btn" @click="validateData" :disabled="validating"><i class="fas fa-check-double"></i> {{ validating ? '校验中...' : '校验数据是否合格' }}</button>
          <button v-if="canManageData" class="tool-btn export-btn" @click="exportData" :disabled="!filterDrugId || exporting"><i class="fas fa-file-excel"></i> {{ exporting ? '导出中...' : '导出Excel' }}</button>
          <button class="tool-btn ledger-btn" @click="openLedger" :disabled="!filterDrugId" :title="filterDrugId ? '查看该品种所有批次的检验台账' : '请先选择品种'"><i class="fas fa-clipboard-list"></i> 检验台账</button>
        </div>

          <div class="table-card">
          <div class="table-header">
            <h3><i class="fas fa-table"></i> 检验数据 <span style="font-size:13px;color:#90a4ae;font-weight:400">（共 {{ dataList.length }} 条）</span></h3>
            <div style="display:flex;align-items:center;gap:12px">
              <button v-if="canManageData && selectedIds.size > 0" class="btn-cancel" style="padding:6px 14px;font-size:12px;color:#c62828;border-color:#ffcdd2" @click="handleBatchDelete">删除所选 ({{ selectedIds.size }})</button>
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
            </div>
          </div>
          <div class="table-responsive">
          <table>
            <thead>
              <tr>
                <th style="width:36px" v-if="canManageData"><input type="checkbox" :checked="allSelected" @change="toggleAll"></th><th>品名</th><th>批号</th><th>报告书编号</th><th>报告日期</th><th>检验项目</th><th>单位</th><th>标准范围</th><th>结果</th><th v-if="canManageData">操作</th></tr>
              </thead>
            <tbody>
              <tr v-for="row in pagedData" :key="row.id" :class="{ 'row-selected': selectedIds.has(row.id) }">
                <td v-if="canManageData"><input type="checkbox" :checked="selectedIds.has(row.id)" @change="toggleRow(row.id)"></td>
                <td>{{ row.drug_name || '-' }}{{ row.drug_spec ? ' ' + row.drug_spec : '' }}</td>
                <td>{{ row.batch_number }}</td>
                <td>{{ row.report_number || '-' }}</td>
                <td>{{ row.report_date || '-' }}</td>
                <td>{{ row.test_item_name || '-' }}</td>
                <td>{{ row.unit || '-' }}</td>
                <td>{{ row.lower_limit && row.upper_limit ? row.lower_limit + (row.unit||'') + '~' + row.upper_limit + (row.unit||'') : row.lower_limit ? '≥' + row.lower_limit + (row.unit||'') : row.upper_limit ? '≤' + row.upper_limit + (row.unit||'') : '应符合规定' }}</td>
                <td><strong>{{ row.result }}</strong></td>
                <td v-if="canManageData">
                  <button class="action-link" @click="openEdit(row)" title="编辑"><i class="fas fa-edit"></i></button>
                  <button class="action-link danger" @click="handleDelete(row)" title="删除"><i class="fas fa-trash"></i></button>
                </td>
              </tr>
              <tr v-if="pagedData.length === 0">
                <td :colspan="canManageData ? 10 : 8" style="text-align:center;padding:40px;color:#90a4ae">暂无数据</td>
              </tr>
            </tbody>
          </table>
          </div>
          <div class="pagination">
            <div class="pagination-left">
              <div v-if="canManageData && selectedIds.size > 0" class="batch-inline">
                <span>已选 {{ selectedIds.size }} 条</span>
                <button class="btn-cancel" style="padding:4px 12px;font-size:12px;color:#c62828;border-color:#ffcdd2" @click="handleBatchDelete">批量删除</button>
              </div>
            </div>
            <div class="pagination-right" v-if="totalPages > 1">
              <span :class="{ disabled: currentPage <= 1 }" @click="goPage(currentPage - 1)">上一页</span>
              <span v-for="p in pageNumbers" :key="p" :class="{ active: p === currentPage }" @click="p !== '...' && goPage(p)">{{ p }}</span>
              <span :class="{ disabled: currentPage >= totalPages }" @click="goPage(currentPage + 1)">下一页</span>
              <span class="jump-wrap">
                <input type="number" v-model.number="jumpPage" min="1" :max="totalPages" class="jump-input" @keyup.enter="goToPage">
                <button class="jump-btn" @click="goToPage">跳转</button>
              </span>
            </div>
          </div>
        </div>

        <div class="divider" style="margin-top:30px" v-if="canManageData"><span>手动录入</span></div>

        <div class="manual-card" v-if="canManageData">
          <div class="form-row">
            <div class="form-group"><label>分类</label>
              <select v-model="manualCategory" @change="manualCategoryChanged">
                <option value="">全部分类</option>
                <option v-for="c in categories" :key="c.id" :value="c.name">{{ c.name }}</option>
              </select>
            </div>
            <div class="form-group"><label>品名 <span style="color:#c62828">*</span></label>
              <select v-model="manual.drugId" @change="onDrugChange">
                <option value="">请选择品种</option>
                <option v-for="d in filteredManualDrugs" :key="d.id" :value="d.id">{{ d.name }}{{ d.spec ? ' ' + d.spec : '' }}</option>
              </select>
            </div>
            <div class="form-group"><label>批号 <span style="color:#c62828">*</span></label><input type="text" v-model="manual.batch" placeholder="如：20260501"></div>
            <div class="form-group"><label>报告书编号</label><input type="text" v-model="manual.reportNo" placeholder="如：C01202-250028"></div>
            <div class="form-group"><label>取样日期</label><input type="date" v-model="manual.samplingDate"></div>
            <div class="form-group"><label>报告日期 <span style="color:#c62828">*</span></label><input type="date" v-model="manual.testDate"></div>
            <div class="form-group"><label>包装规格</label><input type="text" v-model="manual.packagingSpec" placeholder="如：500g/瓶"></div>
            <div class="form-group"><label>代表数量</label><input type="text" v-model="manual.repQuantity" placeholder="如：10瓶"></div>
            <div class="form-group"><label>生产厂家</label><input type="text" v-model="manual.manufacturer" placeholder="如：某制药厂"></div>
          </div>
          <div class="manual-items">
            <div class="manual-item" v-for="(item, idx) in manual.items" :key="idx">
              <div class="form-group" style="flex:1.5"><label>检验项目</label>
                <select v-model="item.itemId" @change="onItemSelect(idx)">
                  <option value="">请选择</option>
                  <option v-for="ti in manualItemOptions" :key="ti.id" :value="ti.id">{{ ti.name }}</option>
                </select>
              </div>
              <div class="form-group" style="flex:1"><label>单位</label><div style="padding:8px 0;font-size:13px;color:#37474f">{{ item.unit || '-' }}</div></div>
              <div class="form-group" style="flex:1.5"><label>范围</label><div style="padding:8px 0;font-size:13px;color:#37474f">{{ item.lo && item.hi ? item.lo + (item.unit||'') + '~' + item.hi + (item.unit||'') : item.lo ? '≥' + item.lo + (item.unit||'') : item.hi ? '≤' + item.hi + (item.unit||'') : '应符合规定' }}</div></div>
              <div class="form-group" style="flex:1"><label>结果</label><input type="text" v-model="item.result" placeholder="结果值"></div>
              <button class="item-remove" @click="removeManualItem(idx)" v-if="manual.items.length > 1">&times;</button>
            </div>
          </div>
          <div class="manual-actions">
            <button class="tool-btn" @click="addManualItem"><i class="fas fa-plus"></i> 增加项目</button>
            <button class="btn-save" @click="saveManual" :disabled="manualSaving">{{ manualSaving ? '保存中...' : '保存录入' }}</button>
          </div>
        </div>

        <div v-if="canManageData" class="divider" style="margin-top:40px"><span>数据导入</span></div>

        <div v-if="canManageData" class="format-card">
          <h3><i class="fas fa-info-circle"></i> 文件格式说明</h3>
          <div class="table-preview">
            <table>
              <thead><tr><th>批号</th><th>报告书编号</th><th>取样日期</th><th>报告日期</th><th>包装规格</th><th>代表数量</th><th>生产厂家</th><th>检验项目1</th><th>检验项目2</th><th>...</th></tr></thead>
              <tbody>
                <tr style="background:#fff8e1"><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td>≥98%</td><td>95%～105%</td><td>...</td></tr>
                <tr><td>AMX20260501</td><td>BG2026-001</td><td>20260508</td><td>20260510</td><td>500g/瓶</td><td>10瓶</td><td>某制药厂</td><td>98.5</td><td>0.85</td><td>...</td></tr>
                <tr><td>AMX20260415</td><td>BG2026-002</td><td>20260423</td><td>20260425</td><td>500g/瓶</td><td>10瓶</td><td>某制药厂</td><td>97.2</td><td>0.92</td><td>...</td></tr>
              </tbody>
            </table>
          </div>
          <p>第一行为检验项目表头，第二行为该品种对应项目的标准范围（支持 ≥、≤、～/～ 格式），从第三行开始为检验数据。第一列为批号，第二列为报告书编号，第三列为取样日期（YYYYMMDD），第四列为报告日期（YYYYMMDD），第五列为包装规格，第六列为代表数量，第七列为生产厂家，第八列开始为检验项目</p>
        </div>

        <div v-if="canManageData" class="upload-card">
          <div class="upload-area" @drop.prevent="handleDrop" @dragover.prevent @click="$refs.fileInput.click()">
            <i class="fas fa-cloud-upload-alt"></i>
            <h3>拖拽 Excel/CSV 文件到此处，或点击选择</h3>
            <p>支持 .xlsx / .xls / .csv 格式，可同时选择多个文件</p>
            <input type="file" ref="fileInput" accept=".xlsx,.xls,.csv" @change="handleFileSelect" multiple hidden>
          </div>
          <div class="upload-form" v-if="selectedFiles.length > 0">
            <div class="file-list">
              <div class="file-item" v-for="(sf, idx) in selectedFiles" :key="idx">
                <div class="file-info">
                  <i class="fas fa-file-excel"></i>
                  <span class="file-name">{{ sf.file.name }}</span>
                  <span class="file-size">({{ (sf.file.size / 1024).toFixed(1) }} KB)</span>
                  <div class="file-progress">
                    <div class="file-progress-track">
                      <div
                        class="file-progress-fill"
                        :class="{ done: sf.status === 'done', error: sf.status === 'error', processing: sf.status === 'uploading' && sf.processing }"
                        :style="{ width: (sf.progress || 0) + '%' }"
                      ></div>
                    </div>
                    <span class="file-progress-text" :class="{ error: sf.status === 'error', done: sf.status === 'done' }">
                      <template v-if="sf.status === 'done'">完成</template>
                      <template v-else-if="sf.status === 'error'">失败</template>
                      <template v-else-if="sf.status === 'uploading'">{{ sf.processing ? '处理中 ' + Math.round(sf.progress || 0) + '%' : '上传中…' }}</template>
                      <template v-else>待导入</template>
                    </span>
                  </div>
                </div>
                <select v-model="sf.category" class="file-cat-select" @change="sf.drugId = ''">
                  <option value="">分类</option>
                  <option v-for="c in categories" :key="c.id" :value="c.name">{{ c.name }}</option>
                </select>
                <select v-model="sf.drugId" class="file-drug-select">
                  <option value="">品种</option>
                  <option v-for="d in drugsForFile(sf)" :key="d.id" :value="d.id">{{ d.name }}{{ d.spec ? ' ' + d.spec : '' }}</option>
                </select>
                <button class="file-remove" @click="removeFile(idx)" title="移除此文件"><i class="fas fa-times"></i></button>
              </div>
            </div>
            <div class="upload-actions">
              <button class="btn-cancel" @click="clearFiles">取消全部</button>
              <button class="btn-save" @click="handleImport" :disabled="importing || !hasValidFiles">{{ importing ? '导入中...' : '开始导入' }}</button>
            </div>
          </div>
        </div>

        <div v-if="canManageData && importResultMsg" class="result-msg" :class="importResultOk ? 'success' : 'error'">{{ importResultMsg }}</div>
        <div v-if="canManageData && importResultDetails.length" class="result-details" :class="importResultOk ? 'success' : 'error'">
          <div v-for="(line, idx) in importResultDetails" :key="idx" :class="line.startsWith('  └') ? 'detail-line' : 'file-line'">{{ line }}</div>
        </div>

        <div v-if="canManageData" class="table-card" style="margin-top:20px">
          <div class="table-header">
            <h3><i class="fas fa-chart-line"></i> 趋势分析申请 <span style="font-size:13px;color:#90a4ae;font-weight:400">（待处理 {{ trendRequests.length }} 条）</span></h3>
            <button class="action-link" @click="loadTrendRequests" title="刷新申请列表" style="color:#1a237e"><i class="fas fa-sync-alt"></i></button>
          </div>
          <div class="table-responsive">
            <table>
              <thead>
                <tr><th>品种</th><th>申请日期范围</th><th>申请人</th><th>申请说明</th><th>申请时间</th><th>操作</th></tr>
              </thead>
              <tbody>
                <tr v-for="r in trendRequests" :key="r.id">
                  <td><strong>{{ r.drug_name || '-' }}</strong><span v-if="r.drug_spec" style="color:#607d8b;font-size:12px">（{{ r.drug_spec }}）</span></td>
                  <td>{{ formatRequestRange(r) }}</td>
                  <td>{{ r.requester_name || r.requester || '-' }}</td>
                  <td>{{ r.remark || '-' }}</td>
                  <td>{{ formatUTCDateTime(r.created_at) }}</td>
                  <td style="white-space:nowrap">
                    <button class="action-link" style="color:#1565c0" @click="goAnalyzeRequest(r)" title="前往趋势分析页面生成报告"><i class="fas fa-chart-line"></i> 去分析</button>
                    <button class="action-link" style="color:#2e7d32" @click="completeTrendRequest(r)" title="标记已处理"><i class="fas fa-check"></i></button>
                    <button class="action-link danger" @click="rejectTrendRequest(r)" title="拒绝"><i class="fas fa-times"></i></button>
                  </td>
                </tr>
                <tr v-if="trendRequests.length === 0">
                  <td colspan="6" style="text-align:center;padding:28px;color:#90a4ae">暂无待处理的趋势分析申请</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div v-if="canManageData" class="table-card" style="margin-top:20px">
          <div class="table-header">
            <h3><i class="fas fa-history"></i> 导入历史</h3>
            <button v-if="canManageData && imports.length" class="clear-btn" @click="clearImports"><i class="fas fa-trash-alt"></i> 清除记录</button>
          </div>
          <div class="import-table-wrap">
            <table>
              <thead><tr><th>文件名</th><th>数据条数</th><th>批次数量</th><th>导入时间</th></tr></thead>
              <tbody>
                <tr v-for="imp in imports" :key="imp.id">
                  <td>{{ imp.filename }}</td><td>{{ imp.total_rows }}</td><td>{{ imp.batch_count }}</td><td>{{ formatUTCDateTime(imp.created_at) }}</td>
                </tr>
                <tr v-if="imports.length === 0">
                  <td colspan="4" style="text-align:center;padding:40px;color:#90a4ae">暂无导入记录</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  </div>

  <div class="modal-overlay" v-if="showEdit" @click.self="showEdit = false">
    <div class="modal">
      <div class="modal-header"><h3>编辑数据</h3><i class="fas fa-times" @click="showEdit = false"></i></div>
      <div class="modal-body">
        <div class="form-row">
          <div class="form-group"><label>批号</label><input type="text" v-model="editForm.batch_number"></div>
          <div class="form-group"><label>报告书编号</label><input type="text" v-model="editForm.report_number"></div>
        </div>
        <div class="form-row">
          <div class="form-group"><label>取样日期</label><input type="date" v-model="editForm.sampling_date"></div>
          <div class="form-group"><label>报告日期</label><input type="date" v-model="editForm.report_date"></div>
        </div>
        <div class="form-row">
          <div class="form-group"><label>包装规格</label><input type="text" v-model="editForm.packaging_spec"></div>
          <div class="form-group"><label>代表数量</label><input type="text" v-model="editForm.representative_quantity"></div>
          <div class="form-group"><label>生产厂家</label><input type="text" v-model="editForm.manufacturer"></div>
        </div>
        <div class="form-row">
          <div class="form-group"><label>结果</label><input type="text" v-model="editForm.result"></div>
          <div class="form-group"><label>数据上传者</label><input type="text" v-model="editForm.tester"></div>
        </div>
        <div class="form-row">
          <div class="form-group"><label>OOT标识</label>
            <select v-model="editForm.oot">
              <option :value="0">否</option>
              <option :value="1">是</option>
            </select>
          </div>
          <div class="form-group"><label>状态</label>
            <select v-model="editForm.status">
              <option value="pass">合格</option>
              <option value="warn">预警</option>
              <option value="fail">不合格</option>
            </select>
          </div>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn-cancel" @click="showEdit = false">取消</button>
        <button class="btn-save" @click="handleEditSave" :disabled="saving">{{ saving ? '保存中...' : '保存' }}</button>
      </div>
    </div>
  </div>

  <BatchLedgerModal
    v-model="ledgerModal.show"
    :drug-id="ledgerModal.drugId"
    :drug-name="ledgerModal.drugName"
    :drug-spec="ledgerModal.drugSpec"
    :year="filterYear"
  />

  <LoadingOverlay
    :show="overlayVisible"
    :title="loadingText"
    :subtitle="loadingSubtitle"
    :progress="loadingProgress"
    :offset-left="240"
  />
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import Sidebar from '../components/Sidebar.vue'
import TopBar from '../components/TopBar.vue'
import BatchLedgerModal from '../components/BatchLedgerModal.vue'
import LoadingOverlay from '../components/LoadingOverlay.vue'
import { canManage } from '../role.js'
import { authFetch, authDownload, authUpload, fetchTrendAnalysisRequests, approveTrendAnalysisRequest, rejectTrendAnalysisRequest } from '../utils/api.js'
import { formatUTCDateTime } from '../utils/useTimezone.js'

const router = useRouter()
const imports = ref([])
const trendRequests = ref([])
const drugs = ref([])
const dataList = ref([])
const selectedFiles = ref([])
const importing = ref(false)
const resultMsg = ref('')
const resultOk = ref(false)
const resultDetails = ref([])
const importResultMsg = ref('')
const importResultOk = ref(false)
const importResultDetails = ref([])
const filterDrugId = ref('')
const filterCategory = ref('')
const filterTestItemId = ref('')
const filterTestItemOptions = ref([])
const filterYear = ref('')
const selectedIds = ref(new Set())
const years = ref([])
const jumpPage = ref(1)
const categories = ref([])
const validating = ref(false)
const validateProgress = ref(0)
const exporting = ref(false)
const ledgerModal = ref({ show: false, drugId: '', drugName: '', drugSpec: '' })

// 全屏加载遮罩：用计数支持嵌套加载，避免多个请求之间闪烁
const overlayVisible = ref(true)
const loadingCount = ref(0)
const loadingText = ref('正在加载数据')
const loadingSubtitle = ref('正在读取数据库中的检验数据，请稍候…')
const loadingProgress = ref(0)
let overlayHideTimer = null

function setLoadingProgress(value) {
  const next = Math.max(0, Math.min(100, Number(value) || 0))
  if (next > loadingProgress.value) loadingProgress.value = next
}

async function withPageLoading(task, text = '正在加载数据') {
  loadingCount.value++
  if (loadingCount.value === 1) {
    clearTimeout(overlayHideTimer)
    loadingProgress.value = 8
    loadingText.value = text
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

const filteredBrowseDrugs = computed(() => {
  if (!filterCategory.value) return drugs.value
  return drugs.value.filter(d => d.category === filterCategory.value)
})

function drugsForFile(sf) {
  if (!sf.category) return drugs.value
  return drugs.value.filter(d => d.category === sf.category)
}

const hasValidFiles = computed(() =>
  selectedFiles.value.length > 0 && selectedFiles.value.some(sf => sf.drugId)
)

const canManageData = computed(() => {
  try {
    const user = JSON.parse(localStorage.getItem('current_user'))
    return canManage(user?.role)
  } catch { return false }
})

const allSelected = computed(() =>
  pagedData.value.length > 0 && pagedData.value.every(r => selectedIds.value.has(r.id))
)

function toggleRow(id) {
  const s = new Set(selectedIds.value)
  if (s.has(id)) { s.delete(id) } else { s.add(id) }
  selectedIds.value = s
}

function toggleAll() {
  if (allSelected.value) {
    selectedIds.value = new Set()
  } else {
    selectedIds.value = new Set(pagedData.value.map(r => r.id))
  }
}

function filterCategoryChanged() {
  filterDrugId.value = ''
  filterTestItemId.value = ''
  filterTestItemOptions.value = []
  loadData()
}

async function filterDrugChanged() {
  return withPageLoading(async () => {
    filterTestItemId.value = ''
    filterTestItemOptions.value = []
    if (filterDrugId.value) {
      setLoadingProgress(20)
      const res = await authFetch(`/api/test-items?drugId=${filterDrugId.value}`)
      if (res.success) filterTestItemOptions.value = res.data
    }
    setLoadingProgress(40)
    await loadData()
  }, '正在加载检验数据')
}
const showEdit = ref(false)
const saving = ref(false)
const editForm = ref({})
const pageSize = ref(10)
const currentPage = ref(1)

const totalPages = computed(() => Math.max(1, Math.ceil(dataList.value.length / pageSize.value)))

const pagedData = computed(() => {
  const start = (currentPage.value - 1) * pageSize.value
  return dataList.value.slice(start, start + pageSize.value)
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

function goPage(p) {
  if (p < 1 || p > totalPages.value) return
  currentPage.value = p
}

function goToPage() {
  const p = jumpPage.value
  if (p >= 1 && p <= totalPages.value) currentPage.value = p
}

// 手动录入
const manualDrugs = ref([])
const manualCategory = ref('')
const filteredManualDrugs = computed(() => {
  if (!manualCategory.value) return manualDrugs.value
  return manualDrugs.value.filter(d => d.category === manualCategory.value)
})
const manualItemOptions = ref([])
const manualSaving = ref(false)
const manual = ref({
  drugId: '', batch: '', reportNo: '', samplingDate: '', testDate: new Date().toISOString().slice(0, 10),
  packagingSpec: '', repQuantity: '', manufacturer: '',
  items: [{ itemId: '', result: '', unit: '', lo: '', hi: '' }]
})

function manualCategoryChanged() {
  manual.value.drugId = ''
  manualItemOptions.value = []
  manual.value.items = [{ itemId: '', result: '', unit: '', lo: '', hi: '' }]
  manual.value.packagingSpec = ''
  manual.value.repQuantity = ''
  manual.value.manufacturer = ''
}

async function onDrugChange() {
  manualItemOptions.value = []
  if (!manual.value.drugId) return
  const res = await authFetch(`/api/test-items?drugId=${manual.value.drugId}`)
  if (res.success) manualItemOptions.value = res.data
}

function onItemSelect(idx) {
  const item = manual.value.items[idx]
  if (!item) return
  item.unit = ''
  item.lo = ''
  item.hi = ''
  const ti = manualItemOptions.value.find(t => String(t.id) === String(item.itemId))
  if (ti) {
    item.unit = ti.unit || ''
    item.lo = ti.lower_limit || ''
    item.hi = ti.upper_limit || ''
  }
}

function addManualItem() {
  manual.value.items.push({ itemId: '', result: '' })
}

function removeManualItem(idx) {
  manual.value.items.splice(idx, 1)
}

async function saveManual() {
  if (!manual.value.drugId || !manual.value.batch.trim() || !manual.value.testDate) {
    alert('请填写品名、批号和报告日期'); return
  }
  const validItems = manual.value.items.filter(i => i.itemId && i.result.trim())
  if (!validItems.length) { alert('请至少填写一个检验项目及结果'); return }
  manualSaving.value = true
  try {
    for (const item of validItems) {
      let result = item.result.trim()
      // 如果单位是%，用户输入100表示100%，存储时除以100
      if (item.unit === '%' && !isNaN(parseFloat(result))) {
        result = String(parseFloat((parseFloat(result) / 100).toFixed(10)))
      }
      await authFetch('/api/test-data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          drug_id: manual.value.drugId,
          test_item_id: item.itemId,
          batch_number: manual.value.batch.trim(),
          report_number: manual.value.reportNo.trim(),
          sampling_date: manual.value.samplingDate || null,
          report_date: manual.value.testDate || null,
          packaging_spec: manual.value.packagingSpec.trim() || null,
          representative_quantity: manual.value.repQuantity.trim() || null,
          manufacturer: manual.value.manufacturer.trim() || null,
          result: result
        })
      })
    }
    alert('保存成功')
    manual.value = {
      drugId: '', batch: '', reportNo: '', samplingDate: '', testDate: new Date().toISOString().slice(0, 10),
      packagingSpec: '', repQuantity: '', manufacturer: '',
      items: [{ itemId: '', result: '', unit: '', lo: '', hi: '' }]
    }
    manualItemOptions.value = []
    await loadData()
  } catch { alert('保存失败') }
  manualSaving.value = false
}

onMounted(async () => {
  await withPageLoading(async () => {
    setLoadingProgress(12)
    await loadImports()
    if (canManageData.value) await loadTrendRequests()
    setLoadingProgress(30)
    const [drugRes, catRes] = await Promise.all([
      authFetch('/api/drugs'),
      authFetch('/api/drug-categories')
    ])
    if (drugRes.success) { drugs.value = drugRes.data; manualDrugs.value = drugRes.data }
    if (catRes.success) categories.value = catRes.data
    years.value = Array.from({length: 10}, (_, i) => String(2020 + i))
    setLoadingProgress(55)
    await loadData()
  }, '正在加载数据')
})

async function loadImports() {
  const data = await authFetch('/api/data/imports')
  if (data.success) imports.value = data.data
}

async function loadTrendRequests() {
  if (!canManageData.value) return
  try {
    const res = await fetchTrendAnalysisRequests('pending')
    if (res.success) {
      trendRequests.value = res.data || []
      window.dispatchEvent(new Event('notifications:refresh'))
    }
  } catch {}
}

function formatRequestRange(r) {
  if (r.date_from && r.date_to) return `${r.date_from} ~ ${r.date_to}`
  if (r.date_from) return `${r.date_from} 起`
  if (r.date_to) return `截至 ${r.date_to}`
  return '全部日期'
}

function goAnalyzeRequest(r) {
  const query = { drugId: String(r.drug_id), drug: r.drug_name || '' }
  if (r.drug_spec) query.spec = r.drug_spec
  if (r.date_from) query.dateFrom = r.date_from
  if (r.date_to) query.dateTo = r.date_to
  router.push({ path: '/trend-detail', query })
}

async function completeTrendRequest(r) {
  if (!confirm(`确定将「${r.drug_name || ''}」的趋势分析申请标记为已处理吗？`)) return
  try {
    const res = await approveTrendAnalysisRequest(r.id)
    if (res.success) await loadTrendRequests()
    else alert(res.message || '操作失败')
  } catch { alert('操作失败') }
}

async function rejectTrendRequest(r) {
  const remark = prompt(`确定拒绝「${r.drug_name || ''}」的趋势分析申请吗？可填写原因：`, '')
  if (remark === null) return
  try {
    const res = await rejectTrendAnalysisRequest(r.id, remark)
    if (res.success) await loadTrendRequests()
    else alert(res.message || '操作失败')
  } catch { alert('操作失败') }
}

async function clearImports() {
  if (!confirm('确定清除所有导入历史记录？')) return
  try {
    const r = await authFetch('/api/data/imports', { method: 'DELETE' })
    if (r.success) { imports.value = []; alert(r.message) }
    else alert(r.message || '清除失败')
  } catch { alert('清除失败') }
}

async function loadData() {
  return withPageLoading(async () => {
    currentPage.value = 1
    setLoadingProgress(20)
    const params = new URLSearchParams()
    if (filterDrugId.value) params.set('drugId', filterDrugId.value)
    if (filterTestItemId.value) params.set('testItemId', filterTestItemId.value)
    if (filterYear.value) params.set('year', filterYear.value)
    setLoadingProgress(45)
    const d = await authFetch(`/api/test-data/manage?${params}`)
    setLoadingProgress(88)
    if (d.success) {
      if (filterCategory.value && !filterDrugId.value) {
        const catDrugIds = new Set(drugs.value.filter(d => d.category === filterCategory.value).map(d => d.id))
        dataList.value = d.data.filter(r => catDrugIds.has(r.drug_id))
      } else {
        dataList.value = d.data
      }
    }
  }, '正在加载检验数据')
}

function autoSelectFile(sf) {
  const name = sf.file.name.replace(/\.(xlsx|xls|csv)$/i, '')
  const parts = name.split(/[-_─—]+/).map(s => s.trim()).filter(Boolean)
  if (parts.length < 2) return
  const catName = parts[0]
  const drugName = parts[1]
  if (!catName || !drugName) return
  const cat = categories.value.find(c => c.name === catName)
  if (!cat) return
  sf.category = cat.name

  // 文件名格式：分类-品名-规格-日期，中间部分组合成规格（如 SH-E50、ZW-HPMC-2910）
  const middle = parts.slice(2)
  let specCandidate = ''
  if (middle.length >= 2 && /^\d{8}$/.test(middle[middle.length - 1])) {
    specCandidate = middle.slice(0, -1).join('-')
  } else if (middle.length === 1 && !/^\d{8}$/.test(middle[0])) {
    specCandidate = middle[0]
  }

  const candidates = drugs.value.filter(d => d.category === sf.category && d.name === drugName)
  // 优先按“品名+规格”精确匹配，避免同名不同规格（或重复品种）时选错
  const exact = specCandidate
    ? candidates.find(d => (d.spec || '').trim().toLowerCase() === specCandidate.toLowerCase())
    : null
  // 没有规格信息时，仅在同名品种唯一的情况下自动选择，否则留给用户手动选择
  const matched = exact || (candidates.length === 1 ? candidates[0] : null)
  if (matched) sf.drugId = String(matched.id)
}

function handleDrop(e) {
  const files = Array.from(e.dataTransfer.files).filter(f => /\.(xlsx|xls|csv)$/i.test(f.name))
  if (files.length === 0) { alert('请选择 Excel 或 CSV 文件'); return }
  for (const f of files) {
    if (!selectedFiles.value.find(sf => sf.file.name === f.name && sf.file.size === f.size)) {
      const sf = { file: f, drugId: '', category: '', progress: 0, status: '', processing: false }
      selectedFiles.value.push(sf)
      autoSelectFile(sf)
    }
  }
}

function handleFileSelect(e) {
  const files = Array.from(e.target.files).filter(f => /\.(xlsx|xls|csv)$/i.test(f.name))
  if (files.length === 0) { alert('请选择 Excel 或 CSV 文件'); return }
  for (const f of files) {
    if (!selectedFiles.value.find(sf => sf.file.name === f.name && sf.file.size === f.size)) {
      const sf = { file: f, drugId: '', category: '', progress: 0, status: '', processing: false }
      selectedFiles.value.push(sf)
      autoSelectFile(sf)
    }
  }
  e.target.value = ''
}

function removeFile(idx) {
  selectedFiles.value.splice(idx, 1)
}

function clearFiles() {
  selectedFiles.value = []
  importResultMsg.value = ''
}

function newProgressId() {
  try {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID()
  } catch {}
  return `task-${Date.now()}-${Math.random().toString(16).slice(2)}`
}

async function handleImport() {
  const valid = selectedFiles.value.filter(sf => sf.drugId)
  if (valid.length === 0) { alert('请为至少一个文件选择品种'); return }
  importing.value = true; importResultMsg.value = ''
  let successCount = 0; let failCount = 0; const details = []
  for (const sf of valid) {
    const fd = new FormData()
    const importId = newProgressId()
    fd.append('file', sf.file)
    fd.append('drugId', sf.drugId)
    fd.append('importId', importId)
    sf.progress = 0
    sf.processing = false
    sf.status = 'uploading'

    // 轮询服务端真实处理进度（上传阶段占整体 0-10%，处理阶段占 10-99%）
    let pollTimer = null
    let polling = false
    const pollProgress = async () => {
      if (polling) return
      polling = true
      try {
        const p = await authFetch(`/api/data/import-progress/${encodeURIComponent(importId)}`)
        const info = p && p.success ? p.data : null
        if (info && info.phase === 'processing') {
          sf.processing = true
          const serverPct = Math.max(0, Math.min(100, Number(info.percent) || 0))
          sf.progress = Math.max(sf.progress, Math.min(99, Math.round(10 + serverPct * 0.9)))
        }
      } catch {}
      polling = false
    }
    pollTimer = setInterval(pollProgress, 350)
    pollProgress()

    try {
      const d = await authUpload('/api/data/import', fd, (p) => {
        sf.progress = Math.max(sf.progress, Math.round(p * 0.1))
        if (p >= 100) sf.processing = true
      })
      sf.processing = false
      if (d.success) {
        sf.status = 'done'
        sf.progress = 100
        successCount++; details.push(`${sf.file.name}: ${d.message}`)
        if (d.errors && d.errors.length) {
          for (const e of d.errors) details.push(`  └─ ${e}`)
        }
      } else {
        sf.status = 'error'
        failCount++; details.push(`${sf.file.name}: ${d.message}`)
      }
    } catch {
      sf.processing = false
      sf.status = 'error'
      failCount++; details.push(`${sf.file.name}: 导入失败（网络/服务异常）`)
    } finally {
      if (pollTimer) clearInterval(pollTimer)
    }
  }
  importResultMsg.value = `成功 ${successCount} 个文件，失败 ${failCount} 个文件`
  importResultOk.value = failCount === 0
  importResultDetails.value = details
  importing.value = false
  if (successCount > 0) {
    // 稍作停留，让用户看到每个文件的完成状态与进度条
    await new Promise(r => setTimeout(r, 1000))
    const message = importResultMsg.value
    clearFiles()
    importResultMsg.value = message
    await loadImports()
    await loadData()
  }
}

function openEdit(row) {
  editForm.value = {
    id: row.id, batch_number: row.batch_number || '',
    report_number: row.report_number || '',
    sampling_date: row.sampling_date ? row.sampling_date.slice(0, 10) : '',
    report_date: row.report_date ? row.report_date.slice(0, 10) : (row.test_date ? row.test_date.slice(0, 10) : ''),
    packaging_spec: row.packaging_spec || '',
    representative_quantity: row.representative_quantity || '',
    manufacturer: row.manufacturer || '',
    result: row.result || '', unit: row.unit || '',
    tester: row.tester || '',
    oot: row.oot != null ? row.oot : 0, status: row.status || 'pass'
  }
  showEdit.value = true
}

async function handleEditSave() {
  saving.value = true
  try {
    const body = { ...editForm.value }
    // 百分比值存储时除以100（显示值15 → 存储值0.15）
    if (body.unit === '%' && !isNaN(parseFloat(body.result))) {
      body.result = String(parseFloat((parseFloat(body.result) / 100).toFixed(10)))
    }
    delete body.unit
    // oot 转为整数
    body.oot = body.oot ? 1 : 0
    // 未携带的字段交给后端保留原值，避免误清空；用户主动清空则存 null
    for (const key of ['sampling_date', 'report_date', 'packaging_spec', 'representative_quantity', 'manufacturer']) {
      if (body[key] === undefined) delete body[key]
      else if (body[key] === '') body[key] = null
    }
    const d = await authFetch(`/api/test-data/${body.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    })
    if (d.success) { showEdit.value = false; await loadData() }
    else alert(d.message)
  } catch { alert('保存失败') }
  saving.value = false
}

async function handleDelete(row) {
  if (!confirm(`确定要删除批号「${row.batch_number}」的这条数据吗？`)) return
  try {
    const d = await authFetch(`/api/test-data/${row.id}`, { method: 'DELETE' })
    if (d.success) await loadData()
    else alert(d.message)
  } catch { alert('删除失败') }
}

async function handleBatchDelete() {
  if (selectedIds.value.size === 0) return
  if (!confirm(`确定要删除所选 ${selectedIds.value.size} 条数据吗？`)) return
  let success = 0; let fail = 0
  for (const id of selectedIds.value) {
    try {
      const d = await authFetch(`/api/test-data/${id}`, { method: 'DELETE' })
      if (d.success) success++; else fail++
    } catch { fail++ }
  }
  selectedIds.value = new Set()
  await loadData()
  alert(`删除完成：成功 ${success} 条，失败 ${fail} 条`)
}

async function validateData() {
  validating.value = true
  validateProgress.value = 0
  resultMsg.value = ''
  const validationId = newProgressId()

  // 轮询服务端真实校验进度
  let pollTimer = null
  let polling = false
  const pollProgress = async () => {
    if (polling) return
    polling = true
    try {
      const p = await authFetch(`/api/test-data/validate-progress/${encodeURIComponent(validationId)}`)
      const info = p && p.success ? p.data : null
      if (info) {
        const pct = Math.max(0, Math.min(100, Number(info.percent) || 0))
        validateProgress.value = Math.max(validateProgress.value, pct)
      }
    } catch {}
    polling = false
  }
  pollTimer = setInterval(pollProgress, 350)
  pollProgress()

  try {
    const body = { validationId }
    if (filterDrugId.value) body.drugId = filterDrugId.value
    if (filterTestItemId.value) body.testItemId = filterTestItemId.value
    if (filterYear.value) body.year = filterYear.value
    const r = await authFetch('/api/test-data/validate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    })
    if (pollTimer) clearInterval(pollTimer)
    validateProgress.value = 100
    // 进度完成后停留 1 秒，再显示校验结果
    await new Promise(resolve => setTimeout(resolve, 1000))
    resultMsg.value = r.message
    resultOk.value = r.success
    if (r.success) await loadData()
  } catch {
    if (pollTimer) clearInterval(pollTimer)
    validateProgress.value = 100
    await new Promise(resolve => setTimeout(resolve, 1000))
    resultMsg.value = '校验失败'
    resultOk.value = false
  }
  validating.value = false
}

async function exportData() {
  if (!filterDrugId.value) { alert('请先选择品种'); return }
  exporting.value = true
  try {
    const { blob, fileName } = await authDownload(`/api/test-data/export?drugId=${filterDrugId.value}`)
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = fileName
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  } catch (e) {
    alert('导出失败: ' + (e.message || '未知错误'))
  }
  exporting.value = false
}

function openLedger() {
  if (!filterDrugId.value) { alert('请先选择品种，再查看检验台账'); return }
  const d = drugs.value.find(x => String(x.id) === String(filterDrugId.value))
  ledgerModal.value = {
    show: true,
    drugId: filterDrugId.value,
    drugName: d?.name || '',
    drugSpec: d?.spec || ''
  }
}
</script>

<style scoped>
.layout { display: flex; }
* { margin: 0; padding: 0; box-sizing: border-box; }
.main-content { margin-left: 240px; flex: 1; min-height: 100vh; background: #f5f7fa; color: #37474f; }
.content { padding: 25px 30px; }
.page-header { display: flex; align-items: flex-start; gap: 16px; margin-bottom: 20px; }
.back-btn { padding: 8px 16px; border: 1px solid #e0e0e0; border-radius: 8px; background: white; color: #546e7a; font-size: 13px; cursor: pointer; }
.back-btn:hover { background: #f5f5f5; color: #1a237e; }
.page-title { font-size: 20px; font-weight: 700; color: #1a237e; margin-bottom: 5px; }
.page-subtitle { color: #90a4ae; font-size: 13px; margin-bottom: 0; }
.format-card { background: white; border-radius: 14px; box-shadow: 0 4px 15px rgba(0,0,0,0.05); padding: 20px; margin-bottom: 20px; }
.format-card h3 { font-size: 15px; color: #1a237e; margin-bottom: 12px; }
.table-preview { overflow-x: auto; margin-bottom: 8px; }
.table-preview table { font-size: 12px; width: 100%; }
.table-preview th { background: #f5f7fa; padding: 6px 10px; text-align: center; font-size: 11px; color: #78909c; }
.table-preview td { padding: 6px 10px; text-align: center; border-bottom: 1px solid #f0f0f0; font-size: 12px; }
.format-card p { font-size: 12px; color: #90a4ae; }
.upload-card { background: white; border-radius: 16px; box-shadow: 0 4px 15px rgba(0,0,0,0.05); padding: 24px; margin-bottom: 20px; }
.upload-area { border: 2px dashed #b0bec5; border-radius: 12px; padding: 40px; text-align: center; cursor: pointer; transition: all 0.3s; }
.upload-area:hover { border-color: #1a237e; background: #f5f7ff; }
.upload-area i { font-size: 48px; color: #1a237e; margin-bottom: 12px; }
.upload-area h3 { font-size: 15px; color: #37474f; margin-bottom: 6px; }
.upload-area p { font-size: 12px; color: #90a4ae; }
.upload-form { margin-top: 16px; padding: 16px; background: #f5f7fa; border-radius: 12px; }
.form-row { display: flex; gap: 16px; margin-bottom: 12px; }
.form-group { flex: 1; }
.form-group label { display: block; font-size: 12px; color: #78909c; font-weight: 600; margin-bottom: 4px; }
.form-group select, .form-group input { width: 100%; padding: 8px 12px; border: 1px solid #e0e0e0; border-radius: 8px; font-size: 13px; outline: none; }
.upload-actions { display: flex; gap: 10px; justify-content: flex-end; }
.btn-cancel, .btn-save { padding: 8px 20px; border-radius: 8px; font-size: 13px; font-weight: 600; cursor: pointer; border: none; }
.btn-cancel { border: 1px solid #e0e0e0; background: white; }
.btn-save { background: linear-gradient(135deg, #1a237e, #3949ab); color: white; }
.btn-save:disabled { opacity: 0.7; }
.result-msg { padding: 12px 18px; border-radius: 10px; font-size: 13px; font-weight: 600; margin-bottom: 0; }
.result-msg.success { background: #e8f5e9; color: #2e7d32; border-radius: 10px 10px 0 0; }
.result-msg.error { background: #ffebee; color: #c62828; border-radius: 10px 10px 0 0; }
.validate-progress { background: #fff8e1; border: 1px solid #ffe0b2; border-radius: 10px; padding: 12px 18px; margin-bottom: 20px; }
.validate-progress-head { display: flex; align-items: center; justify-content: space-between; font-size: 13px; font-weight: 600; color: #ef6c00; margin-bottom: 8px; }
.validate-progress-track { height: 8px; background: #fbe9c9; border-radius: 999px; overflow: hidden; }
.validate-progress-fill { height: 100%; background: linear-gradient(90deg, #ffb74d, #ef6c00); border-radius: 999px; transition: width .2s ease; }
.result-details { padding: 12px 18px; font-size: 12px; margin-bottom: 20px; border-radius: 0 0 10px 10px; }
.result-details.success { background: #e8f5e9; }
.result-details.error { background: #ffebee; }
.result-details .file-line { color: #37474f; font-weight: 600; padding: 2px 0; }
.result-details .detail-line { color: #546e7a; padding: 1px 0 1px 16px; font-family: monospace; white-space: pre-wrap; word-break: break-all; }

.manual-card { background: white; border-radius: 16px; box-shadow: 0 4px 15px rgba(0,0,0,0.05); padding: 20px; margin-bottom: 20px; }
.manual-card .form-row { display: flex; gap: 14px; margin-bottom: 16px; flex-wrap: wrap; }
.manual-card .form-group { display: flex; flex-direction: column; gap: 4px; min-width: 140px; flex: 1; }
.manual-card .form-group label { font-size: 12px; color: #78909c; font-weight: 600; }
.manual-card .form-group select, .manual-card .form-group input { padding: 8px 12px; border: 1px solid #e0e0e0; border-radius: 8px; font-size: 13px; outline: none; }
.manual-items { border-top: 1px solid #f0f0f0; padding-top: 14px; margin-bottom: 14px; }
.manual-item { display: flex; gap: 10px; align-items: flex-end; margin-bottom: 10px; }
.manual-item .form-group { flex: 1; }
.manual-item .form-group select { width: 100%; }
.item-remove { background: none; border: none; color: #c62828; font-size: 22px; cursor: pointer; padding: 0 4px 8px; }
.manual-actions { display: flex; gap: 12px; align-items: center; }

.file-list { border-top: 1px solid #e0e0e0; padding-top: 12px; margin-bottom: 14px; }
.file-item { display: flex; align-items: center; gap: 12px; padding: 10px 12px; background: white; border: 1px solid #e8e8e8; border-radius: 10px; margin-bottom: 8px; }
.file-info { display: flex; align-items: center; gap: 8px; flex: 1; min-width: 0; }
.file-info i { font-size: 20px; color: #1a237e; }
.file-name { font-size: 13px; font-weight: 600; color: #37474f; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; flex: 0 1 auto; min-width: 0; }
.file-size { font-size: 11px; color: #90a4ae; white-space: nowrap; }
.file-progress { display: flex; align-items: center; gap: 8px; flex: 1 1 180px; min-width: 110px; margin-left: 6px; }
.file-progress-track { flex: 1; height: 8px; background: #eceff1; border-radius: 999px; overflow: hidden; }
.file-progress-fill { height: 100%; width: 0; border-radius: 999px; background: linear-gradient(90deg, #42a5f5, #1e88e5); transition: width .2s ease; }
.file-progress-fill.done { background: linear-gradient(90deg, #66bb6a, #43a047); }
.file-progress-fill.error { background: linear-gradient(90deg, #ef5350, #c62828); }
.file-progress-fill.processing { background-color: #1e88e5; background-image: linear-gradient(45deg, rgba(255,255,255,.3) 25%, transparent 25%, transparent 50%, rgba(255,255,255,.3) 50%, rgba(255,255,255,.3) 75%, transparent 75%, transparent); background-size: 16px 16px; animation: progress-stripes .8s linear infinite; }
@keyframes progress-stripes { from { background-position: 0 0; } to { background-position: 16px 0; } }
.file-progress-text { font-size: 11px; color: #78909c; white-space: nowrap; min-width: 36px; text-align: right; }
.file-progress-text.done { color: #2e7d32; }
.file-progress-text.error { color: #c62828; }
.file-cat-select { width: 130px; padding: 6px 10px; border: 1px solid #e0e0e0; border-radius: 8px; font-size: 12px; outline: none; flex-shrink: 0; }
.file-drug-select { width: 200px; padding: 6px 10px; border: 1px solid #e0e0e0; border-radius: 8px; font-size: 12px; outline: none; flex-shrink: 0; }
.file-remove { background: none; border: none; color: #c62828; font-size: 16px; cursor: pointer; padding: 4px 8px; border-radius: 6px; flex-shrink: 0; }
.file-remove:hover { background: #ffebee; }

.divider { text-align: center; margin: 30px 0 20px; }
.divider span { background: #f5f7fa; padding: 0 16px; color: #1a237e; font-size: 16px; font-weight: 700; position: relative; }

.search-bar { background: white; border-radius: 14px; padding: 14px 20px; box-shadow: 0 4px 15px rgba(0,0,0,0.05); margin-bottom: 20px; display: flex; gap: 16px; align-items: flex-end; }
.search-group { display: flex; flex-direction: column; gap: 4px; }
.search-group label { font-size: 12px; color: #78909c; font-weight: 600; }
.search-group select, .search-group input { padding: 8px 12px; border: 1px solid #e0e0e0; border-radius: 8px; font-size: 13px; min-width: 140px; outline: none; }
.tool-btn { padding: 8px 18px; border: 1px solid #e0e0e0; border-radius: 8px; background: white; font-size: 13px; cursor: pointer; font-weight: 600; }
.tool-btn:hover { border-color: #1a237e; color: #1a237e; }
.validate-btn { background: #fff3e0; border-color: #ffb74d; color: #ef6c00; }
.validate-btn:hover { background: #ffe0b2; }
.export-btn { background: #e8f5e9; border-color: #81c784; color: #2e7d32; }
.export-btn:hover { background: #c8e6c9; }
.export-btn:disabled { opacity: 0.5; cursor: not-allowed; }
.ledger-btn { background: #e3f2fd; border-color: #90caf9; color: #1565c0; }
.ledger-btn:hover { background: #bbdefb; }
.ledger-btn:disabled { opacity: 0.5; cursor: not-allowed; }

.table-card { background: white; border-radius: 16px; box-shadow: 0 4px 15px rgba(0,0,0,0.05); overflow: hidden; }
.table-header { padding: 18px 24px; border-bottom: 1px solid #f0f0f0; display: flex; justify-content: space-between; align-items: center; }
.table-header h3 { font-size: 16px; color: var(--header-color, #1a237e); }
.clear-btn { padding: 6px 14px; border: 1px solid #e0e0e0; border-radius: 8px; background: white; color: #c62828; font-size: 12px; cursor: pointer; display: flex; align-items: center; gap: 5px; }
.clear-btn:hover { background: #ffebee; border-color: #c62828; }
.import-table-wrap { max-height: 390px; overflow-y: auto; }
.page-size { display: flex; align-items: center; gap: 6px; font-size: 12px; color: #78909c; }
.page-size select { padding: 4px 8px; border: 1px solid #e0e0e0; border-radius: 6px; font-size: 12px; outline: none; }

.pagination { padding: 14px 24px; display: flex; justify-content: space-between; align-items: center; border-top: 1px solid #f0f0f0; }
.pagination-left { display: flex; align-items: center; }
.pagination-right { display: flex; gap: 6px; }
.pagination-right span { padding: 5px 10px; border-radius: 6px; font-size: 12px; cursor: pointer; border: 1px solid #e0e0e0; color: #546e7a; }
.pagination-right span.active { background: #1a237e; color: white; border-color: #1a237e; }
.pagination-right span.disabled { opacity: 0.4; cursor: not-allowed; }
.batch-inline { display: flex; align-items: center; gap: 10px; font-size: 13px; color: #37474f; }
.pagination span { padding: 5px 10px; border-radius: 6px; font-size: 12px; cursor: pointer; border: 1px solid #e0e0e0; color: #546e7a; }
.pagination span.active { background: #1a237e; color: white; border-color: #1a237e; }
.pagination span.disabled { opacity: 0.4; cursor: not-allowed; }
.jump-wrap { display: inline-flex; align-items: center; gap: 4px; border: none !important; padding: 0 !important; }
.jump-input { width: 48px; padding: 4px 6px; border: 1px solid #e0e0e0; border-radius: 4px; font-size: 12px; text-align: center; outline: none; }
.jump-input:focus { border-color: #1a237e; }
.jump-btn { padding: 4px 8px; border: 1px solid #1a237e; border-radius: 4px; background: #1a237e; color: white; font-size: 11px; cursor: pointer; }
table { width: 100%; border-collapse: collapse; }
th { background: #f8f9fa; padding: 12px 14px; text-align: left; font-size: 12px; color: #78909c; font-weight: 600; }
td { padding: 12px 14px; font-size: 13px; border-bottom: 1px solid #f5f5f5; }
tr:hover { background: #fafafa; }
tr.row-selected { background: #e8eaf6; }
table input[type="checkbox"] { width: 16px; height: 16px; cursor: pointer; accent-color: #1a237e; }
.status-badge { padding: 2px 10px; border-radius: 12px; font-size: 11px; font-weight: 600; }
.status-badge.pass { background: #e8f5e9; color: #2e7d32; }
.status-badge.warn { background: #fff3e0; color: #ef6c00; }
.status-badge.fail { background: #ffebee; color: #c62828; }
.action-link { background: none; border: none; cursor: pointer; padding: 4px 8px; color: #1565c0; font-size: 14px; }
.action-link.danger { color: #c62828; }
.oot-badge { display:inline-block;padding:2px 8px;border-radius:10px;font-size:11px;font-weight:700;background:#fff3e0;color:#ef6c00;border:1px solid #ffcc80; }
.oot-none { color:#cfd8dc; }

.modal-overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.4); display: flex; align-items: center; justify-content: center; z-index: 200; }
.modal { background: white; border-radius: 16px; width: 520px; box-shadow: 0 20px 60px rgba(0,0,0,0.2); }
.modal-header { padding: 20px 24px; border-bottom: 1px solid #f0f0f0; display: flex; justify-content: space-between; align-items: center; }
.modal-header h3 { font-size: 16px; color: #1a237e; }
.modal-header i { cursor: pointer; color: #90a4ae; font-size: 18px; }
.modal-body { padding: 20px 24px; }
.modal-footer { padding: 16px 24px; border-top: 1px solid #f0f0f0; display: flex; justify-content: flex-end; gap: 10px; }
</style>
