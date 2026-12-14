<template>
  <div class="modal-overlay" v-if="modelValue" @click.self="close">
    <div class="ledger-modal">
      <div class="modal-header">
        <div class="title-wrap">
          <h3>{{ title }}</h3>
          <span class="ledger-meta" v-if="!loading && !error">
            共 {{ pivot.rows.length }} 个批次 · {{ pivot.items.length }} 个检验项目<template v-if="year">（{{ year }} 年）</template>
          </span>
        </div>
        <i class="fas fa-times" @click="close" title="关闭"></i>
      </div>
      <div class="modal-body" v-if="loading">
        <div class="modal-placeholder">加载中...</div>
      </div>
      <div class="modal-body" v-else-if="error">
        <div class="modal-placeholder error">{{ error }}</div>
      </div>
      <div class="modal-body table-scroll" v-else>
        <table class="ledger-table">
          <thead>
            <tr>
              <th>批号</th><th>报告书编号</th><th>取样日期</th><th>报告日期</th>
              <th>包装规格</th><th>代表数量</th><th>生产厂家</th>
              <th v-for="item in pivot.items" :key="item">
                {{ item }}<span v-if="pivot.units[item]" class="cell-unit"> ({{ pivot.units[item] }})</span>
              </th>
              <th>厂检报告</th>
              <th>自检报告</th>
            </tr>
            <tr class="limit-row">
              <th>限度</th><th v-for="n in 6" :key="n"></th>
              <td v-for="item in pivot.items" :key="item">{{ pivot.limits[item] || '-' }}</td>
              <th></th><th></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, i) in pivot.rows" :key="i">
              <td>{{ row.batch || '-' }}</td>
              <td>{{ row.reportNumber || '-' }}</td>
              <td>{{ row.samplingDate || '-' }}</td>
              <td>{{ row.reportDate || '-' }}</td>
              <td>{{ row.packagingSpec || '-' }}</td>
              <td>{{ row.representativeQuantity || '-' }}</td>
              <td>{{ row.manufacturer || '-' }}</td>
              <td v-for="item in pivot.items" :key="item" :class="resultClass(row.values[item])">
                <template v-if="row.values[item]">
                  {{ row.values[item].result }}<span v-if="row.values[item].oot" class="cell-oot">OOT</span>
                </template>
                <template v-else>-</template>
              </td>
              <td class="report-cell">
                <template v-if="row.reports && row.reports.factory">
                  <a class="report-link" :href="authUrl('/api/reports/download/' + row.reports.factory.id)" target="_blank" :title="row.reports.factory.original_name || '查看厂检报告'">
                    <i class="fas fa-file-pdf"></i> 查看
                  </a>
                  <button v-if="canUpload" class="report-icon" @click="triggerUpload(row, 'factory')" title="重新上传厂检报告" :disabled="isUploading(row, 'factory')">
                    <i class="fas" :class="isUploading(row, 'factory') ? 'fa-spinner fa-spin' : 'fa-upload'"></i>
                  </button>
                  <button v-if="canUpload" class="report-icon danger" @click="removeReport(row, 'factory')" title="删除厂检报告">
                    <i class="fas fa-trash"></i>
                  </button>
                </template>
                <template v-else>
                  <button v-if="canUpload" class="report-upload" @click="triggerUpload(row, 'factory')" :disabled="isUploading(row, 'factory')">
                    <i class="fas" :class="isUploading(row, 'factory') ? 'fa-spinner fa-spin' : 'fa-upload'"></i>
                    {{ isUploading(row, 'factory') ? '上传中' : '上传' }}
                  </button>
                  <span v-else class="report-empty">未上传</span>
                </template>
              </td>
              <td class="report-cell">
                <template v-if="row.reports && row.reports.self">
                  <a class="report-link" :href="authUrl('/api/reports/download/' + row.reports.self.id)" target="_blank" :title="row.reports.self.original_name || '查看自检报告'">
                    <i class="fas fa-file-pdf"></i> 查看
                  </a>
                  <button v-if="canUpload" class="report-icon" @click="triggerUpload(row, 'self')" title="重新上传自检报告" :disabled="isUploading(row, 'self')">
                    <i class="fas" :class="isUploading(row, 'self') ? 'fa-spinner fa-spin' : 'fa-upload'"></i>
                  </button>
                  <button v-if="canUpload" class="report-icon danger" @click="removeReport(row, 'self')" title="删除自检报告">
                    <i class="fas fa-trash"></i>
                  </button>
                </template>
                <template v-else>
                  <button v-if="canUpload" class="report-upload" @click="triggerUpload(row, 'self')" :disabled="isUploading(row, 'self')">
                    <i class="fas" :class="isUploading(row, 'self') ? 'fa-spinner fa-spin' : 'fa-upload'"></i>
                    {{ isUploading(row, 'self') ? '上传中' : '上传' }}
                  </button>
                  <span v-else class="report-empty">未上传</span>
                </template>
              </td>
            </tr>
            <tr v-if="pivot.rows.length === 0">
              <td :colspan="9 + pivot.items.length" class="modal-placeholder">该品种暂无检验数据</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="modal-footer">
        <button v-if="canUpload" class="btn-export" @click="exportLedger" :disabled="loading || exporting || !!error">
          <i class="fas fa-file-excel"></i> {{ exporting ? '导出中...' : '导出台账' }}
        </button>
        <button class="btn-close" @click="close">关闭</button>
      </div>
      <input ref="fileInput" type="file" accept=".pdf,.jpg,.jpeg,.png" hidden @change="handleFileSelected">
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
import { fetchLedger, authDownload, uploadBatchReport, deleteReport } from '../utils/api.js'
import { canManage } from '../role.js'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  drugId: { type: [String, Number], default: '' },
  drugName: { type: String, default: '' },
  drugSpec: { type: String, default: '' },
  year: { type: [String, Number], default: '' }
})
const emit = defineEmits(['update:modelValue'])

const loading = ref(false)
const exporting = ref(false)
const error = ref('')
const rows = ref([])
const resolvedName = ref('')
const resolvedSpec = ref('')
const uploadingKey = ref('')
const pendingUpload = ref(null)
const fileInput = ref(null)

const canUpload = computed(() => {
  try {
    const user = JSON.parse(localStorage.getItem('current_user'))
    return canManage(user?.role)
  } catch { return false }
})

function authUrl(path) {
  const token = localStorage.getItem('auth_token')
  return path + (path.includes('?') ? '&' : '?') + 'token=' + encodeURIComponent(token || '')
}

const title = computed(() => {
  const name = resolvedName.value || props.drugName
  const spec = resolvedSpec.value || props.drugSpec
  if (!name) return '检验台账'
  return (spec ? `${name}-${spec}` : name) + ' 检验台账'
})

// 把扁平数据转成「一行一个批次、一列一个检验项目」的台账
const pivot = computed(() => {
  const meta = new Map()
  for (const r of rows.value) {
    if (!meta.has(r.testItem)) {
      meta.set(r.testItem, {
        id: Number.isFinite(Number(r.testItemId)) ? Number(r.testItemId) : Number.MAX_SAFE_INTEGER,
        unit: r.unit || '',
        range: r.range || ''
      })
    } else {
      const m = meta.get(r.testItem)
      if (!m.unit && r.unit) m.unit = r.unit
      if (!m.range && r.range) m.range = r.range
    }
  }
  const items = [...meta.keys()].sort((a, b) => {
    const ia = meta.get(a).id
    const ib = meta.get(b).id
    if (ia !== ib) return ia - ib
    return a.localeCompare(b)
  })
  const limits = {}
  const units = {}
  for (const item of items) {
    limits[item] = meta.get(item).range
    units[item] = meta.get(item).unit
  }

  const groups = new Map()
  for (const r of rows.value) {
    const key = JSON.stringify([
      r.batch, r.reportNumber, r.samplingDate, r.reportDate,
      r.packagingSpec, r.representativeQuantity, r.manufacturer
    ])
    if (!groups.has(key)) {
      groups.set(key, {
        batch: r.batch,
        reportNumber: r.reportNumber,
        samplingDate: r.samplingDate,
        reportDate: r.reportDate,
        packagingSpec: r.packagingSpec,
        representativeQuantity: r.representativeQuantity,
        manufacturer: r.manufacturer,
        reports: r.reports || {},
        values: {}
      })
    }
    groups.get(key).values[r.testItem] = r
  }
  // 批次按报告日期倒序，日期相同再按批号倒序
  const list = [...groups.values()].sort((a, b) => {
    const da = a.reportDate || ''
    const db = b.reportDate || ''
    if (da !== db) return db.localeCompare(da)
    return String(b.batch || '').localeCompare(String(a.batch || ''))
  })
  return { items, limits, units, rows: list }
})

function resultClass(rec) {
  if (!rec) return ''
  if (rec.statusClass === 'red') return 'cell-red'
  if (rec.statusClass === 'orange') return 'cell-orange'
  return ''
}

function reportKey(row, type) {
  return `${row.batch}||${type}`
}

function isUploading(row, type) {
  return uploadingKey.value === reportKey(row, type)
}

function triggerUpload(row, type) {
  if (!canUpload.value) return
  if (!row.batch) { alert('该行缺少批号，无法上传报告'); return }
  pendingUpload.value = { batch: row.batch, type }
  if (fileInput.value) fileInput.value.value = ''
  if (fileInput.value) fileInput.value.click()
}

async function handleFileSelected(e) {
  const file = e.target.files && e.target.files[0]
  const target = pendingUpload.value
  if (!file || !target) return
  const label = target.type === 'factory' ? '厂检报告' : '自检报告'
  uploadingKey.value = `${target.batch}||${target.type}`
  try {
    const fd = new FormData()
    fd.append('drugId', props.drugId)
    fd.append('batch', target.batch)
    fd.append('reportType', target.type)
    fd.append('file', file)
    const res = await uploadBatchReport(fd)
    if (res && res.success) {
      await load()
    } else {
      alert((res && res.message) || `${label}上传失败`)
    }
  } catch (err) {
    alert(err.message || `${label}上传失败`)
  } finally {
    uploadingKey.value = ''
    pendingUpload.value = null
    e.target.value = ''
  }
}

async function removeReport(row, type) {
  const rec = row.reports && row.reports[type]
  if (!rec) return
  const label = type === 'factory' ? '厂检报告' : '自检报告'
  if (!confirm(`确定删除批次「${row.batch}」的${label}吗？`)) return
  try {
    const res = await deleteReport(rec.id)
    if (res && res.success) await load()
    else alert((res && res.message) || '删除失败')
  } catch {
    alert('删除失败')
  }
}

function close() {
  emit('update:modelValue', false)
}

async function load() {
  if (!props.drugId) return
  loading.value = true
  error.value = ''
  rows.value = []
  resolvedName.value = ''
  resolvedSpec.value = ''
  try {
    const res = await fetchLedger({ drugId: props.drugId, year: props.year })
    if (res.success) {
      rows.value = res.data.rows || []
      resolvedName.value = res.data.drugName || ''
      resolvedSpec.value = res.data.drugSpec || ''
    } else {
      error.value = res.message || '加载失败'
    }
  } catch (e) {
    error.value = '加载失败：' + (e.message || '未知错误')
  } finally {
    loading.value = false
  }
}

async function exportLedger() {
  if (!props.drugId) return
  exporting.value = true
  try {
    const qs = new URLSearchParams({ drugId: props.drugId })
    if (props.year) qs.set('year', props.year)
    const { blob, fileName } = await authDownload('/api/test-data/export?' + qs.toString())
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = fileName
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  } catch (e) {
    alert('导出台账失败: ' + (e.message || '未知错误'))
  } finally {
    exporting.value = false
  }
}

watch(
  () => [props.modelValue, props.drugId, props.year],
  ([show, drugId]) => {
    if (show && drugId) load()
  },
  { immediate: true }
)
</script>

<style scoped>
.modal-overlay { position: fixed; inset: 0; background: rgba(15, 28, 51, .45); display: flex; align-items: center; justify-content: center; z-index: 300; padding: 20px; }
.ledger-modal { background: white; border-radius: 16px; width: min(1500px, 96vw); max-height: 88vh; display: flex; flex-direction: column; box-shadow: 0 24px 70px rgba(0,0,0,.25); overflow: hidden; }
.modal-header { padding: 18px 24px; border-bottom: 1px solid #f0f0f0; display: flex; align-items: center; justify-content: space-between; gap: 16px; }
.title-wrap { display: flex; align-items: baseline; gap: 12px; min-width: 0; }
.modal-header h3 { font-size: 17px; color: #1a237e; font-weight: 700; white-space: nowrap; }
.ledger-meta { font-size: 12px; color: #90a4ae; white-space: nowrap; }
.modal-header i { font-size: 18px; color: #90a4ae; cursor: pointer; flex-shrink: 0; }
.modal-body { padding: 18px 24px; overflow: auto; flex: 1; }
.modal-body.table-scroll { padding: 0; }
.modal-placeholder { padding: 40px; text-align: center; color: #90a4ae; font-size: 13px; }
.modal-placeholder.error { color: #c62828; }
.modal-footer { padding: 14px 24px; border-top: 1px solid #f0f0f0; display: flex; justify-content: flex-end; align-items: center; gap: 10px; }
.btn-export { padding: 8px 20px; border-radius: 8px; border: 1px solid #81c784; background: #e8f5e9; color: #2e7d32; font-size: 13px; font-weight: 600; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; }
.btn-export:hover:not(:disabled) { background: #c8e6c9; }
.btn-export:disabled { opacity: 0.6; cursor: not-allowed; }
.btn-close { padding: 8px 20px; border-radius: 8px; border: 1px solid #e0e0e0; background: white; color: #546e7a; font-size: 13px; font-weight: 600; cursor: pointer; }
.btn-close:hover { border-color: #1a237e; color: #1a237e; }
.ledger-table { width: 100%; border-collapse: collapse; white-space: nowrap; }
.ledger-table th { position: sticky; top: 0; z-index: 1; background: #f8f9fa; padding: 11px 14px; text-align: left; font-size: 12px; color: #78909c; font-weight: 600; }
.ledger-table td { padding: 11px 14px; font-size: 12.5px; border-bottom: 1px solid #f5f5f5; color: #37474f; }
.ledger-table tr:hover td { background: #fafafa; }
.ledger-table .limit-row th, .ledger-table .limit-row td { position: sticky; top: 41px; z-index: 2; background: #fff8e1; color: #8d6e00; font-weight: 600; }
.ledger-table td.cell-red { color: #c62828; font-weight: 700; }
.ledger-table td.cell-orange { color: #ef6c00; font-weight: 700; }
.cell-unit { font-weight: 400; color: #90a4ae; }
.cell-oot { margin-left: 6px; padding: 1px 5px; border-radius: 8px; font-size: 10px; font-weight: 700; color: #ef6c00; border: 1px solid #ffcc80; background: #fff3e0; }
.report-cell { white-space: nowrap; }
.report-link { color: #1565c0; text-decoration: none; font-weight: 600; display: inline-flex; align-items: center; gap: 4px; margin-right: 4px; }
.report-link:hover { text-decoration: underline; }
.report-upload { padding: 3px 9px; border-radius: 7px; border: 1px solid #90caf9; background: #e3f2fd; color: #1565c0; font-size: 11.5px; font-weight: 600; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; }
.report-upload:hover:not(:disabled) { background: #bbdefb; }
.report-upload:disabled { opacity: .65; cursor: wait; }
.report-icon { border: none; background: none; color: #78909c; cursor: pointer; padding: 2px 4px; font-size: 12px; }
.report-icon:hover { color: #1a237e; }
.report-icon.danger:hover { color: #c62828; }
.report-icon:disabled { opacity: .5; cursor: wait; }
.report-empty { color: #b0bec5; font-size: 12px; }
</style>
