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
        <div class="captcha-group">
          <div class="input-group captcha-input">
            <i class="fas fa-shield-alt"></i>
            <input type="text" placeholder="请输入验证码" v-model="captchaCode" maxlength="4" autocomplete="off" @focus="errorMsg = ''">
          </div>
          <button type="button" class="captcha-image" @click="loadCaptcha" :disabled="captchaLoading" title="点击刷新验证码">
            <img v-if="captchaImage" :src="captchaImage" alt="验证码">
            <span v-else>{{ captchaLoading ? '加载中...' : '点击刷新' }}</span>
          </button>
        </div>
        <p class="error-msg" v-if="errorMsg">{{ errorMsg }}</p>
        <div class="options">
          <label><input type="checkbox" v-model="remember"> 记住登录</label>
          <a href="javascript:void(0)" @click="forgotPwd">忘记密码？</a>
        </div>
        <div class="btn-row">
          <button class="login-btn" @click="handleLogin" :disabled="loading">
            <i v-if="loading" class="fas fa-spinner fa-spin"></i>
            {{ loading ? '登录中...' : '登 录' }}
          </button>
          <button class="register-btn" type="button" @click="openRegister" :disabled="loading">
            <i class="fas fa-user-plus"></i> 注册
          </button>
        </div>
      </div>
      <div class="footer-text">
        &copy; 2026 药品检验实验室 | 版本 {{ version }} | 符合GMP/GSP规范
      </div>
    </div>

    <!-- 注册申请弹窗 -->
    <div class="modal-mask" v-if="showRegister" @click.self="closeRegister">
      <div class="modal-card register-modal">
        <div class="modal-head">
          <h3><i class="fas fa-user-plus"></i> 注册申请</h3>
          <i class="fas fa-times modal-close" @click="closeRegister"></i>
        </div>
        <p class="modal-tip">注册信息将提交给管理员审批，审批通过后即可使用所填工号和密码登录。</p>
        <div class="modal-body">
          <div class="form-grid">
            <div class="field">
              <label>姓名 <span class="required">*</span></label>
              <input type="text" v-model="registerForm.name" placeholder="请输入真实姓名">
            </div>
            <div class="field">
              <label>工号 / 用户名 <span class="required">*</span></label>
              <input type="text" v-model="registerForm.username" placeholder="用于登录，提交后不可重复">
            </div>
            <div class="field">
              <label>密码 <span class="required">*</span></label>
              <input type="password" v-model="registerForm.password" placeholder="至少 6 位">
            </div>
            <div class="field">
              <label>确认密码 <span class="required">*</span></label>
              <input type="password" v-model="registerForm.confirmPassword" placeholder="再次输入密码">
            </div>
            <div class="field">
              <label>部门</label>
              <input type="text" v-model="registerForm.department" placeholder="如：理化检验科">
            </div>
            <div class="field">
              <label>职位</label>
              <input type="text" v-model="registerForm.position" placeholder="如：检验员">
            </div>
            <div class="field">
              <label>联系电话</label>
              <input type="text" v-model="registerForm.phone" placeholder="手机号码">
            </div>
            <div class="field">
              <label>邮箱</label>
              <input type="email" v-model="registerForm.email" placeholder="邮箱地址">
            </div>
            <div class="field field-full">
              <label>申请角色</label>
              <select v-model="registerForm.role">
                <option value="user">普通用户</option>
                <option value="inspector">检验员</option>
                <option value="data_admin">数据管理员</option>
              </select>
            </div>
          </div>
          <p class="modal-error" v-if="registerError">{{ registerError }}</p>
          <p class="modal-success" v-if="registerSuccess">{{ registerSuccess }}</p>
        </div>
        <div class="modal-foot">
          <button class="btn-cancel" @click="closeRegister">取消</button>
          <button class="btn-primary" @click="submitRegister" :disabled="registerSubmitting">
            <i v-if="registerSubmitting" class="fas fa-spinner fa-spin"></i>
            {{ registerSubmitting ? '提交中...' : '提交申请' }}
          </button>
        </div>
      </div>
    </div>

    <!-- 忘记密码弹窗 -->
    <div class="modal-mask" v-if="showForgot" @click.self="closeForgot">
      <div class="modal-card small-modal">
        <div class="modal-head">
          <h3><i class="fas fa-key"></i> 忘记密码</h3>
          <i class="fas fa-times modal-close" @click="closeForgot"></i>
        </div>
        <p class="modal-tip">提交申请后，管理员登录时会收到提醒，并在人员管理页面将密码重置为默认密码 123456。</p>
        <div class="modal-body">
          <div class="field">
            <label>用户名 / 工号</label>
            <input type="text" v-model="forgotUsername" placeholder="请输入需要重置密码的账号">
          </div>
          <p class="modal-error" v-if="forgotError">{{ forgotError }}</p>
          <p class="modal-success" v-if="forgotSuccess">{{ forgotSuccess }}</p>
        </div>
        <div class="modal-foot">
          <button class="btn-cancel" @click="closeForgot">取消</button>
          <button class="btn-primary" @click="submitForgot" :disabled="forgotSubmitting">
            <i v-if="forgotSubmitting" class="fas fa-spinner fa-spin"></i>
            {{ forgotSubmitting ? '提交中...' : '提交申请' }}
          </button>
        </div>
      </div>
    </div>

    <!-- 管理员登录后提醒：有待审批申请 -->
    <div class="modal-mask" v-if="showNotice" @click.self="dismissNotice">
      <div class="modal-card small-modal notice-modal">
        <div class="notice-icon"><i class="fas fa-bell"></i></div>
        <h3>您有 {{ noticeCount }} 条待处理申请</h3>
        <p>有新的注册申请或密码重置申请等待您审批，请前往人员管理页面处理。</p>
        <div class="modal-foot center">
          <button class="btn-cancel" @click="dismissNotice">稍后处理</button>
          <button class="btn-primary" @click="goApprove">去审批</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { login, fetchCaptcha, fetchUserPreferences, submitRegisterRequest, submitResetPasswordRequest } from '../utils/api.js'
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
const captchaId = ref('')
const captchaImage = ref('')
const captchaCode = ref('')
const captchaLoading = ref(false)

// 注册申请
const showRegister = ref(false)
const registerSubmitting = ref(false)
const registerError = ref('')
const registerSuccess = ref('')
const registerForm = ref({
  name: '', username: '', password: '', confirmPassword: '',
  department: '', position: '', phone: '', email: '', role: 'user'
})

// 忘记密码申请
const showForgot = ref(false)
const forgotSubmitting = ref(false)
const forgotError = ref('')
const forgotSuccess = ref('')
const forgotUsername = ref('')

// 管理员登录后待审批提醒
const showNotice = ref(false)
const noticeCount = ref(0)
const postLoginPath = ref('/dashboard')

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
  await loadCaptcha()
})

async function loadCaptcha() {
  captchaLoading.value = true
  captchaCode.value = ''
  try {
    const res = await fetchCaptcha()
    if (res.success) {
      captchaId.value = res.data.id
      captchaImage.value = res.data.image
    } else {
      captchaImage.value = ''
      errorMsg.value = res.message || '验证码加载失败，请点击刷新'
    }
  } catch {
    captchaImage.value = ''
    errorMsg.value = '验证码加载失败，请点击刷新'
  } finally {
    captchaLoading.value = false
  }
}

async function handleLogin() {
  if (!username.value.trim()) {
    errorMsg.value = '请输入用户名/工号'
    return
  }
  if (!password.value.trim()) {
    errorMsg.value = '请输入密码'
    return
  }
  if (!captchaCode.value.trim()) {
    errorMsg.value = '请输入验证码'
    return
  }
  if (!captchaId.value) {
    errorMsg.value = '验证码已失效，请点击图片刷新'
    await loadCaptcha()
    return
  }
  loading.value = true
  errorMsg.value = ''

  try {
    const res = await login(username.value.trim(), password.value, captchaId.value, captchaCode.value.trim())
    if (res.success) {
      localStorage.setItem('current_user', JSON.stringify(res.data))
      localStorage.setItem('auth_token', res.data.token)
      if (remember.value) {
        localStorage.setItem('remembered_user', username.value.trim())
      }
      postLoginPath.value = res.data.defaultPassword ? '/personnel' : '/dashboard'
      await loadUserPrefs()
      loading.value = false
      if (res.data.defaultPassword) {
        alert('您使用的是默认密码（123456），请修改密码以确保账户安全。')
      }
      // 管理员登录时若有待审批的账号申请，先弹出提醒
      if (res.data.role === 'admin' && Number(res.data.pendingRequestCount) > 0) {
        noticeCount.value = Number(res.data.pendingRequestCount)
        showNotice.value = true
        return
      }
      router.push(postLoginPath.value)
    } else {
      errorMsg.value = res.message || '用户名或密码错误'
      await loadCaptcha()
      loading.value = false
    }
  } catch {
    errorMsg.value = '网络错误，请稍后重试'
    await loadCaptcha()
    loading.value = false
  }
}

async function loadUserPrefs() {
  try {
    const res = await fetchUserPreferences()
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
  forgotError.value = ''
  forgotSuccess.value = ''
  forgotUsername.value = username.value.trim()
  showForgot.value = true
}

function openRegister() {
  registerError.value = ''
  registerSuccess.value = ''
  showRegister.value = true
}

function closeRegister() {
  if (registerSubmitting.value) return
  showRegister.value = false
}

function closeForgot() {
  if (forgotSubmitting.value) return
  showForgot.value = false
}

function resetRegisterForm() {
  registerForm.value = {
    name: '', username: '', password: '', confirmPassword: '',
    department: '', position: '', phone: '', email: '', role: 'user'
  }
}

async function submitRegister() {
  registerError.value = ''
  registerSuccess.value = ''
  const f = registerForm.value
  if (!f.name.trim()) { registerError.value = '请填写姓名'; return }
  if (!f.username.trim()) { registerError.value = '请填写工号/用户名'; return }
  if (!f.password) { registerError.value = '请设置密码'; return }
  if (f.password.length < 6) { registerError.value = '密码至少需要 6 位'; return }
  if (f.password !== f.confirmPassword) { registerError.value = '两次输入的密码不一致'; return }

  registerSubmitting.value = true
  try {
    const res = await submitRegisterRequest({
      name: f.name.trim(),
      username: f.username.trim(),
      password: f.password,
      confirmPassword: f.confirmPassword,
      department: f.department.trim(),
      position: f.position.trim(),
      phone: f.phone.trim(),
      email: f.email.trim(),
      role: f.role
    })
    if (res.success) {
      registerSuccess.value = res.message || '注册申请已提交，请等待管理员审批'
      resetRegisterForm()
    } else {
      registerError.value = res.message || '提交失败，请稍后重试'
    }
  } catch {
    registerError.value = '网络错误，请稍后重试'
  }
  registerSubmitting.value = false
}

async function submitForgot() {
  forgotError.value = ''
  forgotSuccess.value = ''
  if (!forgotUsername.value.trim()) {
    forgotError.value = '请输入用户名/工号'
    return
  }
  forgotSubmitting.value = true
  try {
    const res = await submitResetPasswordRequest(forgotUsername.value.trim())
    if (res.success) {
      forgotSuccess.value = res.message || '密码重置申请已提交，请等待管理员处理'
    } else {
      forgotError.value = res.message || '提交失败，请稍后重试'
    }
  } catch {
    forgotError.value = '网络错误，请稍后重试'
  }
  forgotSubmitting.value = false
}

function dismissNotice() {
  showNotice.value = false
  router.push(postLoginPath.value)
}

function goApprove() {
  showNotice.value = false
  router.push('/personnel')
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
.captcha-group {
  display: flex;
  gap: 10px;
  align-items: stretch;
  margin-bottom: 20px;
}
.captcha-group .input-group {
  margin-bottom: 0;
  flex: 1;
  min-width: 0;
}
.captcha-image {
  width: 140px;
  height: 48px;
  border: 2px solid #e3f2fd;
  border-radius: 12px;
  background: #f5f7ff;
  padding: 0;
  cursor: pointer;
  overflow: hidden;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: border-color 0.3s;
}
.captcha-image:hover:not(:disabled) {
  border-color: #1a237e;
}
.captcha-image img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.captcha-image span {
  font-size: 12px;
  color: #90a4ae;
}
.captcha-image:disabled {
  cursor: wait;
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
.btn-row {
  display: flex;
  gap: 12px;
}
.btn-row .login-btn {
  width: auto;
  flex: 1;
  letter-spacing: 2px;
}
.register-btn {
  flex: 0 0 120px;
  padding: 14px 12px;
  background: #fff;
  color: #1a237e;
  border: 2px solid #1a237e;
  border-radius: 12px;
  font-size: 15px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.3s;
}
.register-btn:hover:not(:disabled) {
  background: #e8eaf6;
  transform: translateY(-2px);
  box-shadow: 0 8px 20px rgba(26,35,126,0.18);
}
.register-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
.modal-mask {
  position: fixed;
  inset: 0;
  background: rgba(10, 20, 50, 0.55);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  z-index: 1000;
}
.modal-card {
  background: #fff;
  border-radius: 18px;
  width: 100%;
  max-width: 720px;
  max-height: 90vh;
  overflow-y: auto;
  box-sizing: border-box;
  box-shadow: 0 25px 80px rgba(0,0,0,0.35);
  padding: 26px 30px 24px;
  color: #37474f;
}
.modal-card.small-modal {
  max-width: 460px;
  text-align: center;
}
.modal-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 6px;
}
.modal-head h3 {
  font-size: 18px;
  color: #1a237e;
  margin: 0;
  display: flex;
  align-items: center;
  gap: 8px;
}
.modal-close {
  color: #90a4ae;
  cursor: pointer;
  font-size: 18px;
}
.modal-close:hover { color: #c62828; }
.modal-tip {
  font-size: 13px;
  color: #78909c;
  line-height: 1.6;
  margin: 0 0 18px;
  background: #f5f7ff;
  border-radius: 10px;
  padding: 10px 14px;
}
.modal-body { text-align: left; }
.form-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14px 16px;
}
.field { display: flex; flex-direction: column; gap: 5px; }
.field-full { grid-column: 1 / -1; }
.field label { font-size: 12.5px; font-weight: 600; color: #546e7a; }
.field .required { color: #e53935; }
.field input, .field select {
  padding: 10px 12px;
  border: 1.5px solid #e3f2fd;
  border-radius: 9px;
  font-size: 13.5px;
  outline: none;
  transition: all 0.2s;
  background: #fff;
  color: #37474f;
}
.field input:focus, .field select:focus {
  border-color: #1a237e;
  box-shadow: 0 0 0 3px rgba(26,35,126,0.1);
}
.modal-error {
  color: #c62828;
  font-size: 13px;
  margin: 12px 0 0;
  background: #ffebee;
  border-radius: 8px;
  padding: 8px 12px;
}
.modal-success {
  color: #2e7d32;
  font-size: 13px;
  margin: 12px 0 0;
  background: #e8f5e9;
  border-radius: 8px;
  padding: 8px 12px;
}
.modal-foot {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
  margin-top: 22px;
}
.modal-foot.center { justify-content: center; }
.btn-cancel {
  padding: 10px 20px;
  border: 1px solid #cfd8dc;
  background: #fff;
  color: #546e7a;
  border-radius: 10px;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}
.btn-cancel:hover { background: #f5f5f5; }
.btn-primary {
  padding: 10px 22px;
  border: none;
  background: linear-gradient(135deg, #1a237e, #3949ab);
  color: #fff;
  border-radius: 10px;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 7px;
}
.btn-primary:hover:not(:disabled) { box-shadow: 0 8px 20px rgba(26,35,126,0.28); }
.btn-primary:disabled { opacity: 0.65; cursor: not-allowed; }
.notice-modal { padding: 34px 34px 28px; }
.notice-icon {
  width: 62px;
  height: 62px;
  margin: 0 auto 14px;
  border-radius: 50%;
  background: #fff3e0;
  color: #ef6c00;
  font-size: 26px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.notice-modal h3 {
  font-size: 19px;
  color: #1a237e;
  margin: 0 0 10px;
}
.notice-modal p {
  font-size: 13.5px;
  color: #607d8b;
  line-height: 1.7;
  margin: 0;
}
.footer-text {
  margin-top: 30px;
  color: #90a4ae;
  font-size: 12px;
}
@media (max-width: 600px) {
  .login-page { padding: 16px; box-sizing: border-box; }
  .login-container { width: 100%; max-width: 480px; padding: 32px 20px; box-sizing: border-box; }
  .logo-section h1 { font-size: 19px; }
  .form-grid { grid-template-columns: 1fr; }
  .modal-mask { padding: 14px; }
  .modal-card { padding: 20px 18px; box-sizing: border-box; }
  .modal-foot { flex-wrap: wrap; }
  .btn-row { flex-direction: column; }
  .register-btn { flex: none; width: 100%; }
}
</style>
