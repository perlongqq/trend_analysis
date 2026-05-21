const themes = {
  default: {
    name: '默认蓝色',
    primary: '#1a237e',
    primaryLight: '#3949ab',
    primaryBg: '#e3f2fd',
    sidebarBg: '#1a237e',
    sidebarText: '#cfd8dc',
    sidebarActive: '#3949ab',
    headerColor: '#1a237e',
    accent: '#1565c0',
    chartLine: '#1565c0',
    chartFill: 'rgba(21,101,192,0.1)',
    badgePass: '#2e7d32',
    badgePassBg: '#e8f5e9',
    badgeFail: '#c62828',
    badgeFailBg: '#ffebee',
    badgeWarn: '#ef6c00',
    badgeWarnBg: '#fff3e0',
    controlLimit: '#ff9800',
    centerLine: '#4caf50',
    specLimit: '#e53935'
  },
  green: {
    name: '森林绿',
    primary: '#1b5e20',
    primaryLight: '#388e3c',
    primaryBg: '#e8f5e9',
    sidebarBg: '#1b5e20',
    sidebarText: '#c8e6c9',
    sidebarActive: '#388e3c',
    headerColor: '#1b5e20',
    accent: '#2e7d32',
    chartLine: '#2e7d32',
    chartFill: 'rgba(46,125,50,0.1)',
    badgePass: '#2e7d32',
    badgePassBg: '#e8f5e9',
    badgeFail: '#c62828',
    badgeFailBg: '#ffebee',
    badgeWarn: '#ef6c00',
    badgeWarnBg: '#fff3e0',
    controlLimit: '#ff9800',
    centerLine: '#4caf50',
    specLimit: '#e53935'
  },
  purple: {
    name: '优雅紫',
    primary: '#4a148c',
    primaryLight: '#7b1fa2',
    primaryBg: '#f3e5f5',
    sidebarBg: '#4a148c',
    sidebarText: '#e1bee7',
    sidebarActive: '#7b1fa2',
    headerColor: '#4a148c',
    accent: '#6a1b9a',
    chartLine: '#6a1b9a',
    chartFill: 'rgba(106,27,154,0.1)',
    badgePass: '#2e7d32',
    badgePassBg: '#e8f5e9',
    badgeFail: '#c62828',
    badgeFailBg: '#ffebee',
    badgeWarn: '#ef6c00',
    badgeWarnBg: '#fff3e0',
    controlLimit: '#ff9800',
    centerLine: '#4caf50',
    specLimit: '#e53935'
  },
  red: {
    name: '中国红',
    primary: '#b71c1c',
    primaryLight: '#d32f2f',
    primaryBg: '#ffebee',
    sidebarBg: '#b71c1c',
    sidebarText: '#ffcdd2',
    sidebarActive: '#d32f2f',
    headerColor: '#b71c1c',
    accent: '#c62828',
    chartLine: '#c62828',
    chartFill: 'rgba(198,40,40,0.1)',
    badgePass: '#2e7d32',
    badgePassBg: '#e8f5e9',
    badgeFail: '#c62828',
    badgeFailBg: '#ffebee',
    badgeWarn: '#ef6c00',
    badgeWarnBg: '#fff3e0',
    controlLimit: '#ff9800',
    centerLine: '#4caf50',
    specLimit: '#e53935'
  },
  ocean: {
    name: '深海蓝',
    primary: '#0d47a1',
    primaryLight: '#1976d2',
    primaryBg: '#e3f2fd',
    sidebarBg: '#0d47a1',
    sidebarText: '#bbdefb',
    sidebarActive: '#1976d2',
    headerColor: '#0d47a1',
    accent: '#1565c0',
    chartLine: '#1565c0',
    chartFill: 'rgba(21,101,192,0.1)',
    badgePass: '#2e7d32',
    badgePassBg: '#e8f5e9',
    badgeFail: '#c62828',
    badgeFailBg: '#ffebee',
    badgeWarn: '#ef6c00',
    badgeWarnBg: '#fff3e0',
    controlLimit: '#ff9800',
    centerLine: '#4caf50',
    specLimit: '#e53935'
  },
  warm: {
    name: '暖阳橙',
    primary: '#e65100',
    primaryLight: '#f57c00',
    primaryBg: '#fff3e0',
    sidebarBg: '#e65100',
    sidebarText: '#ffe0b2',
    sidebarActive: '#f57c00',
    headerColor: '#e65100',
    accent: '#ef6c00',
    chartLine: '#ef6c00',
    chartFill: 'rgba(239,108,0,0.1)',
    badgePass: '#2e7d32',
    badgePassBg: '#e8f5e9',
    badgeFail: '#c62828',
    badgeFailBg: '#ffebee',
    badgeWarn: '#ef6c00',
    badgeWarnBg: '#fff3e0',
    controlLimit: '#ff9800',
    centerLine: '#4caf50',
    specLimit: '#e53935'
  },
  dark: {
    name: '暗夜黑',
    primary: '#263238',
    primaryLight: '#37474f',
    primaryBg: '#eceff1',
    sidebarBg: '#263238',
    sidebarText: '#b0bec5',
    sidebarActive: '#37474f',
    headerColor: '#263238',
    accent: '#455a64',
    chartLine: '#455a64',
    chartFill: 'rgba(69,90,100,0.1)',
    badgePass: '#2e7d32',
    badgePassBg: '#e8f5e9',
    badgeFail: '#c62828',
    badgeFailBg: '#ffebee',
    badgeWarn: '#ef6c00',
    badgeWarnBg: '#fff3e0',
    controlLimit: '#ff9800',
    centerLine: '#4caf50',
    specLimit: '#e53935'
  }
}

export function getThemes() {
  return themes
}

export function getTheme(name) {
  return themes[name] || themes.default
}

export function applyTheme(name) {
  const theme = getTheme(name)
  const root = document.documentElement
  for (const [key, value] of Object.entries(theme)) {
    if (key === 'name') continue
    const cssName = key.replace(/([A-Z])/g, '-$1').toLowerCase()
    root.style.setProperty(`--${cssName}`, value)
  }
  try {
    localStorage.setItem('trend-theme', name)
  } catch {}
}

export function getSavedTheme() {
  try {
    return localStorage.getItem('trend-theme') || 'default'
  } catch {
    return 'default'
  }
}
