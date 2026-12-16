import { ref } from 'vue'

export const MOBILE_BREAKPOINT = 900

function detectMobile() {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  return window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT}px)`).matches
}

// 是否为移动端视口（随窗口尺寸变化自动更新）
export const isMobile = ref(detectMobile())

// 移动端侧边栏抽屉开关
export const sidebarOpen = ref(false)

if (typeof window !== 'undefined' && window.matchMedia) {
  const mediaQuery = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT}px)`)
  const handleChange = (event) => {
    isMobile.value = event.matches
    if (!event.matches) sidebarOpen.value = false
  }
  if (mediaQuery.addEventListener) {
    mediaQuery.addEventListener('change', handleChange)
  } else if (mediaQuery.addListener) {
    mediaQuery.addListener(handleChange)
  }
}

export function toggleSidebar() {
  sidebarOpen.value = !sidebarOpen.value
}

export function closeSidebar() {
  sidebarOpen.value = false
}
