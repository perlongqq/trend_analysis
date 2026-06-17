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

export function login(username, password) {
  return request('/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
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

export function authDownload(url) {
  return fetch(url, { headers: authHeaders() }).then(async r => {
    if (r.status === 401) { localStorage.removeItem('auth_token'); localStorage.removeItem('current_user'); window.location.href = '/login'; throw new Error('登录已过期') }
    if (!r.ok) { const e = await r.json().catch(() => ({})); throw new Error(e.message || '下载失败') }
    const blob = await r.blob()
    const disposition = r.headers.get('Content-Disposition') || ''
    const match = disposition.match(/filename\*?=(?:UTF-8'')?([^;\s]+)/)
    const fileName = match ? decodeURIComponent(match[1]) : 'export.xlsx'
    return { blob, fileName }
  })
}

export function uploadQualityStandardFile(drugId, formData) {
  return authFetch(`/api/quality-standard/${drugId}/upload`, { method: 'POST', body: formData })
}

export function deleteQualityStandardFile(fileId) {
  return request(`/quality-standard/files/${fileId}`, { method: 'DELETE' })
}
