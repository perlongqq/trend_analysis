<template>
  <div class="layout">
    <Sidebar />
    <div class="main-content">
      <TopBar breadcrumbHtml='首页 / <span>品种管理</span>' />
      <div class="content">
        <div class="page-header">
          <button class="back-btn" @click="$router.push('/dashboard')"><i class="fas fa-arrow-left"></i> 返回</button>
          <div>
            <h2 class="page-title">品种管理</h2>
            <p class="page-subtitle">管理药品品种信息，包括名称、分类、规格、批准文号等</p>
          </div>
        </div>

        <div class="toolbar">
          <div class="filter-group">
            <label>分类</label>
            <select v-model="category" @change="loadData">
              <option value="">全部分类</option>
              <option v-for="c in categories" :key="c.id" :value="c.name">{{ c.name }}</option>
            </select>
          </div>
          <div class="filter-group">
            <label>搜索</label>
            <input type="text" v-model="keyword" placeholder="品种名称/批准文号" @keyup.enter="loadData">
          </div>
          <button class="tool-btn" @click="loadData"><i class="fas fa-search"></i> 查询</button>
          <button class="tool-btn primary" @click="openAddDialog"><i class="fas fa-plus"></i> 新增品种</button>
          <button class="tool-btn export-btn" @click="handleExport"><i class="fas fa-file-excel"></i> 导出Excel</button>
          <button class="tool-btn import-btn" @click="$refs.importInput.click()"><i class="fas fa-file-upload"></i> 导入Excel</button>
          <input type="file" ref="importInput" accept=".xlsx,.xls,.csv" @change="handleImport" hidden>
        </div>
        <div class="result-msg" v-if="importMsg" :class="importOk ? 'success' : 'error'">{{ importMsg }}</div>

        <div class="table-card">
          <div class="table-header">
            <h3><i class="fas fa-capsules"></i> 品种列表 <span style="font-size:13px;color:#90a4ae;font-weight:400">（共 {{ list.length }} 种）</span></h3>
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
              <tr>
                <th>品种名称</th>
                <th>分类</th>
                <th>类型</th>
                <th>批准文号</th>
                <th>规格</th>
                <th>生产企业</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="d in pagedData" :key="d.id">
                <td><strong>{{ d.name }}</strong></td>
                <td>{{ d.category }}</td>
                <td>{{ d.type }}</td>
                <td>{{ d.approval_number }}</td>
                <td>{{ d.spec }}</td>
                <td>{{ d.manufacturer }}</td>
                <td>
                  <button class="action-link" @click="openEditDialog(d)" title="编辑"><i class="fas fa-edit"></i></button>
                  <button class="action-link" @click="$router.push('/quality-standard/' + d.id)" title="质量标准"><i class="fas fa-book"></i></button>
                  <button class="action-link danger" @click="handleDelete(d)" title="删除"><i class="fas fa-trash"></i></button>
                </td>
              </tr>
              <tr v-if="pagedData.length === 0">
                <td colspan="7" style="text-align:center;padding:40px;color:#90a4ae">
                  <i class="fas fa-capsules" style="font-size:36px;display:block;margin-bottom:12px"></i>
                  暂无品种数据
                </td>
              </tr>
            </tbody>
          </table>
          <div class="pagination" v-if="totalPages > 1">
            <span :class="{ disabled: currentPage <= 1 }" @click="goPage(currentPage - 1)">上一页</span>
            <span v-for="p in pageNumbers" :key="p" :class="{ active: p === currentPage }" @click="p !== '...' && goPage(p)">{{ p }}</span>
            <span :class="{ disabled: currentPage >= totalPages }" @click="goPage(currentPage + 1)">下一页</span>
            <span class="jump-wrap">
              <input type="number" v-model.number="jumpPage" min="1" :max="totalPages" class="jump-input" @keyup.enter="goToPage">
              <button class="jump-btn" @click="goToPage">跳转</button>
            </span>
          </div>
        </div>

        <div class="category-card">
          <div class="category-header">
            <h3><i class="fas fa-tags"></i> 分类管理</h3>
            <div class="add-cat-row">
              <input type="text" v-model="newCatName" placeholder="输入新分类名称" @keyup.enter="addCategory">
              <button class="tool-btn primary" @click="addCategory" style="padding:7px 14px">新增</button>
            </div>
          </div>
          <div class="cat-list">
            <div class="cat-item" v-for="cat in catList" :key="cat.id">
              <template v-if="editingCatId === cat.id">
                <input type="text" v-model="editingCatName" class="cat-input">
                <button class="tool-btn" @click="saveCategory(cat.id)" style="padding:4px 10px;font-size:12px">保存</button>
                <button class="tool-btn" @click="cancelEditCategory" style="padding:4px 10px;font-size:12px">取消</button>
              </template>
              <template v-else>
                <span class="cat-name">{{ cat.name }}</span>
                <div class="cat-actions">
                  <button class="action-link" @click="editCategory(cat)"><i class="fas fa-edit"></i></button>
                  <button class="action-link danger" @click="handleDeleteCategory(cat)"><i class="fas fa-trash"></i></button>
                </div>
              </template>
            </div>
            <div v-if="catList.length === 0" style="color:#90a4ae;font-size:13px;padding:12px">暂无分类</div>
          </div>
        </div>

      </div>
    </div>
  </div>

  <div class="modal-overlay" v-if="showDialog" @click.self="closeDialog">
    <div class="modal">
      <div class="modal-header">
        <h3>{{ isEdit ? '编辑品种' : '新增品种' }}</h3>
        <i class="fas fa-times" @click="closeDialog"></i>
      </div>
      <div class="modal-body">
        <div class="form-row">
          <div class="form-group">
            <label>品种名称 <span class="required">*</span></label>
            <input type="text" v-model="form.name" placeholder="如：阿莫西林胶囊">
          </div>
          <div class="form-group">
            <label>分类</label>
            <select v-model="form.category">
              <option value="">请选择</option>
              <option v-for="c in categories" :key="c.id" :value="c.name">{{ c.name }}</option>
            </select>
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>类型</label>
            <input type="text" v-model="form.type" placeholder="如：抗生素类">
          </div>
          <div class="form-group">
            <label>批准文号</label>
            <input type="text" v-model="form.approvalNumber" placeholder="如：国药准字H20240001">
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>规格</label>
            <input type="text" v-model="form.spec" placeholder="如：0.25g">
          </div>
          <div class="form-group">
            <label>生产企业</label>
            <input type="text" v-model="form.manufacturer" placeholder="如：XX制药有限公司">
          </div>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn-cancel" @click="closeDialog">取消</button>
        <button class="btn-save" @click="handleSave" :disabled="saving">
          <i v-if="saving" class="fas fa-spinner fa-spin"></i>
          {{ saving ? '保存中...' : '保存' }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import Sidebar from '../components/Sidebar.vue'
import TopBar from '../components/TopBar.vue'
import { fetchDrugs, createDrug, updateDrug, deleteDrug, fetchDrugCategories, createCategory, updateCategory, deleteCategory } from '../utils/api.js'

const list = ref([])
const categories = ref([])
const catList = ref([])
const importMsg = ref('')
const importOk = ref(false)
const newCatName = ref('')
const editingCatId = ref(null)
const editingCatName = ref('')
const keyword = ref('')
const category = ref('')
const showDialog = ref(false)
const isEdit = ref(false)
const saving = ref(false)
const editingId = ref(null)

const form = ref({
  name: '', category: '', type: '', approvalNumber: '', spec: '', manufacturer: ''
})
const pageSize = ref(10)
const currentPage = ref(1)
const jumpPage = ref(1)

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

function goPage(p) { if (p >= 1 && p <= totalPages.value) currentPage.value = p }
function goToPage() { const p = jumpPage.value; if (p >= 1 && p <= totalPages.value) currentPage.value = p }

onMounted(async () => {
  await loadCategories()
  await loadData()
})

async function loadCategories() {
  try {
    const res = await fetchDrugCategories()
    if (res.success) { categories.value = res.data; catList.value = res.data }
  } catch {}
}

async function loadData() {
  currentPage.value = 1
  try {
    const params = {}
    if (keyword.value.trim()) params.keyword = keyword.value.trim()
    if (category.value) params.category = category.value
    const res = await fetchDrugs(params)
    if (res.success) list.value = res.data
  } catch {}
}

function resetForm() {
  form.value = { name: '', category: '', type: '', approvalNumber: '', spec: '', manufacturer: '' }
  editingId.value = null
}

function openAddDialog() {
  isEdit.value = false
  resetForm()
  showDialog.value = true
}

function openEditDialog(d) {
  isEdit.value = true
  editingId.value = d.id
  form.value = {
    name: d.name, category: d.category || '', type: d.type || '',
    approvalNumber: d.approval_number || '', spec: d.spec || '', manufacturer: d.manufacturer || ''
  }
  showDialog.value = true
}

function closeDialog() {
  showDialog.value = false
}

async function handleSave() {
  if (!form.value.name.trim()) { alert('请输入品种名称'); return }
  saving.value = true
  try {
    if (isEdit.value) {
      const res = await updateDrug(editingId.value, form.value)
      if (!res.success) { alert(res.message); saving.value = false; return }
    } else {
      const res = await createDrug(form.value)
      if (!res.success) { alert(res.message); saving.value = false; return }
    }
    alert(isEdit.value ? '保存成功' : '新增成功')
    closeDialog()
    await loadData()
    await loadCategories()
  } catch { alert('操作失败') }
  saving.value = false
}

async function handleDelete(d) {
  if (!confirm(`确定要删除品种「${d.name}」及其关联检验数据吗？`)) return
  try {
    const res = await deleteDrug(d.id)
    if (res.success) {
      alert('已删除')
      await loadData()
    } else {
      alert(res.message || '删除失败')
    }
  } catch {}
}

async function handleExport() {
  try {
    const res = await fetch('/api/drugs/export')
    if (!res.ok) {
      const err = await res.json().catch(() => ({}))
      return alert('导出失败: ' + (err.message || res.statusText))
    }
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = '品种数据.xlsx'
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  } catch { alert('导出失败') }
}

async function handleImport(e) {
  const file = e.target.files[0]
  if (!file) return
  const fd = new FormData()
  fd.append('file', file)
  importMsg.value = '导入中...'
  importOk.value = true
  try {
    const r = await fetch('/api/drugs/import', { method: 'POST', body: fd })
    const d = await r.json()
    if (d.success) {
      importMsg.value = d.message
      importOk.value = true
      if (d.errors && d.errors.length) {
        importMsg.value += '，部分行导入失败'
      }
      await loadData()
    } else {
      importMsg.value = d.message
      importOk.value = false
    }
  } catch {
    importMsg.value = '导入失败（网络/服务异常）'
    importOk.value = false
  }
  e.target.value = ''
}

async function addCategory() {
  if (!newCatName.value.trim()) return
  const res = await createCategory(newCatName.value.trim())
  if (res.success) { newCatName.value = ''; await loadCategories() }
  else alert(res.message)
}

function editCategory(cat) {
  editingCatId.value = cat.id
  editingCatName.value = cat.name
}

function cancelEditCategory() {
  editingCatId.value = null
  editingCatName.value = ''
}

async function saveCategory(id) {
  if (!editingCatName.value.trim()) return
  const res = await updateCategory(id, editingCatName.value.trim())
  if (res.success) { editingCatId.value = null; editingCatName.value = ''; await loadCategories() }
  else alert(res.message)
}

async function handleDeleteCategory(cat) {
  if (!confirm(`确定要删除分类「${cat.name}」吗？`)) return
  const res = await deleteCategory(cat.id)
  if (res.success) await loadCategories()
  else alert(res.message)
}
</script>

<style scoped>
.layout { display: flex; }
* { margin: 0; padding: 0; box-sizing: border-box; }
.main-content { margin-left: 240px; flex: 1; min-height: 100vh; background: #f5f7fa; color: #37474f; }
.content { padding: 25px 30px; }
.page-header { display: flex; align-items: flex-start; gap: 16px; margin-bottom: 20px; }
.back-btn { padding: 8px 16px; border: 1px solid #e0e0e0; border-radius: 8px; background: white; color: #546e7a; font-size: 13px; cursor: pointer; display: flex; align-items: center; gap: 6px; }
.back-btn:hover { background: #f5f5f5; color: #1a237e; }
.page-title { font-size: 20px; font-weight: 700; color: #1a237e; margin-bottom: 5px; }
.page-subtitle { color: #90a4ae; font-size: 13px; margin-bottom: 0; }

.toolbar {
  background: white; border-radius: 14px; padding: 16px 20px;
  box-shadow: 0 4px 15px rgba(0,0,0,0.05); margin-bottom: 20px;
  display: flex; gap: 12px; align-items: flex-end; flex-wrap: wrap;
}
.filter-group { display: flex; flex-direction: column; gap: 4px; }
.filter-group label { font-size: 12px; color: #78909c; font-weight: 600; }
.filter-group select, .filter-group input {
  padding: 8px 12px; border: 1px solid #e0e0e0; border-radius: 8px;
  font-size: 13px; min-width: 130px; outline: none;
}
.tool-btn {
  padding: 8px 18px; border: 1px solid #e0e0e0; border-radius: 8px;
  background: white; font-size: 13px; cursor: pointer; font-weight: 600;
  display: flex; align-items: center; gap: 6px;
}
.tool-btn.primary { background: linear-gradient(135deg, #1a237e, #3949ab); color: white; border: none; }
.tool-btn.export-btn { background: #e8f5e9; border-color: #81c784; color: #2e7d32; }
.tool-btn.export-btn:hover { background: #c8e6c9; }
.tool-btn.import-btn { background: #e3f2fd; border-color: #64b5f6; color: #1565c0; }
.tool-btn.import-btn:hover { background: #bbdefb; }

.result-msg { padding: 12px 18px; border-radius: 10px; font-size: 13px; font-weight: 600; margin-bottom: 20px; }
.result-msg.success { background: #e8f5e9; color: #2e7d32; }
.result-msg.error { background: #ffebee; color: #c62828; }

.table-card { background: white; border-radius: 16px; box-shadow: 0 4px 15px rgba(0,0,0,0.05); overflow: hidden; }
.table-header { padding: 18px 24px; border-bottom: 1px solid #f0f0f0; display: flex; justify-content: space-between; align-items: center; }
.table-header h3 { font-size: 16px; color: #1a237e; }
.page-size { display: flex; align-items: center; gap: 6px; font-size: 12px; color: #78909c; }
.page-size select { padding: 4px 8px; border: 1px solid #e0e0e0; border-radius: 6px; font-size: 12px; outline: none; }
.pagination { padding: 14px 24px; display: flex; justify-content: flex-end; gap: 6px; border-top: 1px solid #f0f0f0; }
.pagination span { padding: 5px 10px; border-radius: 6px; font-size: 12px; cursor: pointer; border: 1px solid #e0e0e0; color: #546e7a; }
.pagination span.active { background: #1a237e; color: white; border-color: #1a237e; }
.pagination span.disabled { opacity: 0.4; cursor: not-allowed; }
.jump-wrap { display: inline-flex; align-items: center; gap: 4px; border: none !important; padding: 0 !important; }
.jump-input { width: 48px; padding: 4px 6px; border: 1px solid #e0e0e0; border-radius: 4px; font-size: 12px; text-align: center; outline: none; }
.jump-input:focus { border-color: #1a237e; }
.jump-btn { padding: 4px 8px; border: 1px solid #1a237e; border-radius: 4px; background: #1a237e; color: white; font-size: 11px; cursor: pointer; }

.category-card { background: white; border-radius: 16px; box-shadow: 0 4px 15px rgba(0,0,0,0.05); padding: 20px; margin-top: 20px; }
.category-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px; flex-wrap: wrap; gap: 10px; }
.category-header h3 { font-size: 16px; color: #1a237e; display: flex; align-items: center; gap: 8px; }
.add-cat-row { display: flex; gap: 8px; align-items: center; }
.add-cat-row input { padding: 7px 12px; border: 1px solid #e0e0e0; border-radius: 8px; font-size: 13px; outline: none; width: 180px; }
.cat-list { display: flex; flex-wrap: wrap; gap: 8px; }
.cat-item { display: flex; align-items: center; gap: 8px; padding: 8px 14px; background: #f5f7fa; border-radius: 10px; }
.cat-name { font-size: 13px; font-weight: 600; color: #37474f; }
.cat-input { padding: 5px 10px; border: 1px solid #1a237e; border-radius: 6px; font-size: 13px; outline: none; width: 120px; }
.cat-actions { display: flex; gap: 2px; }

table { width: 100%; border-collapse: collapse; }
th { background: #f8f9fa; padding: 12px 14px; text-align: left; font-size: 12px; color: #78909c; font-weight: 600; }
td { padding: 12px 14px; font-size: 13px; border-bottom: 1px solid #f5f5f5; }
tr:hover { background: #fafafa; }

.action-link { background: none; border: none; cursor: pointer; padding: 4px 8px; color: #1565c0; font-size: 14px; }
.action-link.danger { color: #c62828; }

.modal-overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.4); display: flex; align-items: center; justify-content: center; z-index: 200; }
.modal { background: white; border-radius: 16px; width: 560px; max-height: 80vh; overflow-y: auto; box-shadow: 0 20px 60px rgba(0,0,0,0.2); }
.modal-header { padding: 20px 24px; border-bottom: 1px solid #f0f0f0; display: flex; justify-content: space-between; align-items: center; }
.modal-header h3 { font-size: 16px; color: #1a237e; }
.modal-header i { cursor: pointer; color: #90a4ae; font-size: 18px; }
.modal-body { padding: 20px 24px; }
.form-row { display: flex; gap: 16px; margin-bottom: 16px; }
.form-group { flex: 1; display: flex; flex-direction: column; gap: 5px; }
.form-group label { font-size: 12px; color: #78909c; font-weight: 600; }
.form-group .required { color: #c62828; }
.form-group input, .form-group select {
  padding: 9px 12px; border: 1px solid #e0e0e0; border-radius: 8px;
  font-size: 13px; outline: none;
}
.form-group input:focus, .form-group select:focus { border-color: #1a237e; box-shadow: 0 0 0 3px rgba(26,35,126,0.08); }
.modal-footer { padding: 16px 24px; border-top: 1px solid #f0f0f0; display: flex; justify-content: flex-end; gap: 10px; }
.btn-cancel { padding: 9px 20px; border: 1px solid #e0e0e0; border-radius: 8px; background: white; font-size: 13px; cursor: pointer; }
.btn-save { padding: 9px 20px; border: none; border-radius: 8px; background: linear-gradient(135deg, #1a237e, #3949ab); color: white; font-size: 13px; font-weight: 600; cursor: pointer; }
.btn-save:disabled { opacity: 0.7; cursor: not-allowed; }
</style>
