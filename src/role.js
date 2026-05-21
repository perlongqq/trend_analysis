const roleMap = {
  admin: '管理员',
  user: '普通用户',
  data_admin: '数据管理员',
  inspector: '检验员'
}

const zhToEn = {
  '管理员': 'admin',
  '普通用户': 'user',
  '数据管理员': 'data_admin',
  '检验员': 'inspector'
}

const rolePriority = ['admin', 'data_admin', 'user', 'inspector']

export function roleLabel(role) {
  return roleMap[role] || role
}

export function normalizeRole(role) {
  return zhToEn[role] || role
}

export function isAdmin(role) {
  return normalizeRole(role) === 'admin'
}

export function canManage(role) {
  const r = normalizeRole(role)
  return r === 'admin' || r === 'data_admin'
}

export function roleOptions() {
  return rolePriority.map(r => ({ value: r, label: roleMap[r] }))
}
