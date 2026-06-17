<template>
  <div class="layout">
    <Sidebar />
    <div class="main-content">
      <TopBar breadcrumbHtml='首页 / <span>质量标准</span>' />
      <div class="content">
        <div class="page-header">
          <button class="back-btn" @click="$router.push('/drugs')"><i class="fas fa-arrow-left"></i> 返回品种管理</button>
          <div>
            <h2 class="page-title">质量标准</h2>
            <p class="page-subtitle">{{ drugName }} — 上传和查看质量标准相关文件</p>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <h3><i class="fas fa-paperclip"></i> 附件文件</h3>
            <button v-if="canManageData" class="upload-btn" @click="$refs.fileInput.click()"><i class="fas fa-cloud-upload-alt"></i> 上传文件</button>
          </div>
          <input v-if="canManageData" type="file" ref="fileInput" accept=".pdf,.doc,.docx,.jpg,.jpeg,.png" @change="handleFileSelect" style="display:none">
          <div class="card-body">

            <div class="file-list" v-if="files.length">
                <div class="file-item" v-for="f in files" :key="f.id"
                  :class="{ active: previewFile && previewFile.id === f.id }">
                  <span class="file-icon"><i :class="fileIcon(f.original_name)"></i></span>
                  <span class="file-name" @click="openPreview(f)">{{ f.original_name }}</span>
                  <span class="file-size">{{ (f.file_size / 1024).toFixed(1) }} KB</span>
                  <span class="file-date">{{ f.created_at }}</span>
                  <a class="file-action" :href="authUrl('/api/quality-standard/files/serve/' + f.id)" target="_blank" title="下载"><i class="fas fa-download"></i></a>
                  <button v-if="canManageData" class="file-action danger" @click="deleteFile(f.id)" title="删除"><i class="fas fa-trash"></i></button>
                </div>
              </div>
              <div v-else class="file-empty">暂无上传文件</div>

              <div v-if="uploading" class="upload-progress">上传中...</div>

              <div v-if="canManageData" class="drop-area" @drop.prevent="handleDrop" @dragover.prevent @click="$refs.fileInput.click()">
                <i class="fas fa-cloud-upload-alt"></i>
                <span>拖拽 PDF、Word 或图片文件到此处上传</span>
              </div>

              <div class="preview-area" v-if="previewFile && isPdf(previewFile.original_name)">
                <div class="preview-header">
                  <span><i class="fas fa-file-pdf"></i> {{ previewFile.original_name }}</span>
                  <button class="close-preview" @click="previewFile = null"><i class="fas fa-times"></i></button>
                </div>
                <iframe :src="authUrl('/api/quality-standard/files/serve/' + previewFile.id)"></iframe>
              </div>
              <div class="preview-area" v-else-if="previewFile && isImage(previewFile.original_name)">
                <div class="preview-header">
                  <span><i class="fas fa-image"></i> {{ previewFile.original_name }}</span>
                  <div class="preview-tools">
                    <button @click="zoomOut" title="缩小"><i class="fas fa-search-minus"></i></button>
                    <span class="zoom-level">{{ Math.round(zoom * 100) }}%</span>
                    <button @click="zoomIn" title="放大"><i class="fas fa-search-plus"></i></button>
                    <button @click="fitWidth" title="适应宽度"><i class="fas fa-arrows-alt-h"></i></button>
                    <button @click="fitHeight" title="适应高度"><i class="fas fa-arrows-alt-v"></i></button>
                    <button @click="zoomReset" title="重置"><i class="fas fa-expand"></i></button>
                    <button @click="previewFile = null"><i class="fas fa-times"></i></button>
                  </div>
                </div>
                <div class="image-preview"><img ref="imgRef" :src="authUrl('/api/quality-standard/files/serve/' + previewFile.id)" :style="{ transform: 'scale(' + zoom + ')' }"></div>
              </div>
              <div class="preview-area" v-else-if="previewFile && isDocx(previewFile.original_name)">
                <div class="preview-header">
                  <span><i class="fas fa-file-word"></i> {{ previewFile.original_name }}</span>
                  <button class="close-preview" @click="previewFile = null"><i class="fas fa-times"></i></button>
                </div>
                <iframe :src="authUrl('/api/quality-standard/' + drugId + '/preview/' + previewFile.id)"></iframe>
              </div>
              <div class="preview-area" v-else-if="previewFile">
                <div class="preview-header">
                  <span><i class="fas fa-file-word"></i> {{ previewFile.original_name }}</span>
                  <button class="close-preview" @click="previewFile = null"><i class="fas fa-times"></i></button>
                </div>
                <div class="word-preview">
                  <i class="fas fa-file-word"></i>
                  <p>.doc 格式暂不支持在线预览，请下载查看</p>
                  <a class="btn-save" :href="authUrl('/api/quality-standard/files/serve/' + previewFile.id)" target="_blank" style="display:inline-flex;align-items:center;gap:8px;text-decoration:none"><i class="fas fa-download"></i> 下载查看</a>
                </div>
              </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import Sidebar from '../components/Sidebar.vue'
import TopBar from '../components/TopBar.vue'
import { fetchDrugs, fetchQualityStandard, uploadQualityStandardFile, deleteQualityStandardFile } from '../utils/api.js'
import { canManage } from '../role.js'

const route = useRoute()
const drugId = route.params.id
const drugName = ref('')
const files = ref([])
const uploading = ref(false)
const fileInput = ref(null)
const previewFile = ref(null)

function authUrl(path) {
  const token = localStorage.getItem('auth_token')
  return path + (path.includes('?') ? '&' : '?') + 'token=' + encodeURIComponent(token || '')
}

const canManageData = computed(() => {
  try {
    const user = JSON.parse(localStorage.getItem('current_user'))
    return canManage(user?.role)
  } catch { return false }
})

const zoom = ref(1)
const imgRef = ref(null)
function zoomIn() { zoom.value = Math.min(zoom.value + 0.25, 5) }
function zoomOut() { zoom.value = Math.max(zoom.value - 0.25, 0.25) }
function zoomReset() { zoom.value = 1 }
function fitWidth() {
  const img = imgRef.value
  if (!img) return
  const w = img.naturalWidth, cw = img.parentElement.clientWidth
  zoom.value = Math.round(cw / w * 100) / 100
}
function fitHeight() {
  const img = imgRef.value
  if (!img) return
  const h = img.naturalHeight, ch = img.parentElement.clientHeight
  zoom.value = Math.round(ch / h * 100) / 100
}

onMounted(async () => {
  await loadDrug()
  await loadData()
})

function fileIcon(name) {
  const ext = name.split('.').pop().toLowerCase()
  if (ext === 'pdf') return 'fas fa-file-pdf pdf'
  if (['jpg', 'jpeg', 'png'].includes(ext)) return 'fas fa-file-image image'
  return 'fas fa-file-word word'
}

function isPdf(name) {
  return name.toLowerCase().endsWith('.pdf')
}
function isDocx(name) {
  return name.toLowerCase().endsWith('.docx')
}
function isImage(name) {
  const ext = name.split('.').pop().toLowerCase()
  return ['jpg', 'jpeg', 'png'].includes(ext)
}

function openPreview(f) {
  previewFile.value = previewFile.value?.id === f.id ? null : f
  zoom.value = 1
}

async function loadDrug() {
  try {
    const res = await fetchDrugs()
    if (res.success) {
      const drug = res.data.find(d => String(d.id) === drugId)
      if (drug) drugName.value = drug.name
    }
  } catch {}
}

async function loadData() {
  try {
    const res = await fetchQualityStandard(drugId)
    if (res.success) {
      files.value = res.data.files || []
    }
  } catch {}
}

function handleFileSelect(e) {
  const selected = Array.from(e.target.files)
  uploadFiles(selected)
  e.target.value = ''
}

function handleDrop(e) {
  const selected = Array.from(e.dataTransfer.files)
  uploadFiles(selected)
}

async function uploadFiles(selected) {
  if (!selected.length) return
  uploading.value = true
  for (const file of selected) {
    const fd = new FormData()
    fd.append('file', file)
    try {
      const res = await uploadQualityStandardFile(drugId, fd)
      if (res.success) await loadData()
      else alert(res.message || '上传失败')
    } catch (e) {
      alert('上传失败：网络错误或服务器未响应')
    }
  }
  uploading.value = false
}

async function deleteFile(fileId) {
  if (!confirm('确定要删除此文件吗？')) return
  try {
    const res = await deleteQualityStandardFile(fileId)
    if (res.success) {
      if (previewFile.value?.id === fileId) previewFile.value = null
      await loadData()
    }
  } catch {}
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

.card { background: white; border-radius: 16px; box-shadow: 0 4px 15px rgba(0,0,0,0.05); overflow: hidden; }
.card-header { padding: 18px 24px; border-bottom: 1px solid #f0f0f0; }
.card-header h3 { font-size: 16px; color: #1a237e; display: flex; align-items: center; gap: 8px; }
.card-body { padding: 20px 24px; }

.btn-save { padding: 9px 24px; border: none; border-radius: 8px; background: linear-gradient(135deg, #1a237e, #3949ab); color: white; font-size: 13px; font-weight: 600; cursor: pointer; }
.btn-save:disabled { opacity: 0.7; cursor: not-allowed; }

.file-section { margin-top: 24px; border-top: 1px solid #f0f0f0; padding-top: 20px; }
.file-section-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }
.file-section-header h4 { font-size: 14px; color: #37474f; display: flex; align-items: center; gap: 6px; }
.upload-btn { padding: 6px 14px; border: 1px solid #1a237e; border-radius: 8px; background: white; color: #1a237e; font-size: 12px; cursor: pointer; display: flex; align-items: center; gap: 6px; font-weight: 600; }
.upload-btn:hover { background: #e8eaf6; }

.file-list { display: flex; flex-direction: column; gap: 6px; margin-bottom: 12px; }
.file-item { display: flex; align-items: center; gap: 10px; padding: 8px 12px; border-radius: 8px; background: #fafafa; border: 1px solid #eee; cursor: pointer; transition: all 0.15s; }
.file-item:hover { background: #f0f0f0; }
.file-item.active { border-color: #1a237e; background: #e8eaf6; }
.file-icon { font-size: 18px; width: 24px; text-align: center; }
.file-icon .pdf { color: #e53935; }
.file-icon .word { color: #1565c0; }
.file-icon .image { color: #43a047; }
.file-name { flex: 1; font-size: 13px; color: #37474f; }
.file-size { font-size: 11px; color: #90a4ae; min-width: 60px; }
.file-date { font-size: 11px; color: #90a4ae; min-width: 140px; }
.file-action { background: none; border: none; padding: 4px 6px; font-size: 13px; color: #1565c0; cursor: pointer; text-decoration: none; }
.file-action.danger { color: #c62828; }
.file-empty { text-align: center; padding: 24px; color: #90a4ae; font-size: 13px; }

.drop-area { border: 2px dashed #e0e0e0; border-radius: 10px; text-align: center; padding: 20px; cursor: pointer; color: #90a4ae; font-size: 13px; transition: all 0.2s; display: flex; align-items: center; justify-content: center; gap: 8px; }
.drop-area:hover { border-color: #1a237e; background: #f5f7fa; color: #1a237e; }
.drop-area i { font-size: 18px; }

.upload-progress { text-align: center; padding: 8px; color: #1a237e; font-size: 13px; font-weight: 600; }

.preview-area { margin-top: 16px; border: 1px solid #e0e0e0; border-radius: 10px; overflow: hidden; }
.preview-header { display: flex; justify-content: space-between; align-items: center; padding: 10px 16px; background: #f5f7fa; border-bottom: 1px solid #e0e0e0; font-size: 13px; font-weight: 600; color: #37474f; }
.preview-header span { display: flex; align-items: center; gap: 8px; }
.close-preview { background: none; border: none; font-size: 16px; color: #90a4ae; cursor: pointer; }
.close-preview:hover { color: #c62828; }
.preview-area iframe { width: 100%; height: 600px; border: none; }
.preview-tools { display: flex; align-items: center; gap: 6px; }
.preview-tools button { background: none; border: 1px solid #e0e0e0; border-radius: 6px; padding: 4px 8px; cursor: pointer; font-size: 13px; color: #546e7a; }
.preview-tools button:hover { background: #e8eaf6; border-color: #1a237e; color: #1a237e; }
.zoom-level { font-size: 12px; color: #78909c; min-width: 36px; text-align: center; font-weight: 600; }
.image-preview { padding: 20px; text-align: center; overflow: auto; min-height: 200px; display: flex; align-items: flex-start; justify-content: center; }
.image-preview img { border-radius: 8px; box-shadow: 0 2px 12px rgba(0,0,0,0.1); transition: transform 0.2s; }
.word-preview { display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 60px 20px; color: #90a4ae; }
.word-preview i { font-size: 48px; color: #1565c0; }
.word-preview p { font-size: 14px; }
</style>
