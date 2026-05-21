<template>
  <div class="layout">
    <Sidebar />
    <div class="main-content">
      <TopBar breadcrumbHtml='首页 / <span>检验报告</span>' />
      <div class="content">
        <div class="page-header">
          <button class="back-btn" @click="$router.push('/dashboard')"><i class="fas fa-arrow-left"></i> 返回</button>
          <div>
            <h2 class="page-title">检验报告</h2>
            <p class="page-subtitle">上传、查看和管理 PDF 格式的检验报告书</p>
          </div>
        </div>

        <div class="upload-card" v-if="isAdmin">
          <div class="upload-area" @drop.prevent="handleDrop" @dragover.prevent @click="$refs.fileInput.click()">
            <i class="fas fa-cloud-upload-alt"></i>
            <h3>拖拽 PDF 文件到此处，或点击选择文件</h3>
            <p>支持 PDF 格式，单个文件不超过 20MB</p>
            <input type="file" ref="fileInput" accept=".pdf" @change="handleFileSelect" hidden>
          </div>
          <div class="upload-form" v-if="selectedFile">
            <div class="selected-file"><i class="fas fa-file-pdf"></i> {{ selectedFile.name }}</div>
            <div class="form-row">
              <div class="form-group">
                <label>关联品种 <span style="color:#c62828">*</span></label>
                <select v-model="uploadForm.drugId">
                  <option value="">请选择品种</option>
                  <option v-for="d in drugs" :key="d.id" :value="d.id">{{ d.name }}</option>
                </select>
              </div>
              <div class="form-group">
                <label>批号</label>
                <input type="text" v-model="uploadForm.batch" placeholder="批号（选填）">
              </div>
            </div>
            <div class="upload-actions">
              <button class="btn-cancel" @click="clearFile">取消</button>
              <button class="btn-save" @click="handleUpload" :disabled="uploading || !uploadForm.drugId"><i v-if="uploading" class="fas fa-spinner fa-spin"></i> {{ uploading ? '上传中...' : '上传' }}</button>
            </div>
          </div>
        </div>

        <div class="search-bar">
          <div class="search-group">
            <label>分类</label>
            <select v-model="reportCategory" @change="reportCategoryChanged">
              <option value="">全部分类</option>
              <option v-for="c in categories" :key="c.id" :value="c.name">{{ c.name }}</option>
            </select>
          </div>
          <div class="search-group">
            <label>品种筛选</label>
            <select v-model="searchDrug">
              <option value="">全部品种</option>
              <option v-for="d in filteredDrugs" :key="d.id" :value="d.id">{{ d.name }}</option>
            </select>
          </div>
          <div class="search-group">
            <label>关键词</label>
            <input type="text" v-model="searchText" placeholder="搜索文件名 / 批号" @keyup.enter="doSearch">
          </div>
          <button class="tool-btn" @click="doSearch"><i class="fas fa-search"></i> 查询</button>
        </div>

        <div class="table-card">
          <div class="table-header">
            <h3><i class="fas fa-file-pdf"></i> 已上传报告 <span style="font-size:13px;color:#90a4ae;font-weight:400">（共 {{ filteredList.length }} 份）</span></h3>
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
              <tr><th>文件名</th><th>关联品种</th><th>批号</th><th>文件大小</th><th>上传时间</th><th>操作</th></tr>
            </thead>
            <tbody>
              <tr v-for="r in pagedData" :key="r.id">
                <td><i class="fas fa-file-pdf" style="color:#c62828;margin-right:6px"></i>{{ r.display_name || r.filename }}</td>
                <td>{{ r.drug_name || '-' }}</td>
                <td>{{ r.batch_number || '-' }}</td>
                <td>{{ formatSize(r.file_size) }}</td>
                <td>{{ r.created_at }}</td>
                <td>
                  <button class="action-link" @click="viewReport(r)"><i class="fas fa-eye"></i></button>
                  <button v-if="canDelete" class="action-link danger" @click="handleDelete(r)"><i class="fas fa-trash"></i></button>
                </td>
              </tr>
              <tr v-if="list.length === 0">
                <td colspan="6" style="text-align:center;padding:40px;color:#90a4ae">
                </td>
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
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import Sidebar from '../components/Sidebar.vue'
import TopBar from '../components/TopBar.vue'
import { fetchReports, uploadReport, deleteReport, fetchDrugs, fetchDrugCategories } from '../utils/api.js'
import { isAdmin as checkAdmin, canManage as checkCanManage } from '../role.js'

const isAdmin = computed(() => {
  try {
    const user = JSON.parse(localStorage.getItem('current_user'))
    return checkCanManage(user?.role)
  } catch { return false }
})

const canDelete = computed(() => {
  try {
    const user = JSON.parse(localStorage.getItem('current_user'))
    return checkAdmin(user?.role)
  } catch { return false }
})

const list = ref([])
const drugs = ref([])
const categories = ref([])
const reportCategory = ref('')
const selectedFile = ref(null)
const uploading = ref(false)
const uploadForm = ref({ drugId: '', batch: '' })
const searchText = ref('')
const searchDrug = ref('')
const pageSize = ref(10)
const currentPage = ref(1)

const filteredDrugs = computed(() => {
  if (!reportCategory.value) return drugs.value
  return drugs.value.filter(d => d.category === reportCategory.value)
})

// drugId → category map
const drugCategoryMap = computed(() => {
  const map = {}
  drugs.value.forEach(d => { map[d.id] = d.category })
  return map
})

function reportCategoryChanged() { searchDrug.value = ''; currentPage.value = 1 }

const filteredList = computed(() => {
  let data = list.value
  // category filter (when no specific drug selected)
  if (reportCategory.value && !searchDrug.value) {
    const drugIdsInCat = new Set(drugs.value.filter(d => d.category === reportCategory.value).map(d => d.id))
    data = data.filter(r => drugIdsInCat.has(r.drug_id))
  }
  if (searchDrug.value) {
    data = data.filter(r => String(r.drug_id) === String(searchDrug.value))
  }
  const kw = searchText.value.trim().toLowerCase()
  if (kw) {
    data = data.filter(r =>
      (r.display_name || r.filename).toLowerCase().includes(kw) ||
      (r.batch_number || '').toLowerCase().includes(kw) ||
      (r.drug_name || '').toLowerCase().includes(kw)
    )
  }
  return data
})

const totalPages = computed(() => Math.max(1, Math.ceil(filteredList.value.length / pageSize.value)))

const pagedData = computed(() => {
  const start = (currentPage.value - 1) * pageSize.value
  return filteredList.value.slice(start, start + pageSize.value)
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
function doSearch() { currentPage.value = 1 }

onMounted(async () => {
  await loadReports()
  const [d, c] = await Promise.all([fetchDrugs(), fetchDrugCategories()])
  if (d.success) drugs.value = d.data
  if (c.success) categories.value = c.data
})

async function loadReports() {
  const res = await fetchReports()
  if (res.success) list.value = res.data
}

function formatSize(bytes) {
  if (!bytes) return '-'
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB'
  return (bytes / 1048576).toFixed(1) + ' MB'
}

function handleDrop(e) {
  const file = e.dataTransfer.files[0]
  if (file && file.type === 'application/pdf') selectedFile.value = file
  else alert('仅支持 PDF 文件')
}

function handleFileSelect(e) {
  const file = e.target.files[0]
  if (file && file.type === 'application/pdf') selectedFile.value = file
  else alert('仅支持 PDF 文件')
}

function clearFile() { selectedFile.value = null; uploadForm.value = { drugId: '', batch: '' } }

async function handleUpload() {
  if (!selectedFile.value || !uploadForm.value.drugId) return
  uploading.value = true
  const fd = new FormData()
  fd.append('file', selectedFile.value)
  fd.append('drugId', uploadForm.value.drugId)
  fd.append('batch', uploadForm.value.batch)
  try {
    const res = await uploadReport(fd)
    const data = await res.json()
    if (data.success) { alert('上传成功'); clearFile(); await loadReports() }
    else alert(data.message || '上传失败')
  } catch { alert('上传失败') }
  uploading.value = false
}

function viewReport(r) {
  window.open(`/uploads/reports/${r.filename}`, '_blank')
}

async function handleDelete(r) {
  if (!confirm(`确定要删除报告「${r.display_name || r.filename}」吗？`)) return
  const res = await deleteReport(r.id)
  if (res.success) { alert('已删除'); await loadReports() }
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

.upload-card { background: white; border-radius: 16px; box-shadow: 0 4px 15px rgba(0,0,0,0.05); padding: 24px; margin-bottom: 20px; }
.upload-area { border: 2px dashed #b0bec5; border-radius: 12px; padding: 40px; text-align: center; cursor: pointer; transition: all 0.3s; }
.upload-area:hover { border-color: #1a237e; background: #f5f7ff; }
.upload-area i { font-size: 48px; color: #1a237e; margin-bottom: 12px; }
.upload-area h3 { font-size: 15px; color: #37474f; margin-bottom: 6px; }
.upload-area p { font-size: 12px; color: #90a4ae; }

.upload-form { margin-top: 16px; padding: 16px; background: #f5f7fa; border-radius: 12px; }
.selected-file { font-size: 14px; font-weight: 600; color: #1a237e; margin-bottom: 12px; }
.form-row { display: flex; gap: 16px; margin-bottom: 12px; }
.form-group { flex: 1; display: flex; flex-direction: column; gap: 4px; }
.form-group label { font-size: 12px; color: #78909c; font-weight: 600; }
.form-group select, .form-group input { padding: 8px 12px; border: 1px solid #e0e0e0; border-radius: 8px; font-size: 13px; outline: none; }
.upload-actions { display: flex; gap: 10px; justify-content: flex-end; }
.btn-cancel, .btn-save { padding: 8px 20px; border-radius: 8px; font-size: 13px; font-weight: 600; cursor: pointer; border: none; }
.btn-cancel { border: 1px solid #e0e0e0; background: white; }
.btn-save { background: linear-gradient(135deg, #1a237e, #3949ab); color: white; }
.btn-save:disabled { opacity: 0.7; }

.search-bar { background: white; border-radius: 14px; padding: 14px 20px; box-shadow: 0 4px 15px rgba(0,0,0,0.05); margin-bottom: 20px; display: flex; gap: 16px; align-items: flex-end; }
.search-group { display: flex; flex-direction: column; gap: 4px; }
.search-group label { font-size: 12px; color: #78909c; font-weight: 600; }
.search-group select, .search-group input { padding: 8px 12px; border: 1px solid #e0e0e0; border-radius: 8px; font-size: 13px; min-width: 160px; outline: none; }

.table-card { background: white; border-radius: 16px; box-shadow: 0 4px 15px rgba(0,0,0,0.05); overflow: hidden; }
.table-header { padding: 18px 24px; border-bottom: 1px solid #f0f0f0; display: flex; justify-content: space-between; align-items: center; }
.table-header h3 { font-size: 16px; color: #1a237e; }
.page-size { display: flex; align-items: center; gap: 6px; font-size: 12px; color: #78909c; }
.page-size select { padding: 4px 8px; border: 1px solid #e0e0e0; border-radius: 6px; font-size: 12px; outline: none; }
.pagination { padding: 14px 24px; display: flex; justify-content: flex-end; gap: 6px; border-top: 1px solid #f0f0f0; }
.pagination span { padding: 5px 10px; border-radius: 6px; font-size: 12px; cursor: pointer; border: 1px solid #e0e0e0; color: #546e7a; }
.pagination span.active { background: #1a237e; color: white; border-color: #1a237e; }
.pagination span.disabled { opacity: 0.4; cursor: not-allowed; }
.tool-btn { padding: 8px 18px; border: 1px solid #e0e0e0; border-radius: 8px; background: white; font-size: 13px; cursor: pointer; font-weight: 600; display: flex; align-items: center; gap: 6px; }
.tool-btn:hover { border-color: #1a237e; color: #1a237e; }
table { width: 100%; border-collapse: collapse; }
th { background: #f8f9fa; padding: 12px 14px; text-align: left; font-size: 12px; color: #78909c; font-weight: 600; }
td { padding: 12px 14px; font-size: 13px; border-bottom: 1px solid #f5f5f5; }
tr:hover { background: #fafafa; }
.action-link { background: none; border: none; cursor: pointer; padding: 4px 8px; color: #1565c0; font-size: 14px; }
.action-link.danger { color: #c62828; }
</style>
