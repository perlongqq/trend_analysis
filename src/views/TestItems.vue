<template>
  <div class="layout">
    <Sidebar />
    <div class="main-content">
      <TopBar breadcrumbHtml='首页 / <span>检验项目管理</span>' />
      <div class="content">
        <div class="page-header">
          <button class="back-btn" @click="$router.push('/dashboard')"><i class="fas fa-arrow-left"></i> 返回</button>
          <div>
            <h2 class="page-title">检验项目管理</h2>
            <p class="page-subtitle">按品种设置检验项目名称、单位及标准范围</p>
          </div>
        </div>

        <div class="toolbar">
          <div class="filter-group">
            <label>分类</label>
            <select v-model="filterCategory" @change="filterCategoryChanged">
              <option value="">全部分类</option>
              <option v-for="c in categories" :key="c.id" :value="c.name">{{ c.name }}</option>
            </select>
          </div>
          <div class="filter-group">
            <label>选择品种</label>
            <select v-model="selectedDrugName" @change="loadData">
              <option value="">全部品种</option>
              <option v-for="n in filteredDrugNames" :key="n" :value="n">{{ n }}</option>
            </select>
          </div>
          <button class="tool-btn primary" @click="openAddDialog"><i class="fas fa-plus"></i> 新增项目</button>
        </div>

        <div class="table-card">
          <div class="table-header">
            <h3><i class="fas fa-vial"></i> 检验项目列表 <span style="font-size:13px;color:#90a4ae;font-weight:400">（共 {{ list.length }} 项）</span></h3>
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
          <table>
            <thead>
              <tr><th>品名</th><th>项目名称</th><th>单位</th><th>下限</th><th>上限</th><th>操作</th></tr>
            </thead>
            <tbody>
              <tr v-for="item in pagedData" :key="item.id">
                <td>{{ item.drug_name || '-' }}</td>
                <td><strong>{{ item.name }}</strong></td>
                <td>{{ item.unit }}</td>
                <td>{{ item.lower_limit }}</td>
                <td>{{ item.upper_limit }}</td>
                <td>
                  <button class="action-link" @click="openEditDialog(item)"><i class="fas fa-edit"></i></button>
                  <button class="action-link danger" @click="handleDelete(item)"><i class="fas fa-trash"></i></button>
                </td>
              </tr>
              <tr v-if="pagedData.length === 0">
                <td colspan="6" style="text-align:center;padding:40px;color:#90a4ae">暂未设置检验项目</td>
              </tr>
            </tbody>
          </table>
          <div class="pagination" v-if="totalPages > 1">
            <span :class="{ disabled: currentPage <= 1 }" @click="goPage(currentPage - 1)">上一页</span>
            <span v-for="p in pageNumbers" :key="p" :class="{ active: p === currentPage }" @click="p !== '...' && goPage(p)">{{ p }}</span>
            <span :class="{ disabled: currentPage >= totalPages }" @click="goPage(currentPage + 1)">下一页</span>
          </div>
        </div>
      </div>
    </div>
  </div>

  <div class="modal-overlay" v-if="showDialog" @click.self="closeDialog">
    <div class="modal">
      <div class="modal-header"><h3>{{ isEdit ? '编辑项目' : '新增项目' }}</h3><i class="fas fa-times" @click="closeDialog"></i></div>
      <div class="modal-body">
        <div class="form-row">
          <div class="form-group">
            <label>项目名称 <span class="required">*</span></label>
            <input type="text" v-model="form.name" placeholder="如：含量测定">
          </div>
          <div class="form-group">
            <label>分类</label>
            <select v-model="modalCatFilter" @change="modalCatFilterChanged">
              <option value="">全部分类</option>
              <option v-for="c in categories" :key="c.id" :value="c.name">{{ c.name }}</option>
            </select>
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>品名 <span class="required">*</span></label>
            <select v-model="form.drugId">
              <option value="">请选择品种</option>
              <option v-for="d in filteredModalDrugs" :key="d.id" :value="d.id">{{ d.name }}</option>
            </select>
          </div>
          <div class="form-group">
            <label>单位</label>
            <input type="text" v-model="form.unit" placeholder="如：%">
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>下限</label>
            <input type="text" v-model="form.lowerLimit" placeholder="如：90.0">
          </div>
          <div class="form-group">
            <label>上限</label>
            <input type="text" v-model="form.upperLimit" placeholder="如：110.0">
          </div>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn-cancel" @click="closeDialog">取消</button>
        <button class="btn-save" @click="handleSave" :disabled="saving">{{ saving ? '保存中...' : '保存' }}</button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import Sidebar from '../components/Sidebar.vue'
import TopBar from '../components/TopBar.vue'
import { fetchTestItems, createTestItem, updateTestItem, deleteTestItem, fetchDrugNames, fetchDrugs, fetchDrugCategories } from '../utils/api.js'

const list = ref([])
const drugNames = ref([])
const drugs = ref([])
const categories = ref([])
const filterCategory = ref('')
const selectedDrugName = ref('')

const filteredDrugNames = computed(() => {
  if (!filterCategory.value || !drugs.value.length) return drugNames.value
  const namesInCat = new Set(drugs.value.filter(d => d.category === filterCategory.value).map(d => d.name))
  return drugNames.value.filter(n => namesInCat.has(n))
})
const showDialog = ref(false)
const isEdit = ref(false)
const saving = ref(false)
const editingId = ref(null)
const form = ref({ name: '', drugId: '', unit: '', lowerLimit: '', upperLimit: '' })
const pageSize = ref(10)
const currentPage = ref(1)
const modalCatFilter = ref('')
const filteredModalDrugs = computed(() => {
  if (!modalCatFilter.value) return drugs.value
  return drugs.value.filter(d => d.category === modalCatFilter.value)
})

function modalCatFilterChanged() {
  form.value.drugId = ''
}

const totalPages = computed(() => Math.max(1, Math.ceil(list.value.length / pageSize.value)))

const pagedData = computed(() => {
  const start = (currentPage.value - 1) * pageSize.value
  return list.value.slice(start, start + pageSize.value)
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

onMounted(async () => {
  const [namesRes, drugsRes, catRes] = await Promise.all([
    fetchDrugNames(), fetchDrugs(), fetchDrugCategories()
  ])
  if (namesRes.success) drugNames.value = namesRes.data
  if (drugsRes.success) drugs.value = drugsRes.data
  if (catRes.success) categories.value = catRes.data
  await loadData()
})

function filterCategoryChanged() {
  selectedDrugName.value = ''
  loadData()
}

async function loadData(resetPage = true) {
  if (resetPage) currentPage.value = 1
  const params = {}
  if (selectedDrugName.value) params.drugName = selectedDrugName.value
  const res = await fetchTestItems(params)
  if (res.success) list.value = res.data
}

function openAddDialog() { isEdit.value = false; form.value = { name: '', drugId: '', unit: '', lowerLimit: '', upperLimit: '' }; editingId.value = null; showDialog.value = true }
function openEditDialog(item) {
  isEdit.value = true; editingId.value = item.id
  form.value = { name: item.name, drugId: item.drug_id || '', unit: item.unit || '', lowerLimit: item.lower_limit || '', upperLimit: item.upper_limit || '' }
  showDialog.value = true
}
function closeDialog() { showDialog.value = false }

async function handleSave() {
  if (!form.value.name.trim()) { alert('请输入项目名称'); return }
  if (!form.value.drugId) { alert('请选择所属品种'); return }
  saving.value = true
  const fn = isEdit.value ? updateTestItem(editingId.value, form.value) : createTestItem(form.value)
  const res = await fn
  if (res.success) {
    if (isEdit.value) { closeDialog(); await loadData(false) }
    else { alert('新增成功'); closeDialog(); await loadData() }
  } else alert(res.message)
  saving.value = false
}

async function handleDelete(item) {
  if (!confirm(`确定要删除项目「${item.name}」吗？`)) return
  const res = await deleteTestItem(item.id)
  if (res.success) { alert('已删除'); await loadData() }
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
.toolbar { background: white; border-radius: 14px; padding: 16px 20px; box-shadow: 0 4px 15px rgba(0,0,0,0.05); margin-bottom: 20px; display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }
.filter-group { display: flex; flex-direction: column; gap: 4px; min-width: 200px; }
.filter-group label { font-size: 12px; color: #78909c; font-weight: 600; }
.filter-group select { padding: 8px 12px; border: 1px solid #e0e0e0; border-radius: 8px; font-size: 13px; outline: none; }
.tool-btn { padding: 8px 18px; border: 1px solid #e0e0e0; border-radius: 8px; background: white; font-size: 13px; cursor: pointer; font-weight: 600; }
.tool-btn.primary { background: linear-gradient(135deg, #1a237e, #3949ab); color: white; border: none; }
.table-card { background: white; border-radius: 16px; box-shadow: 0 4px 15px rgba(0,0,0,0.05); overflow: hidden; }
.table-header { padding: 18px 24px; border-bottom: 1px solid #f0f0f0; display: flex; justify-content: space-between; align-items: center; }
.table-header h3 { font-size: 16px; color: #1a237e; }
.page-size { display: flex; align-items: center; gap: 6px; font-size: 12px; color: #78909c; }
.page-size select { padding: 4px 8px; border: 1px solid #e0e0e0; border-radius: 6px; font-size: 12px; outline: none; }
table { width: 100%; border-collapse: collapse; }
th { background: #f8f9fa; padding: 12px 14px; text-align: left; font-size: 12px; color: #78909c; font-weight: 600; }
td { padding: 12px 14px; font-size: 13px; border-bottom: 1px solid #f5f5f5; }
tr:hover { background: #fafafa; }
.action-link { background: none; border: none; cursor: pointer; padding: 4px 8px; color: #1565c0; font-size: 14px; }
.action-link.danger { color: #c62828; }
.pagination { padding: 14px 24px; display: flex; justify-content: flex-end; gap: 6px; border-top: 1px solid #f0f0f0; }
.pagination span { padding: 5px 10px; border-radius: 6px; font-size: 12px; cursor: pointer; border: 1px solid #e0e0e0; color: #546e7a; }
.pagination span.active { background: #1a237e; color: white; border-color: #1a237e; }
.pagination span.disabled { opacity: 0.4; cursor: not-allowed; }
.modal-overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.4); display: flex; align-items: center; justify-content: center; z-index: 200; }
.modal { background: white; border-radius: 16px; width: 520px; box-shadow: 0 20px 60px rgba(0,0,0,0.2); }
.modal-header { padding: 20px 24px; border-bottom: 1px solid #f0f0f0; display: flex; justify-content: space-between; align-items: center; }
.modal-header h3 { font-size: 16px; color: #1a237e; }
.modal-header i { cursor: pointer; color: #90a4ae; font-size: 18px; }
.modal-body { padding: 20px 24px; }
.form-row { display: flex; gap: 16px; margin-bottom: 16px; }
.form-group { flex: 1; display: flex; flex-direction: column; gap: 5px; }
.form-group label { font-size: 12px; color: #78909c; font-weight: 600; }
.form-group .required { color: #c62828; }
.form-group input, .form-group select { padding: 9px 12px; border: 1px solid #e0e0e0; border-radius: 8px; font-size: 13px; outline: none; }
.form-group input:focus, .form-group select:focus { border-color: #1a237e; box-shadow: 0 0 0 3px rgba(26,35,126,0.08); }
.modal-footer { padding: 16px 24px; border-top: 1px solid #f0f0f0; display: flex; justify-content: flex-end; gap: 10px; }
.btn-cancel { padding: 9px 20px; border: 1px solid #e0e0e0; border-radius: 8px; background: white; font-size: 13px; cursor: pointer; }
.btn-save { padding: 9px 20px; border: none; border-radius: 8px; background: linear-gradient(135deg, #1a237e, #3949ab); color: white; font-size: 13px; font-weight: 600; cursor: pointer; }
.btn-save:disabled { opacity: 0.7; cursor: not-allowed; }
</style>
