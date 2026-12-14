<template>
  <div class="modal-overlay" v-if="modelValue" @click.self="close">
    <div class="batch-modal">
      <div class="modal-header">
        <h3>{{ title }}</h3>
        <i class="fas fa-times" @click="close" title="关闭"></i>
      </div>
      <div class="modal-body" v-if="loading">
        <div class="modal-placeholder">加载中...</div>
      </div>
      <div class="modal-body" v-else-if="error">
        <div class="modal-placeholder error">{{ error }}</div>
      </div>
      <div class="modal-body table-scroll" v-else>
        <table class="batch-table">
          <thead>
            <tr>
              <th>批号</th><th>报告书编号</th><th>取样日期</th><th>报告日期</th>
              <th>包装规格</th><th>代表数量</th><th>生产厂家</th>
              <th v-for="item in pivot.items" :key="item">
                {{ item }}<span v-if="pivot.units[item]" class="cell-unit"> ({{ pivot.units[item] }})</span>
              </th>
            </tr>
            <tr class="limit-row">
              <th>限度</th><th v-for="n in 6" :key="n"></th>
              <td v-for="item in pivot.items" :key="item">{{ pivot.limits[item] || '-' }}</td>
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
            </tr>
            <tr v-if="pivot.rows.length === 0"><td colspan="7" class="modal-placeholder">该批次暂无数据</td></tr>
          </tbody>
        </table>
      </div>
      <div class="modal-footer">
        <button class="btn-close" @click="close">关闭</button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
import { fetchBatchData } from '../utils/api.js'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  drugId: { type: [String, Number], default: '' },
  drugName: { type: String, default: '' },
  drugSpec: { type: String, default: '' },
  batch: { type: String, default: '' }
})
const emit = defineEmits(['update:modelValue'])

const loading = ref(false)
const error = ref('')
const rows = ref([])
const resolvedName = ref('')
const resolvedSpec = ref('')

const title = computed(() => {
  const name = resolvedName.value || props.drugName
  const spec = resolvedSpec.value || props.drugSpec
  if (!name) return '批次全量数据'
  return spec ? `${name}-${spec}` : name
})

// 把同批次的检验项目扁平数据转成横向表格：基础信息 + 各项目列
const pivot = computed(() => {
  const items = [...new Set(rows.value.map(r => r.testItem))]
  const limits = {}
  const units = {}
  for (const r of rows.value) {
    if (!limits[r.testItem] && r.range) limits[r.testItem] = r.range
    if (!units[r.testItem] && r.unit) units[r.testItem] = r.unit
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
        values: {}
      })
    }
    groups.get(key).values[r.testItem] = r
  }
  return { items, limits, units, rows: [...groups.values()] }
})

function resultClass(rec) {
  if (!rec) return ''
  if (rec.statusClass === 'red') return 'cell-red'
  if (rec.statusClass === 'orange') return 'cell-orange'
  return ''
}

function close() {
  emit('update:modelValue', false)
}

async function load() {
  if (!props.batch) return
  loading.value = true
  error.value = ''
  rows.value = []
  resolvedName.value = ''
  resolvedSpec.value = ''
  try {
    const res = await fetchBatchData({
      drugId: props.drugId,
      drugName: props.drugName,
      batch: props.batch
    })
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

watch(
  () => [props.modelValue, props.batch, props.drugId, props.drugName],
  ([show, batch]) => {
    if (show && batch) load()
  },
  { immediate: true }
)
</script>

<style scoped>
.modal-overlay { position: fixed; inset: 0; background: rgba(15, 28, 51, .45); display: flex; align-items: center; justify-content: center; z-index: 300; padding: 20px; }
.batch-modal { background: white; border-radius: 16px; width: min(1400px, 96vw); max-height: 88vh; display: flex; flex-direction: column; box-shadow: 0 24px 70px rgba(0,0,0,.25); overflow: hidden; }
.modal-header { padding: 18px 24px; border-bottom: 1px solid #f0f0f0; display: flex; align-items: center; justify-content: space-between; }
.modal-header h3 { font-size: 17px; color: #1a237e; font-weight: 700; }
.modal-header i { font-size: 18px; color: #90a4ae; cursor: pointer; }
.modal-body { padding: 18px 24px; overflow: auto; flex: 1; }
.modal-body.table-scroll { padding: 0; }
.modal-placeholder { padding: 40px; text-align: center; color: #90a4ae; font-size: 13px; }
.modal-placeholder.error { color: #c62828; }
.modal-footer { padding: 14px 24px; border-top: 1px solid #f0f0f0; display: flex; justify-content: flex-end; }
.btn-close { padding: 8px 20px; border-radius: 8px; border: 1px solid #e0e0e0; background: white; color: #546e7a; font-size: 13px; font-weight: 600; cursor: pointer; }
.btn-close:hover { border-color: #1a237e; color: #1a237e; }
.batch-table { width: 100%; border-collapse: collapse; white-space: nowrap; }
.batch-table th { position: sticky; top: 0; z-index: 1; background: #f8f9fa; padding: 11px 14px; text-align: left; font-size: 12px; color: #78909c; font-weight: 600; }
.batch-table td { padding: 11px 14px; font-size: 12.5px; border-bottom: 1px solid #f5f5f5; color: #37474f; }
.batch-table tr:hover td { background: #fafafa; }
.batch-table .limit-row th, .batch-table .limit-row td { position: sticky; top: 41px; z-index: 2; background: #fff8e1; color: #8d6e00; font-weight: 600; }
.batch-table td.cell-red { color: #c62828; font-weight: 700; }
.batch-table td.cell-orange { color: #ef6c00; font-weight: 700; }
.cell-unit { font-weight: 400; color: #90a4ae; }
.cell-oot { margin-left: 6px; padding: 1px 5px; border-radius: 8px; font-size: 10px; font-weight: 700; color: #ef6c00; border: 1px solid #ffcc80; background: #fff3e0; }
</style>
