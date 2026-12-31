<template>
  <div class="layout">
    <Sidebar />
    <div class="main-content">
      <TopBar breadcrumbHtml='首页 / <span>人员管理</span>' />
      <div class="content">
        <div class="page-header">
          <button class="back-btn" @click="$router.push('/dashboard')"><i class="fas fa-arrow-left"></i> 返回</button>
          <div>
            <h2 class="page-title">{{ profile.role === 'admin' ? '人员管理' : '个人资料' }}</h2>
            <p class="page-subtitle">{{ profile.role === 'admin' ? '统一管理人员信息、岗位、权限及在职状态' : '查看和修改您的个人资料' }}</p>
          </div>
        </div>

        <!-- 个人资料设置 -->
        <div class="profile-section">
          <div class="section-header">
            <h3><i class="fas fa-user-cog"></i> 个人资料设置</h3>
          </div>
          <div class="profile-body">
            <div class="profile-avatar">
              <div class="avatar-circle" @click="triggerAvatar" :style="avatarUrl ? { backgroundImage: 'url(' + avatarUrl + ')', backgroundSize: 'cover', backgroundPosition: 'center' } : {}">
                <span v-if="!avatarUrl">{{ avatarInitial }}</span>
              </div>
              <span class="avatar-edit" @click="triggerAvatar"><i class="fas fa-camera"></i> 编辑</span>
              <input type="file" ref="avatarInput" accept="image/*" @change="handleAvatarUpload" hidden>
              <span class="profile-role" :class="profile.role === 'admin' ? 'admin' : ''">{{ roleLabel(profile.role) }}</span>
            </div>
            <div class="profile-fields">
              <div class="form-row">
                <div class="form-group">
                  <label>姓名</label>
                  <input type="text" v-model="profileForm.name">
                </div>
                <div class="form-group">
                  <label>工号（登录名）</label>
                  <input type="text" :value="profile.username" disabled>
                </div>
              </div>
              <div class="form-row">
                <div class="form-group">
                  <label>部门</label>
                  <input type="text" v-model="profileForm.department" placeholder="请填写部门">
                </div>
                <div class="form-group">
                  <label>职位</label>
                  <input type="text" v-model="profileForm.position" placeholder="请填写职位">
                </div>
              </div>
              <div class="form-row">
                <div class="form-group">
                  <label>联系电话</label>
                  <input type="text" v-model="profileForm.phone" placeholder="请填写手机号">
                </div>
                <div class="form-group">
                  <label>邮箱</label>
                  <input type="email" v-model="profileForm.email" placeholder="请填写邮箱">
                </div>
              </div>
              <div class="form-row">
                <div class="form-group">
                  <label>原密码</label>
                  <input type="password" v-model="passwordForm.oldPassword" placeholder="输入原密码修改密码">
                </div>
                <div class="form-group">
                  <label>新密码</label>
                  <input type="password" v-model="passwordForm.newPassword" placeholder="输入新密码">
                </div>
              </div>
              <div class="form-actions">
                <button class="btn-save" @click="saveProfile" :disabled="profileSaving">
                  <i v-if="profileSaving" class="fas fa-spinner fa-spin"></i>
                  {{ profileSaving ? '保存中...' : '保存资料' }}
                </button>
              </div>
            </div>
          </div>
        </div>

        <div class="profile-section" style="margin-top:20px">
          <div class="section-header">
            <h3><i class="fas fa-chart-bar"></i> 显示设置</h3>
          </div>
        <div class="profile-body" style="flex-direction:column">
          <div class="pref-row">
            <div class="pref-group">
              <label>图表配色方案</label>
              <div class="theme-selector">
                <div
                  v-for="(t, key) in themeList"
                  :key="key"
                  class="theme-option"
                  :class="{ active: displayPrefs.theme === key }"
                  @click="selectTheme(key)"
                >
                  <span class="theme-swatch" :style="{ background: t.primary }"></span>
                  <span class="theme-label">{{ t.name }}</span>
                </div>
              </div>
            </div>
          </div>
          <div class="pref-row">
            <div class="pref-group" style="flex:1;align-items:flex-end">
              <button class="btn-save" @click="saveDisplayPrefs" :disabled="prefSaving">
                <i v-if="prefSaving" class="fas fa-spinner fa-spin"></i>
                {{ prefSaving ? '保存中...' : '保存显示设置' }}
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- 人员管理列表（仅管理员可见） -->
        <template v-if="canManagePersonnel">
          <div class="section-divider"></div>

          <div class="pending-banner" v-if="pendingRequests.length">
            <i class="fas fa-bell"></i>
            <span>您有 <strong>{{ pendingRequests.length }}</strong> 条待处理的账号申请（注册 / 密码重置），请及时审批</span>
          </div>

          <div class="table-card" style="margin-bottom:20px">
            <div class="table-header">
              <h3><i class="fas fa-clipboard-check"></i> 待审批申请
                <span style="font-size:13px;color:#90a4ae;font-weight:400">（共 {{ pendingRequests.length }} 条）</span>
              </h3>
              <button class="action-link" @click="loadPendingRequests" title="刷新申请列表" style="color:#1a237e"><i class="fas fa-sync-alt"></i></button>
            </div>
            <div class="table-responsive">
            <table>
              <thead>
                <tr>
                  <th>申请类型</th>
                  <th>姓名</th>
                  <th>工号</th>
                  <th>部门</th>
                  <th>职位</th>
                  <th>联系电话</th>
                  <th>邮箱</th>
                  <th>申请角色</th>
                  <th>提交时间</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="r in pendingRequests" :key="r.id">
                  <td>
                    <span class="request-badge" :class="r.type === 'register' ? 'register' : 'reset'">
                      {{ r.type === 'register' ? '注册申请' : '密码重置' }}
                    </span>
                  </td>
                  <td><strong>{{ r.real_name || r.current_real_name || '-' }}</strong></td>
                  <td>{{ r.username }}</td>
                  <td>{{ r.department || '-' }}</td>
                  <td>{{ r.position || '-' }}</td>
                  <td>{{ r.phone || '-' }}</td>
                  <td>{{ r.email || '-' }}</td>
                  <td>{{ r.role ? roleLabel(r.role) : '-' }}</td>
                  <td>{{ fmtLogTime(r.created_at) }}</td>
                  <td>
                    <button class="action-link" style="color:#2e7d32" @click="approveRequest(r)" title="通过"><i class="fas fa-check"></i></button>
                    <button class="action-link danger" @click="rejectRequest(r)" title="拒绝"><i class="fas fa-times"></i></button>
                  </td>
                </tr>
                <tr v-if="pendingRequests.length === 0">
                  <td colspan="10" style="text-align:center;padding:32px;color:#90a4ae">
                    <i class="fas fa-check-circle" style="font-size:30px;display:block;margin-bottom:10px;color:#a5d6a7"></i>
                    暂无待审批申请
                  </td>
                </tr>
              </tbody>
            </table>
            </div>
          </div>

          <div class="toolbar">
            <div class="filter-group">
              <label>部门</label>
              <select v-model="filters.department" @change="loadData">
                <option value="">全部部门</option>
                <option v-for="d in departments" :key="d" :value="d">{{ d }}</option>
              </select>
            </div>
            <div class="filter-group">
              <label>状态</label>
              <select v-model="filters.status" @change="loadData">
                <option value="">全部</option>
                <option value="1">在职</option>
                <option value="0">离职</option>
              </select>
            </div>
            <div class="filter-group">
              <label>搜索</label>
              <input type="text" v-model="filters.keyword" placeholder="姓名/工号/电话" @keyup.enter="loadData">
            </div>
            <button class="tool-btn" @click="loadData"><i class="fas fa-search"></i> 查询</button>
            <button class="tool-btn primary" @click="openAddDialog"><i class="fas fa-plus"></i> 新增人员</button>
          </div>

          <div class="table-card">
            <div class="table-header">
              <h3><i class="fas fa-users"></i> 人员列表 <span style="font-size:13px;color:#90a4ae;font-weight:400">（共 {{ list.length }} 人）</span></h3>
            </div>
            <div class="table-responsive">
            <table>
              <thead>
                <tr>
                  <th>姓名</th>
                  <th>工号</th>
                  <th>部门</th>
                  <th>职位</th>
                  <th>联系电话</th>
                  <th>邮箱</th>
                  <th>角色</th>
                  <th>状态</th>
                  <th>入职日期</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="p in list" :key="p.id">
                  <td><strong>{{ p.name }}</strong></td>
                  <td>{{ p.username }}</td>
                  <td>{{ p.department }}</td>
                  <td>{{ p.position }}</td>
                  <td>{{ p.phone }}</td>
                  <td>{{ p.email }}</td>
                  <td><span class="role-badge" :class="p.role === 'admin' ? 'admin' : ''">{{ roleLabel(p.role) }}</span></td>
                  <td><span class="status-dot" :class="p.status ? 'green' : 'red'"></span>{{ p.status ? '在职' : '离职' }}</td>
                  <td>{{ p.entry_date }}</td>
                  <td>
                    <button class="action-link" @click="openEditDialog(p)" title="编辑"><i class="fas fa-edit"></i></button>
                    <button class="action-link" style="color:#ef6c00" @click="handleResetPwd(p)" title="重置密码"><i class="fas fa-key"></i></button>
                    <button class="action-link danger" @click="handleDelete(p)" title="删除"><i class="fas fa-trash"></i></button>
                  </td>
                </tr>
                <tr v-if="list.length === 0">
                  <td colspan="10" style="text-align:center;padding:40px;color:#90a4ae">
                    <i class="fas fa-users" style="font-size:36px;display:block;margin-bottom:12px"></i>
                    暂无人员数据
                  </td>
                </tr>
              </tbody>
            </table>
            </div>
          </div>

          <div class="section-divider"></div>

          <div class="table-card">
            <div class="table-header">
              <h3><i class="fas fa-history"></i> 登录记录</h3>
            </div>
            <div class="log-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>序号</th>
                    <th>用户名</th>
                    <th>登录时间</th>
                    <th>IP地址</th>
                    <th>状态</th>
                    <th>失败原因</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(log, idx) in loginLogs" :key="log.id">
                    <td>{{ idx + 1 }}</td>
                    <td>{{ log.username }}</td>
                    <td>{{ fmtLogTime(log.login_time) }}</td>
                    <td>{{ log.ip_address }}</td>
                    <td><span class="status-dot" :class="log.success ? 'green' : 'red'"></span>{{ log.success ? '成功' : '失败' }}</td>
                    <td>{{ log.fail_reason || '-' }}</td>
                  </tr>
                  <tr v-if="loginLogs.length === 0">
                    <td colspan="6" style="text-align:center;padding:40px;color:#90a4ae">暂无登录记录</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </template>
      </div>
    </div>
  </div>

  <!-- 人员编辑弹窗 -->
  <div class="modal-overlay" v-if="showDialog" @click.self="closeDialog">
    <div class="modal">
      <div class="modal-header">
        <h3>{{ isEdit ? '编辑人员' : '新增人员' }}</h3>
        <i class="fas fa-times" @click="closeDialog"></i>
      </div>
      <div class="modal-body">
        <div class="form-row">
          <div class="form-group">
            <label>姓名 <span class="required">*</span></label>
            <input type="text" v-model="form.name" placeholder="请输入姓名">
          </div>
          <div class="form-group">
            <label>工号 <span class="required">*</span></label>
            <input type="text" v-model="form.username" placeholder="作为登录账号，唯一">
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>部门</label>
            <input type="text" v-model="form.department" placeholder="如：理化检验科">
          </div>
          <div class="form-group">
            <label>职位</label>
            <input type="text" v-model="form.position" placeholder="如：中级检验员">
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>联系电话</label>
            <input type="text" v-model="form.phone" placeholder="手机号码">
          </div>
          <div class="form-group">
            <label>邮箱</label>
            <input type="email" v-model="form.email" placeholder="邮箱地址">
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>角色</label>
            <select v-model="form.role">
              <option v-for="r in roles" :key="r.value" :value="r.value">{{ r.label }}</option>
            </select>
          </div>
          <div class="form-group">
            <label>入职日期</label>
            <input type="date" v-model="form.entryDate">
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>状态</label>
            <select v-model="form.status">
              <option :value="1">在职</option>
              <option :value="0">离职</option>
            </select>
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
import { isAdmin as checkAdmin, roleOptions, roleLabel } from '../role.js'
import { fetchPersonnel, createPersonnel, updatePersonnel, deletePersonnel, fetchDepartments, changePassword, fetchCurrentUser, resetPassword, fetchLoginLogs, fetchUserPreferences, saveUserPreferences, uploadAvatar, fetchAvatar, fetchAccountRequests, approveAccountRequest, rejectAccountRequest } from '../utils/api.js'
import { getThemes, getTheme, applyTheme } from '../theme.js'
import { formatUTCDateTime } from '../utils/useTimezone.js'

const data = ref([])
const departments = ref([])
const loading = ref(false)
const showForm = ref(false)
const showDetail = ref(false)
const detailPerson = ref(null)
const saving = ref(false)
const editingId = ref(null)
const profileSaving = ref(false)
const list = ref([])
const filters = ref({ department: '', status: '', keyword: '' })
const loginLogs = ref([])
const logTotal = ref(0)
const pendingRequests = ref([])
const showDialog = ref(false)
const isEdit = ref(false)

const roles = ref(roleOptions())

const form = ref({
  name: '', username: '', department: '', position: '',
  phone: '', email: '', role: 'user', status: 1, entryDate: ''
})

// 当前用户信息
const profile = ref({ name: '', username: '', role: '' })
const profileForm = ref({ name: '', department: '', position: '', phone: '', email: '' })
const passwordForm = ref({ oldPassword: '', newPassword: '' })

const themeList = ref(getThemes())
const displayPrefs = ref({ theme: 'default' })
const prefSaving = ref(false)
const avatarInput = ref(null)
const avatarUrl = ref('')

const isAdmin = computed(() => checkAdmin(profile.value.role))

const canManagePersonnel = computed(() => {
  try {
    const user = JSON.parse(localStorage.getItem('current_user'))
    return checkAdmin(user?.role)
  } catch { return false }
})

const avatarInitial = computed(() => {
  const name = profileForm.value.name || profile.value.real_name || profile.value.username || ''
  return name.charAt(0) || '?'
})

onMounted(async () => {
  await loadCurrentUser()
  await loadDisplayPrefs()
  await loadAvatar()
  if (isAdmin.value) {
    await loadDepartments()
    await loadData()
    await loadLoginLogs()
    await loadPendingRequests()
  }
})

function fmtLogTime(dateStr) {
  return formatUTCDateTime(dateStr)
}

async function loadLoginLogs() {
  try {
    const res = await fetchLoginLogs({ limit: 100 })
    if (res.success) {
      loginLogs.value = res.data
      logTotal.value = res.total
    }
  } catch {}
}

async function loadPendingRequests() {
  try {
    const res = await fetchAccountRequests('pending')
    if (res.success) {
      pendingRequests.value = res.data || []
      window.dispatchEvent(new Event('notifications:refresh'))
    }
  } catch {}
}

async function approveRequest(r) {
  const label = r.type === 'register'
    ? `注册申请「${r.real_name || r.username}」`
    : `密码重置申请「${r.username}」`
  if (!confirm(`确定通过${label}吗？`)) return
  try {
    const res = await approveAccountRequest(r.id)
    if (res.success) {
      alert(res.message || '已通过')
      await loadPendingRequests()
      if (r.type === 'register') {
        await loadData()
        await loadDepartments()
      }
    } else {
      alert(res.message || '操作失败')
      await loadPendingRequests()
    }
  } catch { alert('操作失败') }
}

async function rejectRequest(r) {
  const label = r.type === 'register'
    ? `注册申请「${r.real_name || r.username}」`
    : `密码重置申请「${r.username}」`
  const remark = prompt(`确定拒绝${label}吗？可填写拒绝原因：`, '')
  if (remark === null) return
  try {
    const res = await rejectAccountRequest(r.id, remark)
    if (res.success) {
      alert('已拒绝该申请')
      await loadPendingRequests()
    } else {
      alert(res.message || '操作失败')
      await loadPendingRequests()
    }
  } catch { alert('操作失败') }
}

async function loadCurrentUser() {
  try {
    const user = JSON.parse(localStorage.getItem('current_user'))
    if (user) {
      profile.value = user
      profileForm.value.name = user.real_name || user.username

      // Try to get detailed info from personnel table
      const res = await fetchPersonnel({ keyword: user.username })
      if (res.success && res.data.length) {
        const p = res.data[0]
        profileForm.value = {
          name: p.name,
          department: p.department || '',
          position: p.position || '',
          phone: p.phone || '',
          email: p.email || ''
        }
      }
    }
  } catch {}
}

async function loadDisplayPrefs() {
  try {
    const cached = localStorage.getItem('trend-prefs')
    if (cached) {
      const p = JSON.parse(cached)
      if (p.theme) displayPrefs.value.theme = p.theme
    }
    const user = JSON.parse(localStorage.getItem('current_user'))
    if (user) {
      const res = await fetchUserPreferences()
      if (res.success && res.data && res.data.theme) {
        displayPrefs.value.theme = res.data.theme
        localStorage.setItem('trend-prefs', JSON.stringify(displayPrefs.value))
        applyTheme(displayPrefs.value.theme)
      }
    }
  } catch {}
}

async function saveProfile() {
  profileSaving.value = true
  try {
    const pForm = profileForm.value
    const user = profile.value

    const res = await fetchPersonnel({ keyword: user.username })
    const existingUser = res.success && res.data.length ? res.data[0] : null

    if (existingUser) {
      await updatePersonnel(existingUser.id, {
        name: pForm.name, username: user.username,
        department: pForm.department, position: pForm.position,
        phone: pForm.phone, email: pForm.email,
        role: user.role, status: 1, entryDate: ''
      })
    } else {
      alert('账号不存在或已被删除，无法保存。请重新登录。')
      localStorage.removeItem('current_user')
      localStorage.removeItem('auth_token')
      window.location.href = '/login'
      return
    }

    // Handle password change
    const pw = passwordForm.value
    if (pw.oldPassword && pw.newPassword) {
      const pwRes = await changePassword(pw.oldPassword, pw.newPassword)
      if (pwRes.success) {
        alert('密码修改成功')
        passwordForm.value = { oldPassword: '', newPassword: '' }
      } else {
        alert(pwRes.message || '密码修改失败')
        profileSaving.value = false
        return
      }
    }

    alert('资料保存成功')
  } catch { alert('保存失败') }
  profileSaving.value = false
}

async function loadDepartments() {
  try {
    const res = await fetchDepartments()
    if (res.success) departments.value = res.data
  } catch {}
}

async function loadData() {
  try {
    const params = {}
    if (filters.value.department) params.department = filters.value.department
    if (filters.value.status !== '') params.status = filters.value.status
    if (filters.value.keyword.trim()) params.keyword = filters.value.keyword.trim()
    const res = await fetchPersonnel(params)
    if (res.success) list.value = res.data
  } catch {}
}

function resetForm() {
  form.value = { name: '', username: '', department: '', position: '', phone: '', email: '', role: 'user', status: 1, entryDate: '' }
  editingId.value = null
}

function openAddDialog() {
  isEdit.value = false
  resetForm()
  showDialog.value = true
}

function openEditDialog(p) {
  isEdit.value = true
  editingId.value = p.id
  form.value = {
    name: p.name, username: p.username, department: p.department || '',
    position: p.position || '', phone: p.phone || '', email: p.email || '',
    role: p.role, status: p.status, entryDate: p.entry_date || ''
  }
  showDialog.value = true
}

function closeDialog() {
  showDialog.value = false
}

async function handleSave() {
  if (!form.value.name.trim()) { alert('请输入姓名'); return }
  if (!form.value.username.trim()) { alert('请输入工号'); return }

  saving.value = true
  try {
    if (isEdit.value) {
      const res = await updatePersonnel(editingId.value, form.value)
      if (!res.success) { alert(res.message); saving.value = false; return }
    } else {
      const res = await createPersonnel(form.value)
      if (!res.success) { alert(res.message); saving.value = false; return }
    }
    alert(isEdit.value ? '保存成功' : '新增成功')
    closeDialog()
    await loadData()
    await loadDepartments()
  } catch { alert('操作失败') }
  saving.value = false
}

async function handleDelete(p) {
  if (!confirm(`确定要删除人员「${p.name}」吗？`)) return
  try {
    const res = await deletePersonnel(p.id)
    if (res.success) {
      alert('已删除')
      await loadData()
    }
  } catch {}
}

async function handleResetPwd(p) {
  if (!confirm(`确定要重置「${p.name}」的密码为默认密码 123456 吗？`)) return
  try {
    const res = await resetPassword(p.id)
    if (res.success) alert('密码已重置为 123456')
    else alert(res.message || '重置失败')
  } catch { alert('操作失败') }
}

function selectTheme(key) {
  displayPrefs.value.theme = key
  applyTheme(key)
}

function triggerAvatar() {
  avatarInput.value.click()
}

async function handleAvatarUpload(e) {
  const file = e.target.files[0]
  if (!file) return
  if (file.size > 2 * 1024 * 1024) { alert('图片大小不能超过 2MB'); return }
  const user = JSON.parse(localStorage.getItem('current_user'))
  if (!user) { alert('未登录'); return }
  const formData = new FormData()
  formData.append('avatar', file)
  formData.append('username', user.username)
  try {
    const res = await uploadAvatar(formData)
    if (res.success) {
      avatarUrl.value = res.data.avatar + '?t=' + Date.now()
      alert('头像已更新')
    } else {
      alert(res.message || '上传失败')
    }
  } catch { alert('上传失败') }
}

async function loadAvatar() {
  try {
    const user = JSON.parse(localStorage.getItem('current_user'))
    if (user) {
      const res = await fetchAvatar()
      if (res.success && res.data.avatar) {
        avatarUrl.value = res.data.avatar
      }
    }
  } catch {}
}

async function saveDisplayPrefs() {
  prefSaving.value = true
  try {
    const user = JSON.parse(localStorage.getItem('current_user'))
    if (!user) { alert('未登录'); return }
    const res = await saveUserPreferences(displayPrefs.value)
    if (res.success) {
      localStorage.setItem('trend-prefs', JSON.stringify(displayPrefs.value))
      alert('显示设置已保存')
    } else {
      alert(res.message || '保存失败')
    }
  } catch { alert('保存失败') }
  prefSaving.value = false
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

/* Profile Section */
.profile-section { background: white; border-radius: 16px; box-shadow: 0 4px 15px rgba(0,0,0,0.05); overflow: hidden; }
.section-header { padding: 18px 24px; border-bottom: 1px solid #f0f0f0; }
.section-header h3 { font-size: 16px; color: #1a237e; display: flex; align-items: center; gap: 8px; }
.profile-body { padding: 24px; display: flex; gap: 30px; }
.profile-avatar { text-align: center; min-width: 120px; }
.avatar-circle { width: 80px; height: 80px; border-radius: 50%; background: linear-gradient(135deg, #1a237e, #3949ab); color: white; display: flex; align-items: center; justify-content: center; font-size: 32px; font-weight: 700; cursor: pointer; transition: opacity 0.2s; }
.avatar-circle:hover { opacity: 0.85; }
.avatar-circle span { line-height: 1; }
.profile-avatar { text-align: center; min-width: 120px; display: flex; flex-direction: column; align-items: center; gap: 8px; }
.profile-avatar h4 { font-size: 16px; color: #37474f; }
.avatar-edit { font-size: 12px; color: #1565c0; cursor: pointer; display: flex; align-items: center; gap: 4px; }
.avatar-edit:hover { color: #0d47a1; text-decoration: underline; }
.profile-role { padding: 2px 12px; border-radius: 12px; font-size: 11px; font-weight: 600; background: #e3f2fd; color: #1565c0; }
.profile-role.admin { background: #fff3e0; color: #ef6c00; }
.profile-fields { flex: 1; }
.profile-fields .form-row { display: flex; gap: 16px; margin-bottom: 16px; }
.profile-fields .form-group { flex: 1; display: flex; flex-direction: column; gap: 5px; }
.profile-fields .form-group label { font-size: 12px; color: #78909c; font-weight: 600; }
.profile-fields .form-group input { padding: 9px 12px; border: 1px solid #e0e0e0; border-radius: 8px; font-size: 13px; outline: none; }
.profile-fields .form-group input:focus { border-color: #1a237e; box-shadow: 0 0 0 3px rgba(26,35,126,0.08); }
.profile-fields .form-group input:disabled { background: #f5f5f5; color: #90a4ae; }
.form-actions { margin-top: 8px; display: flex; gap: 10px; }

.section-divider { height: 20px; }

/* Toolbar */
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

.table-card { background: white; border-radius: 16px; box-shadow: 0 4px 15px rgba(0,0,0,0.05); overflow: hidden; }
.table-header { padding: 18px 24px; border-bottom: 1px solid #f0f0f0; }
.table-header h3 { font-size: 16px; color: #1a237e; }

table { width: 100%; border-collapse: collapse; }
th { background: #f8f9fa; padding: 12px 14px; text-align: left; font-size: 12px; color: #78909c; font-weight: 600; }
td { padding: 12px 14px; font-size: 13px; border-bottom: 1px solid #f5f5f5; }
tr:hover { background: #fafafa; }

.role-badge { padding: 2px 10px; border-radius: 12px; font-size: 11px; font-weight: 600; background: #e3f2fd; color: #1565c0; }
.role-badge.admin { background: #fff3e0; color: #ef6c00; }
.pending-banner {
  display: flex;
  align-items: center;
  gap: 10px;
  background: #fff8e1;
  border: 1px solid #ffe0b2;
  color: #ef6c00;
  border-radius: 12px;
  padding: 12px 18px;
  font-size: 13.5px;
  font-weight: 500;
  margin-bottom: 16px;
}
.pending-banner i { font-size: 16px; }
.pending-banner strong { color: #d84315; font-size: 15px; }
.request-badge { padding: 2px 10px; border-radius: 12px; font-size: 11px; font-weight: 600; white-space: nowrap; }
.request-badge.register { background: #e8f5e9; color: #2e7d32; }
.request-badge.reset { background: #fff3e0; color: #ef6c00; }

.status-dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; margin-right: 6px; }
.status-dot.green { background: #4caf50; }
.status-dot.red { background: #f44336; }

.action-link { background: none; border: none; cursor: pointer; padding: 4px 8px; color: #1565c0; font-size: 14px; }
.action-link.danger { color: #c62828; }

.btn-save {
  padding: 9px 24px; border: none; border-radius: 8px;
  background: linear-gradient(135deg, #1a237e, #3949ab);
  color: white; font-size: 13px; font-weight: 600; cursor: pointer;
}
.btn-save:disabled { opacity: 0.7; cursor: not-allowed; }

/* Modal */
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
.btn-save-md { padding: 9px 20px; border: none; border-radius: 8px; background: linear-gradient(135deg, #1a237e, #3949ab); color: white; font-size: 13px; font-weight: 600; cursor: pointer; }
.btn-save-md:disabled { opacity: 0.7; cursor: not-allowed; }
.log-table-wrap { max-height: 400px; overflow-y: auto; }

.pref-row { display: flex; gap: 16px; margin-bottom: 16px; align-items: flex-end; }
.pref-group { display: flex; flex-direction: column; gap: 5px; }
.pref-group label { font-size: 12px; color: #78909c; font-weight: 600; }
.pref-group select { padding: 9px 12px; border: 1px solid #e0e0e0; border-radius: 8px; font-size: 13px; outline: none; }
.pref-group select:focus { border-color: #1a237e; box-shadow: 0 0 0 3px rgba(26,35,126,0.08); }
.theme-selector { display: flex; flex-wrap: wrap; gap: 8px; }
.theme-option { display: flex; align-items: center; gap: 8px; padding: 8px 10px; border: 2px solid #e0e0e0; border-radius: 8px; cursor: pointer; transition: all 0.2s; }
.theme-option:hover { border-color: #1a237e; }
.theme-option.active { border-color: #1a237e; background: #e8eaf6; }
.theme-swatch { display: inline-block; width: 20px; height: 20px; border-radius: 50%; border: 1px solid #e0e0e0; flex-shrink: 0; }
.theme-label { font-size: 12px; color: #37474f; }
</style>
