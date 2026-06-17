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

router.beforeEach((to, from, next) => {
  const token = localStorage.getItem('auth_token')

  if (to.path === '/login') {
    if (token) {
      next('/dashboard')
    } else {
      next()
    }
    return
  }

  if (to.meta.requiresAuth && !token) {
    next('/login')
  } else {
    next()
  }
})

export default router
