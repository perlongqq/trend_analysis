import { createRouter, createWebHistory } from 'vue-router'
import Login from '../views/Login.vue'
import Dashboard from '../views/Dashboard.vue'
import TrendDetail from '../views/TrendDetail.vue'
import Alert from '../views/Alert.vue'
import Personnel from '../views/Personnel.vue'
import Drugs from '../views/Drugs.vue'
import TestItems from '../views/TestItems.vue'
import Reports from '../views/Reports.vue'
import DataManagement from '../views/DataManagement.vue'
import Settings from '../views/Settings.vue'
import DatabaseInit from '../views/DatabaseInit.vue'
import QualityStandard from '../views/QualityStandard.vue'

const routes = [
  { path: '/', redirect: '/dashboard' },
  { path: '/login', name: 'Login', component: Login },
  { path: '/init', name: 'DatabaseInit', component: DatabaseInit },
  { path: '/dashboard', name: 'Dashboard', component: Dashboard, meta: { requiresAuth: true } },
  { path: '/trend-detail', name: 'TrendDetail', component: TrendDetail, meta: { requiresAuth: true } },
  { path: '/alert', name: 'Alert', component: Alert, meta: { requiresAuth: true } },
  { path: '/personnel', name: 'Personnel', component: Personnel, meta: { requiresAuth: true } },
  { path: '/drugs', name: 'Drugs', component: Drugs, meta: { requiresAuth: true } },
  { path: '/test-items', name: 'TestItems', component: TestItems, meta: { requiresAuth: true } },
  { path: '/reports', name: 'Reports', component: Reports, meta: { requiresAuth: true } },
  { path: '/data', name: 'DataManagement', component: DataManagement, meta: { requiresAuth: true } },
  { path: '/settings', name: 'Settings', component: Settings, meta: { requiresAuth: true } },
  { path: '/quality-standard/:id', name: 'QualityStandard', component: QualityStandard, meta: { requiresAuth: true } },
]

const router = createRouter({
  history: createWebHistory(),
  routes,
})

router.beforeEach(async (to, from, next) => {
  const userStr = localStorage.getItem('current_user')

  if (userStr) {
    try {
      const user = JSON.parse(userStr)
      const res = await fetch('/api/auth/check?username=' + encodeURIComponent(user.username))
      const data = await res.json()
      if (!data.exists) {
        localStorage.removeItem('current_user')
        if (to.meta.requiresAuth) {
          next('/login')
          return
        }
        next()
        return
      }
    } catch {}
  }

  const user = localStorage.getItem('current_user')
  if (to.meta.requiresAuth && !user) {
    next('/login')
  } else if (to.path === '/login' && user) {
    next('/dashboard')
  } else {
    next()
  }
})

export default router
