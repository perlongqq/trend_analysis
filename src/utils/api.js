const BASE = '/api'

async function request(url, options = {}) {
  const token = localStorage.getItem('auth_token')
  const headers = { ...options.headers }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`
  }
  if (!(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json'
  }
  const res = await fetch(BASE + url, { ...options, headers })
  if (res.status === 401) {
    localStorage.removeItem('auth_token')
    localStorage.removeItem('current_user')
    window.location.href = '/login'
    throw new Error('登录已过期')
  }
  return res.json()
}

export function fetchCaptcha() {
  return request('/captcha')
}

export function login(username, password, captchaId, captchaCode) {
  return request('/login', {
    method: 'POST',
    body: JSON.stringify({ username, password, captchaId, captchaCode }),
  })
}

export function fetchStats() {
  return request('/stats')
}

export function fetchTestData(params = {}) {
  const q = new URLSearchParams(params).toString()
  return request(`/test-data?${q}`)
}

export function fetchTrend(drugId, testItemId) {
  return request(`/trend/${drugId}/${testItemId}`)
}

export function fetchAlertStats() {
  return request('/alerts/stats')
}

export function fetchAlertRules() {
  return request('/alerts/rules')
}

export function updateAlertRule(id, enabled) {
  return request(`/alerts/rules/${id}`, {
    method: 'PUT',
    body: JSON.stringify({ enabled }),
  })
}

export function fetchAlertEvents(status = '全部') {
  return request(`/alerts/events?status=${encodeURIComponent(status)}`)
}

export function updateAlertEvent(id, status) {
  return request(`/alerts/events/${id}`, {
    method: 'PUT',
    body: JSON.stringify({ status }),
  })
}

// === Personnel API ===
export function fetchPersonnel(params = {}) {
  const q = new URLSearchParams(params).toString()
  return request(`/personnel?${q}`)
}

export function fetchPersonnelById(id) {
  return request(`/personnel/${id}`)
}

export function createPersonnel(data) {
  return request('/personnel', { method: 'POST', body: JSON.stringify(data) })
}

export function updatePersonnel(id, data) {
  return request(`/personnel/${id}`, { method: 'PUT', body: JSON.stringify(data) })
}

export function deletePersonnel(id) {
  return request(`/personnel/${id}`, { method: 'DELETE' })
}

export function fetchDepartments() {
  return request('/personnel-departments')
}

export function changePassword(oldPassword, newPassword) {
  return request('/user/password', {
    method: 'PUT',
    body: JSON.stringify({ oldPassword, newPassword }),
  })
}

export function fetchCurrentUser() {
  return request('/user/me')
}

// === Drugs API ===
export function fetchDrugs(params = {}) {
  const q = new URLSearchParams(params).toString()
  return request(`/drugs?${q}`)
}

export function createDrug(data) {
  return request('/drugs', { method: 'POST', body: JSON.stringify(data) })
}

export function updateDrug(id, data) {
  return request(`/drugs/${id}`, { method: 'PUT', body: JSON.stringify(data) })
}

export function deleteDrug(id) {
  return request(`/drugs/${id}`, { method: 'DELETE' })
}

export function fetchDrugCategories() {
  return request('/drug-categories')
}

export function fetchDrugNames() {
  return request('/drug-names')
}

export function fetchUserPreferences() {
  return request('/user/preferences')
}

export function saveUserPreferences(preferences) {
  return request('/user/preferences', {
    method: 'PUT',
    body: JSON.stringify({ preferences }),
  })
}

export function resetPassword(userId) {
  return request(`/user/reset-password/${userId}`, { method: 'PUT' })
}

// === 账号申请（注册 / 忘记密码）===
export function submitRegisterRequest(data) {
  return request('/account-requests/register', { method: 'POST', body: JSON.stringify(data) })
}

export function submitResetPasswordRequest(username) {
  return request('/account-requests/reset-password', { method: 'POST', body: JSON.stringify({ username }) })
}

export function fetchAccountRequests(status = 'pending') {
  return request(`/account-requests?status=${encodeURIComponent(status)}`)
}

export function fetchPendingRequestCount() {
  return request('/account-requests/pending-count')
}

export function fetchNotificationsSummary() {
  return request('/notifications/summary')
}

export function approveAccountRequest(id, data = {}) {
  return request(`/account-requests/${id}/approve`, { method: 'POST', body: JSON.stringify(data) })
}

export function rejectAccountRequest(id, remark = '') {
  return request(`/account-requests/${id}/reject`, { method: 'POST', body: JSON.stringify({ remark }) })
}

export function fetchAnalysis(drug, projectName, dateFrom, dateTo) {
  const params = {}
  if (drug.drugId) params.drugId = drug.drugId
  else if (drug.drugName) params.drugName = drug.drugName
  else params.drugName = drug
  params.projectName = projectName
  if (dateFrom) params.dateFrom = dateFrom
  if (dateTo) params.dateTo = dateTo
  return request('/analysis?' + new URLSearchParams(params).toString())
}

// 按品种+批号查询该批次全部检验数据
export function fetchBatchData({ drugId, drugName, batch }) {
  const params = {}
  if (drugId) params.drugId = drugId
  else if (drugName) params.drugName = drugName
  params.batch = batch
  return request('/test-data/batch?' + new URLSearchParams(params).toString())
}

// 按品种查询检验台账（多批次全项目）
export function fetchLedger({ drugId, year }) {
  const params = { drugId }
  if (year) params.year = year
  return request('/test-data/ledger?' + new URLSearchParams(params).toString())
}

// === Test Items API ===
export function fetchTestItems(params = {}) {
  const q = new URLSearchParams(params).toString()
  return request(`/test-items?${q}`)
}

export function createTestItem(data) {
  return request('/test-items', { method: 'POST', body: JSON.stringify(data) })
}

export function updateTestItem(id, data) {
  return request(`/test-items/${id}`, { method: 'PUT', body: JSON.stringify(data) })
}

export function deleteTestItem(id) {
  return request(`/test-items/${id}`, { method: 'DELETE' })
}

// === Reports API ===
export function fetchReports() {
  return request('/reports')
}

export function uploadReport(formData) {
  return authFetch('/api/reports/upload', { method: 'POST', body: formData })
}

export function deleteReport(id) {
  return request(`/reports/${id}`, { method: 'DELETE' })
}

// 批次厂检/自检报告
export function uploadBatchReport(formData) {
  return authUpload('/api/batch-reports/upload', formData)
}

export function deleteBatchReport(id) {
  return authFetch(`/api/batch-reports/${id}`, { method: 'DELETE' })
}

export function fetchBatches(drugId) {
  return request(`/batches?drugId=${drugId}`)
}

export function fetchLoginLogs(params = {}) {
  const q = new URLSearchParams(params).toString()
  return request(`/login-logs?${q}`)
}

// === Categories API ===
export function createCategory(name) {
  return request('/drug-categories', { method: 'POST', body: JSON.stringify({ name }) })
}

export function updateCategory(id, name) {
  return request(`/drug-categories/${id}`, { method: 'PUT', body: JSON.stringify({ name }) })
}

export function deleteCategory(id) {
  return request(`/drug-categories/${id}`, { method: 'DELETE' })
}

export function uploadAvatar(formData) {
  return authFetch('/api/user/avatar', { method: 'POST', body: formData })
}

export function fetchAvatar() {
  return request('/user/avatar')
}

export function fetchQualityStandard(drugId) {
  return request(`/quality-standard/${drugId}`)
}

export function saveQualityStandard(drugId, content) {
  return request(`/quality-standard/${drugId}`, { method: 'PUT', body: JSON.stringify({ content }) })
}

function authHeaders() {
  const headers = {}
  const token = localStorage.getItem('auth_token')
  if (token) headers['Authorization'] = `Bearer ${token}`
  return headers
}

export function authFetch(url, options = {}) {
  const headers = { ...options.headers, ...authHeaders() }
  return fetch(url, { ...options, headers }).then(r => {
    if (r.status === 401) { localStorage.removeItem('auth_token'); localStorage.removeItem('current_user'); window.location.href = '/login'; throw new Error('登录已过期') }
    return r.json()
  })
}

// 带上传进度的文件上传（fetch 无法获取上传进度，使用 XHR）
export function authUpload(url, formData, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', url)
    const token = localStorage.getItem('auth_token')
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`)
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && typeof onProgress === 'function') {
        onProgress(Math.min(100, Math.round((e.loaded / e.total) * 100)))
      }
    }
    // 上传完成后进入“服务器处理中”阶段，避免进度条停在 99%
    xhr.upload.onload = () => {
      if (typeof onProgress === 'function') onProgress(100)
    }
    xhr.onload = () => {
      if (xhr.status === 401) {
        localStorage.removeItem('auth_token')
        localStorage.removeItem('current_user')
        window.location.href = '/login'
        reject(new Error('登录已过期'))
        return
      }
      let data
      try { data = JSON.parse(xhr.responseText) } catch {
        reject(new Error(`服务器返回异常（HTTP ${xhr.status}）`))
        return
      }
      resolve(data)
    }
    xhr.onerror = () => reject(new Error('网络错误'))
    xhr.onabort = () => reject(new Error('上传已取消'))
    xhr.send(formData)
  })
}

function parseDownloadFileName(disposition, fallback) {
  if (!disposition) return fallback
  // 优先解析 RFC 5987 的 filename*=UTF-8''...，避免误取 ASCII 回退文件名
  const star = disposition.match(/filename\*\s*=\s*([^;]+)/i)
  if (star) {
    let raw = star[1].trim().replace(/^"|"$/g, '')
    raw = raw.replace(/^UTF-8''/i, '')
    try {
      const decoded = decodeURIComponent(raw)
      if (decoded) return decoded
    } catch {
      if (raw) return raw
    }
  }
  const plain = disposition.match(/filename\s*=\s*"([^"]+)"|filename\s*=\s*([^;\s]+)/i)
  if (plain) {
    const value = (plain[1] || plain[2] || '').trim()
    if (value) return value
  }
  return fallback
}

export function authDownload(url) {
  return fetch(url, { headers: authHeaders() }).then(async r => {
    if (r.status === 401) { localStorage.removeItem('auth_token'); localStorage.removeItem('current_user'); window.location.href = '/login'; throw new Error('登录已过期') }
    if (!r.ok) { const e = await r.json().catch(() => ({})); throw new Error(e.message || '下载失败') }
    const blob = await r.blob()
    const disposition = r.headers.get('Content-Disposition') || ''
    const fileName = parseDownloadFileName(disposition, 'export.xlsx')
    return { blob, fileName }
  })
}

export function uploadQualityStandardFile(drugId, formData) {
  return authFetch(`/api/quality-standard/${drugId}/upload`, { method: 'POST', body: formData })
}

export function deleteQualityStandardFile(fileId) {
  return request(`/quality-standard/files/${fileId}`, { method: 'DELETE' })
}

// === AI 接入 / 周期校验 ===
export function fetchAiValidationStatus() {
  return request('/ai/validation/status')
}

export function runAiValidation() {
  return request('/ai/validation/run', { method: 'POST' })
}

export function testAiConnection(data) {
  return request('/ai/test', { method: 'POST', body: JSON.stringify(data) })
}

// 查询趋势分析是否已有可复用的 Excel 缓存
export function checkTrendExportCache(payload = {}) {
  const params = {}
  if (payload.drugId) params.drugId = payload.drugId
  else if (payload.drugName) params.drugName = payload.drugName
  if (payload.dateFrom) params.dateFrom = payload.dateFrom
  if (payload.dateTo) params.dateTo = payload.dateTo
  return request('/analysis/export/cache?' + new URLSearchParams(params).toString())
}

// 下载服务器中已分析的某个趋势分析文件
export function downloadTrendExportRecord(id) {
  return authDownload(`/api/analysis/export/records/${encodeURIComponent(id)}/download`)
}

// 普通用户提交趋势分析申请
export function createTrendAnalysisRequest(payload) {
  return request('/analysis/export/requests', { method: 'POST', body: JSON.stringify(payload || {}) })
}

// 管理员/数据管理员查询趋势分析申请
export function fetchTrendAnalysisRequests(status = 'pending') {
  return request(`/analysis/export/requests?status=${encodeURIComponent(status)}`)
}

export function approveTrendAnalysisRequest(id, remark = '') {
  return request(`/analysis/export/requests/${id}/approve`, { method: 'POST', body: JSON.stringify({ remark }) })
}

export function rejectTrendAnalysisRequest(id, remark = '') {
  return request(`/analysis/export/requests/${id}/reject`, { method: 'POST', body: JSON.stringify({ remark }) })
}

// 导出趋势分析 Excel 报告（含趋势图与 AI 分析）
export async function exportTrendReport(payload) {
  const res = await fetch(BASE + '/analysis/export', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders()
    },
    body: JSON.stringify(payload || {})
  })
  if (res.status === 401) {
    localStorage.removeItem('auth_token')
    localStorage.removeItem('current_user')
    window.location.href = '/login'
    throw new Error('登录已过期')
  }
  if (!res.ok) {
    let detail = {}
    try { detail = await res.json() } catch {}
    throw new Error(detail.message || `导出失败（HTTP ${res.status}）`)
  }
  const blob = await res.blob()
  const disposition = res.headers.get('Content-Disposition') || ''
  const fileName = parseDownloadFileName(disposition, '趋势分析报告.xlsx')
  return { blob, fileName }
}
