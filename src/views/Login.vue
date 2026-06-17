<template>
  <div class="login-page">
    <div class="login-container">
      <div class="logo-section">
        <i class="fas fa-flask-vial"></i>
        <h1>药品检验实验室数据趋势分析系统</h1>
        <p>Pharmaceutical Testing Lab Data Trend Analysis System</p>
      </div>
      <div class="form" @keyup.enter="handleLogin">
        <div class="input-group">
          <i class="fas fa-user"></i>
          <input type="text" placeholder="请输入用户名 / 工号" v-model="username" @focus="errorMsg = ''">
        </div>
        <div class="input-group">
          <i class="fas fa-lock"></i>
          <input :type="showPassword ? 'text' : 'password'" placeholder="请输入密码" v-model="password" @focus="errorMsg = ''">
          <i class="fas" :class="showPassword ? 'fa-eye-slash' : 'fa-eye'" @click="showPassword = !showPassword"></i>
        </div>
        <p class="error-msg" v-if="errorMsg">{{ errorMsg }}</p>
        <div class="options">
          <label><input type="checkbox" v-model="remember"> 记住登录</label>
          <a href="javascript:void(0)" @click="forgotPwd">忘记密码？</a>
        </div>
        <button class="login-btn" @click="handleLogin" :disabled="loading">
          <i v-if="loading" class="fas fa-spinner fa-spin"></i>
          {{ loading ? '登录中...' : '登 录' }}
        </button>
      </div>
      <div class="footer-text">
        &copy; 2026 药品检验实验室 | 版本 {{ version }} | 符合GMP/GSP规范
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { login, fetchUserPreferences } from '../utils/api.js'
import { applyTheme } from '../theme.js'

const router = useRouter()
const route = useRoute()

const username = ref('')
const password = ref('')
const showPassword = ref(false)
const remember = ref(true)
const errorMsg = ref('')
const loading = ref(false)
const version = ref('v2.1.0')

onMounted(async () => {
  const saved = localStorage.getItem('remembered_user')
  if (saved) {
    username.value = saved
    password.value = ''
  }
  try {
    const r = await fetch('/version.txt')
    if (r.ok) version.value = (await r.text()).trim()
  } catch {}
})

async function handleLogin() {
  if (!username.value.trim()) {
    errorMsg.value = '请输入用户名/工号'
    return
  }
  if (!password.value.trim()) {
    errorMsg.value = '请输入密码'
    return
  }
  loading.value = true
  errorMsg.value = ''

  try {
    const res = await login(username.value.trim(), password.value)
    if (res.success) {
      localStorage.setItem('current_user', JSON.stringify(res.data))
      if (remember.value) {
        localStorage.setItem('remembered_user', username.value.trim())
      }
      if (res.data.defaultPassword) {
        alert('您使用的是默认密码（123456），请修改密码以确保账户安全。')
        await loadUserPrefs(username.value.trim())
        router.push('/personnel')
      } else {
        await loadUserPrefs(username.value.trim())
        router.push('/dashboard')
      }
    } else {
      errorMsg.value = res.message || '用户名或密码错误'
      loading.value = false
    }
  } catch {
    errorMsg.value = '网络错误，请稍后重试'
    loading.value = false
  }
}

async function loadUserPrefs(username) {
  try {
    const res = await fetchUserPreferences(username)
    if (res.success && res.data && res.data.theme) {
      localStorage.setItem('trend-prefs', JSON.stringify(res.data))
      applyTheme(res.data.theme)
    } else {
      applyTheme('default')
    }
  } catch {
    applyTheme('default')
  }
}

function forgotPwd() {
  alert('请联系系统管理员重置密码\n电话: 010-12345678')
}
</script>

<style scoped>
.login-page {
  min-height: 100vh;
  display: flex;
  justify-content: center;
  align-items: center;
  background: linear-gradient(135deg, #1a237e 0%, #283593 50%, #3949ab 100%);
}
.form { width: 100%; }
.login-container {
  background: rgba(255,255,255,0.95);
  border-radius: 20px;
  padding: 50px 60px;
  box-shadow: 0 25px 80px rgba(0,0,0,0.3);
  width: 480px;
  text-align: center;
}
.logo-section {
  margin-bottom: 35px;
}
.logo-section i {
  font-size: 60px;
  color: #1a237e;
  margin-bottom: 15px;
}
.logo-section h1 {
  font-size: 22px;
  color: #1a237e;
  font-weight: 700;
  letter-spacing: 1px;
}
.logo-section p {
  color: #78909c;
  font-size: 13px;
  margin-top: 5px;
}
.input-group {
  position: relative;
  margin-bottom: 20px;
}
.input-group i {
  position: absolute;
  left: 18px;
  top: 50%;
  transform: translateY(-50%);
  color: #1a237e;
  font-size: 16px;
}
.input-group input {
  width: 100%;
  padding: 14px 48px 14px 48px;
  border: 2px solid #e3f2fd;
  border-radius: 12px;
  font-size: 14px;
  transition: all 0.3s;
  outline: none;
  box-sizing: border-box;
}
.input-group .fa-eye, .input-group .fa-eye-slash {
  left: auto;
  right: 18px;
  cursor: pointer;
  color: #90a4ae;
}
.input-group .fa-eye:hover, .input-group .fa-eye-slash:hover {
  color: #1a237e;
}
.input-group input:focus {
  border-color: #1a237e;
  box-shadow: 0 0 0 4px rgba(26,35,126,0.1);
}
.error-msg {
  color: #c62828;
  font-size: 13px;
  margin-bottom: 12px;
  text-align: left;
}
.options {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 25px;
  font-size: 13px;
}
.options label {
  color: #546e7a;
  cursor: pointer;
}
.options a {
  color: #1a237e;
  text-decoration: none;
  font-weight: 600;
}
.login-btn {
  width: 100%;
  padding: 14px;
  background: linear-gradient(135deg, #1a237e, #3949ab);
  color: white;
  border: none;
  border-radius: 12px;
  font-size: 16px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.3s;
  letter-spacing: 2px;
}
.login-btn:hover:not(:disabled) {
  transform: translateY(-2px);
  box-shadow: 0 10px 30px rgba(26,35,126,0.3);
}
.login-btn:disabled {
  opacity: 0.7;
  cursor: not-allowed;
}
.footer-text {
  margin-top: 30px;
  color: #90a4ae;
  font-size: 12px;
}
</style>
