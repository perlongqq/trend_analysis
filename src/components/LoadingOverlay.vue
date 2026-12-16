<template>
  <Teleport to="body">
    <Transition name="page-loading-fade">
      <div
        v-if="show"
        class="page-loading-mask"
        role="status"
        aria-live="polite"
        aria-busy="true"
        :style="{ left: effectiveOffsetLeft + 'px' }"
      >
        <div class="page-loading-card">
          <div class="page-loading-icon">
            <i class="fas fa-circle-notch fa-spin"></i>
          </div>
          <h3>{{ title }}</h3>
          <p>{{ subtitle }}</p>
          <div class="page-loading-track">
            <div
              v-if="progress === null || progress === undefined"
              class="page-loading-bar indeterminate"
            ></div>
            <div
              v-else
              class="page-loading-bar"
              :style="{ width: clampProgress + '%' }"
            ></div>
          </div>
          <div class="page-loading-meta">
            <span v-if="progress === null || progress === undefined">加载中…</span>
            <span v-else>{{ Math.round(clampProgress) }}%</span>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { computed } from 'vue'
import { isMobile } from '../utils/mobileNav.js'

const props = defineProps({
  show: { type: Boolean, default: false },
  title: { type: String, default: '正在加载数据' },
  subtitle: { type: String, default: '数据量较大，请稍候…' },
  // 传 null 显示不确定进度条；传 0-100 显示百分比进度
  progress: { type: Number, default: null },
  // 左侧留白（像素），用于避开固定定位的侧边栏；0 表示覆盖整个视口
  offsetLeft: { type: Number, default: 0 }
})

const clampProgress = computed(() => {
  const value = Number(props.progress)
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(100, value))
})

// 移动端侧边栏为抽屉式，遮罩覆盖整个视口
const effectiveOffsetLeft = computed(() => {
  if (isMobile.value) return 0
  return Math.max(0, Number(props.offsetLeft) || 0)
})
</script>

<style scoped>
.page-loading-mask {
  position: fixed;
  inset: 0;
  z-index: 4000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: #f5f7fa;
}

.page-loading-card {
  width: min(360px, 88vw);
  padding: 34px 32px 26px;
  text-align: center;
  background: #ffffff;
  border: 1px solid #e8eaf6;
  border-radius: 18px;
  box-shadow: 0 18px 60px rgba(26, 35, 126, 0.18);
}

.page-loading-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 64px;
  height: 64px;
  margin: 0 auto 18px;
  border-radius: 50%;
  background: linear-gradient(135deg, #e8eaf6, #e3f2fd);
  color: #1a237e;
  font-size: 27px;
}

.page-loading-card h3 {
  margin: 0 0 6px;
  font-size: 17px;
  font-weight: 700;
  color: #1a237e;
}

.page-loading-card p {
  margin: 0 0 20px;
  font-size: 13px;
  color: #78909c;
}

.page-loading-track {
  height: 8px;
  overflow: hidden;
  background: #eceff1;
  border-radius: 999px;
}

.page-loading-bar {
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, #3949ab, #1a237e);
  transition: width 0.25s ease;
}

.page-loading-bar.indeterminate {
  width: 42%;
  animation: page-loading-slide 1.1s ease-in-out infinite;
}

@keyframes page-loading-slide {
  0% { transform: translateX(-130%); }
  100% { transform: translateX(330%); }
}

.page-loading-meta {
  min-height: 16px;
  margin-top: 8px;
  font-size: 12px;
  color: #90a4ae;
}

.page-loading-fade-enter-active,
.page-loading-fade-leave-active {
  transition: opacity 0.18s ease;
}

.page-loading-fade-enter-from,
.page-loading-fade-leave-to {
  opacity: 0;
}

@media (max-width: 900px) {
  .page-loading-mask {
    padding: 16px;
  }
  .page-loading-card {
    width: min(320px, 88vw);
    padding: 26px 20px 20px;
  }
  .page-loading-icon {
    width: 56px;
    height: 56px;
    margin-bottom: 14px;
    font-size: 24px;
  }
  .page-loading-card h3 {
    font-size: 16px;
  }
  .page-loading-card p {
    font-size: 12px;
  }
}
</style>
