import express from 'express'
import mysql from 'mysql2/promise'
import cors from 'cors'
import bcrypt from 'bcrypt'
import crypto from 'node:crypto'
import mammoth from 'mammoth'
import jwt from 'jsonwebtoken'
import ExcelJS from 'exceljs'

const SALT_ROUNDS = 10
const JWT_SECRET = process.env.JWT_SECRET || 'trend-analysis-jwt-secret-' + Date.now()
const JWT_EXPIRES_IN = '24h'
const nowUTC = () => new Date().toISOString().slice(0, 19).replace('T', ' ')

const app = express()
const PORT = 3001

app.use(cors())
app.use(express.json({ limit: '30mb' }))

const PUBLIC_ROUTES = ['/api/login', '/api/captcha', '/api/auth/check', '/api/init-database', '/api/db-config', '/api/db-test-connection', '/api/db-init-status', '/api/account-requests/register', '/api/account-requests/reset-password']

function authenticate(req, res, next) {
  if (PUBLIC_ROUTES.includes(req.path)) return next()
  let token = null
  const authHeader = req.headers.authorization
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.split(' ')[1]
  } else if (req.query.token) {
    token = req.query.token
  }
  if (!token) {
    return res.status(401).json({ success: false, message: '未登录，请先登录' })
  }
  try {
    req.user = jwt.verify(token, JWT_SECRET)
    next()
  } catch {
    return res.status(401).json({ success: false, message: '登录已过期，请重新登录' })
  }
}

function isAdminRole(role) {
  return role === 'admin' || role === '管理员'
}

function isDataManagerRole(role) {
  return isAdminRole(role) || role === 'data_admin' || role === '数据管理员'
}

function requireAdmin(req, res, next) {
  if (!isAdminRole(req.user.role)) {
    return res.status(403).json({ success: false, message: '仅管理员可执行此操作' })
  }
  next()
}

function requireDataManager(req, res, next) {
  if (!isDataManagerRole(req.user.role)) {
    return res.status(403).json({ success: false, message: '仅管理员或数据管理员可执行此操作' })
  }
  next()
}

function getRequestUserName(user) {
  if (!user) return ''
  return String(user.real_name || user.username || '').trim()
}

let dbConfig = {
  host: '172.18.0.5',
  user: 'root',
  password: '',
  database: 'lab_trend',
  port: 3306,
  charset: 'UTF8MB4_UNICODE_CI',
  waitForConnections: true,
  connectionLimit: 10,
  dateStrings: true
}
const DB_CONFIG_PATH = path.join(path.dirname(fileURLToPath(import.meta.url)), 'db.config.json')
try {
  if (fs.existsSync(DB_CONFIG_PATH)) {
    const external = JSON.parse(fs.readFileSync(DB_CONFIG_PATH, 'utf-8'))
    dbConfig = { ...dbConfig, ...external }
  }
} catch {}
const pool = mysql.createPool(dbConfig)

process.on('unhandledRejection', (err) => {
  console.error('Unhandled rejection:', err.message)
})

async function migratePlainPasswords() {
  try {
    const [rows] = await pool.execute('SELECT id, password FROM users WHERE password NOT LIKE \'$2b$%\'')
    for (const row of rows) {
      const plainPw = String(row.password).trim()
      const hashed = await bcrypt.hash(plainPw, SALT_ROUNDS)
      if (!bcrypt.compareSync(plainPw, hashed)) {
        console.warn(`Hash verification failed for user id=${row.id}, skipping`)
        continue
      }
      await pool.execute('UPDATE users SET password = ? WHERE id = ?', [hashed, row.id])
    }
    if (rows.length) console.log(`Migrated ${rows.length} plain-text passwords to bcrypt`)
  } catch (e) { /* skip if column/table issue */ }
}

migratePlainPasswords()

// 验证用户是否存在（用于客户端校验登录状态）
app.get('/api/auth/check', async (req, res) => {
  try {
    const { username } = req.query
    if (!username) { res.json({ exists: false }); return }
    const [rows] = await pool.execute('SELECT id FROM users WHERE username = ?', [username])
    res.json({ exists: rows.length > 0 })
  } catch (error) {
    res.json({ exists: false })
  }
})

// 登录验证
// 暴力登录防护（内存记录）
const loginAttempts = new Map()

function checkBruteForce(ip) {
  const record = loginAttempts.get(ip)
  if (!record) return null
  const elapsed = Date.now() - record.firstAttempt
  if (elapsed > 5 * 60 * 1000) {
    loginAttempts.delete(ip)
    return null
  }
  if (record.count >= 5) {
    const remaining = Math.ceil((5 * 60 * 1000 - elapsed) / 1000 / 60)
    return remaining
  }
  return null
}

function recordFailedAttempt(ip) {
  const record = loginAttempts.get(ip)
  if (!record || Date.now() - record.firstAttempt > 5 * 60 * 1000) {
    loginAttempts.set(ip, { count: 1, firstAttempt: Date.now() })
  } else {
    record.count++
  }
}

// 登录图形验证码（服务端生成、一次性、5 分钟有效）
const CAPTCHA_TTL = 5 * 60 * 1000
const captchaStore = new Map()

function pruneCaptchas() {
  const now = Date.now()
  for (const [id, item] of captchaStore) {
    if (item.expiresAt <= now) captchaStore.delete(id)
  }
  if (captchaStore.size > 5000) {
    const overflow = captchaStore.size - 5000
    let removed = 0
    for (const id of captchaStore.keys()) {
      captchaStore.delete(id)
      if (++removed >= overflow) break
    }
  }
}

function hashCaptcha(code) {
  return crypto.createHash('sha256').update(String(code).toUpperCase()).digest('hex')
}

// 5x7 点阵字模，用于把验证码绘制成位图，避免字符以文本形式暴露在响应中
const CAPTCHA_FONT = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  J: ['00111', '00010', '00010', '00010', '00010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '10101', '01010'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  2: ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  3: ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  4: ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  5: ['11111', '10000', '10000', '11110', '00001', '00001', '11110'],
  6: ['01110', '10000', '10000', '11110', '10001', '10001', '01110'],
  7: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  8: ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  9: ['01110', '10001', '10001', '01111', '00001', '00001', '01110']
}

function makeCaptchaImage(code) {
  const rand = (min, max) => crypto.randomInt(min, max + 1)
  const width = 140, height = 48, scale = 5
  const bg = [245, 247, 255]
  const colors = [[26,35,126], [40,53,147], [57,73,171], [0,105,92], [74,20,140], [191,54,12]]
  const soften = (c) => [
    Math.round(c[0] * 0.25 + bg[0] * 0.75),
    Math.round(c[1] * 0.25 + bg[1] * 0.75),
    Math.round(c[2] * 0.25 + bg[2] * 0.75)
  ]
  const buf = Buffer.alloc(width * height * 3)
  for (let i = 0; i < buf.length; i += 3) { buf[i] = bg[0]; buf[i + 1] = bg[1]; buf[i + 2] = bg[2] }

  const setPixel = (x, y, color) => {
    x = Math.round(x); y = Math.round(y)
    if (x < 0 || x >= width || y < 0 || y >= height) return
    const p = (y * width + x) * 3
    buf[p] = color[0]; buf[p + 1] = color[1]; buf[p + 2] = color[2]
  }
  const drawLine = (x0, y0, x1, y1, color, thickness = 1) => {
    const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0)
    const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1
    let err = dx - dy
    while (true) {
      for (let ox = 0; ox < thickness; ox++) for (let oy = 0; oy < thickness; oy++) setPixel(x0 + ox, y0 + oy, color)
      if (x0 === x1 && y0 === y1) break
      const e2 = 2 * err
      if (e2 > -dy) { err -= dy; x0 += sx }
      if (e2 < dx) { err += dx; y0 += sy }
    }
  }

  // 干扰线
  for (let i = 0; i < 3; i++) {
    const c = colors[rand(0, colors.length - 1)]
    drawLine(rand(0, 20), rand(0, height - 1), rand(width - 20, width - 1), rand(0, height - 1), soften(c), 1)
  }
  // 噪点
  for (let i = 0; i < 55; i++) {
    const c = colors[rand(0, colors.length - 1)]
    setPixel(rand(0, width - 1), rand(0, height - 1), soften(c))
  }

  // 绘制字符（带轻微旋转和位置抖动）
  for (let i = 0; i < code.length; i++) {
    const glyph = CAPTCHA_FONT[code[i]]
    if (!glyph) continue
    const color = colors[rand(0, colors.length - 1)]
    const angle = rand(-12, 12) * Math.PI / 180
    const cos = Math.cos(angle), sin = Math.sin(angle)
    const baseX = 4 + i * 33 + rand(-2, 2)
    const baseY = 7 + rand(-2, 2)
    const gw = 5 * scale, gh = 7 * scale
    const cx = baseX + gw / 2, cy = baseY + gh / 2
    for (let gy = 0; gy < 7; gy++) {
      for (let gx = 0; gx < 5; gx++) {
        if (glyph[gy][gx] !== '1') continue
        for (let py = 0; py < scale; py++) {
          for (let px = 0; px < scale; px++) {
            const lx = gx * scale + px + 0.5 - gw / 2
            const ly = gy * scale + py + 0.5 - gh / 2
            setPixel(cx + lx * cos - ly * sin, cy + lx * sin + ly * cos, color)
          }
        }
      }
    }
  }

  // 输出 24 位 BMP
  const rowSize = Math.floor((24 * width + 31) / 32) * 4
  const pixelSize = rowSize * height
  const fileSize = 54 + pixelSize
  const bmp = Buffer.alloc(fileSize)
  bmp.write('BM', 0)
  bmp.writeUInt32LE(fileSize, 2)
  bmp.writeUInt32LE(54, 10)
  bmp.writeUInt32LE(40, 14)
  bmp.writeInt32LE(width, 18)
  bmp.writeInt32LE(height, 22)
  bmp.writeUInt16LE(1, 26)
  bmp.writeUInt16LE(24, 28)
  bmp.writeUInt32LE(pixelSize, 34)
  for (let y = 0; y < height; y++) {
    const src = (height - 1 - y) * width * 3
    const dst = 54 + y * rowSize
    for (let x = 0; x < width; x++) {
      bmp[dst + x * 3] = buf[src + x * 3 + 2]
      bmp[dst + x * 3 + 1] = buf[src + x * 3 + 1]
      bmp[dst + x * 3 + 2] = buf[src + x * 3]
    }
  }
  return 'data:image/bmp;base64,' + bmp.toString('base64')
}

function verifyCaptcha(id, code) {
  const entry = captchaStore.get(id)
  // 一次性使用：无论对错都立即失效，防止重复尝试
  captchaStore.delete(id)
  if (!entry || entry.expiresAt <= Date.now()) return { ok: false, message: '验证码已失效，请刷新后重试' }
  const expected = Buffer.from(entry.hash, 'hex')
  const actual = Buffer.from(hashCaptcha(code || ''), 'hex')
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
    return { ok: false, message: '验证码错误，请重新输入' }
  }
  return { ok: true }
}

app.get('/api/captcha', (req, res) => {
  pruneCaptchas()
  const charset = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let code = ''
  for (let i = 0; i < 4; i++) code += charset[crypto.randomInt(0, charset.length)]
  const id = crypto.randomUUID()
  captchaStore.set(id, { hash: hashCaptcha(code), expiresAt: Date.now() + CAPTCHA_TTL })
  res.set('Cache-Control', 'no-store')
  res.json({
    success: true,
    data: {
      id,
      image: makeCaptchaImage(code),
      expiresIn: CAPTCHA_TTL / 1000
    }
  })
})

app.post('/api/login', async (req, res) => {
  try {
    const { username, password, captchaId, captchaCode } = req.body
    const ip = req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.ip || req.socket.remoteAddress

    // 暴力登录防护
    const lockRemaining = checkBruteForce(ip)
    if (lockRemaining !== null) {
      return res.json({ success: false, message: `登录尝试过于频繁，请 ${lockRemaining} 分钟后再试` })
    }

    // 人工验证码校验
    if (!captchaId || !captchaCode) {
      return res.json({ success: false, message: '请输入验证码' })
    }
    const captcha = verifyCaptcha(captchaId, captchaCode)
    if (!captcha.ok) {
      return res.json({ success: false, message: captcha.message })
    }

    const [rows] = await pool.execute(
      'SELECT id, username, password, real_name, role FROM users WHERE username = ?',
      [username]
    )
    if (rows.length > 0 && await bcrypt.compare(password, rows[0].password)) {
      loginAttempts.delete(ip)
      await pool.execute(
        'INSERT INTO login_logs (username, login_time, ip_address, success) VALUES (?, ?, ?, 1)',
        [username, nowUTC(), ip]
      )
      const { password: _, ...data } = rows[0]
      data.defaultPassword = password === '123456'
      data.token = jwt.sign(
        { username: rows[0].username, role: rows[0].role, real_name: rows[0].real_name },
        JWT_SECRET,
        { expiresIn: JWT_EXPIRES_IN }
      )
      // 管理员登录时返回待审批的账号申请数量，用于登录后提醒
      if (isAdminRole(rows[0].role)) {
        try {
          await ensureAccountRequestsTable()
          const [[{ pendingCount }]] = await pool.execute(
            "SELECT COUNT(*) AS pendingCount FROM account_requests WHERE status = 'pending'"
          )
          data.pendingRequestCount = pendingCount
        } catch {
          data.pendingRequestCount = 0
        }
      }
      res.json({ success: true, data })
    } else {
      const reason = rows.length === 0 ? '用户不存在' : '密码错误'
      recordFailedAttempt(ip)
      await pool.execute(
        'INSERT INTO login_logs (username, login_time, ip_address, success, fail_reason) VALUES (?, ?, ?, 0, ?)',
        [username, nowUTC(), ip, reason]
      )
      res.json({ success: false, message: '用户名或密码错误' })
    }
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

// === 账号申请（注册 / 忘记密码）===
// 用户提交申请，管理员在人员管理页面审批；不开放自助注册，避免直接写库。
const ACCOUNT_REQUEST_ROLES = ['user', 'inspector', 'data_admin']
const accountRequestThrottle = new Map()
const ACCOUNT_REQUEST_WINDOW = 10 * 60 * 1000
const ACCOUNT_REQUEST_LIMIT = 8

function cleanRequestField(value, maxLength) {
  if (value === undefined || value === null) return ''
  const s = String(value).trim()
  return maxLength ? s.slice(0, maxLength) : s
}

function checkAccountRequestThrottle(key) {
  const now = Date.now()
  const record = accountRequestThrottle.get(key)
  if (!record || now - record.first > ACCOUNT_REQUEST_WINDOW) {
    accountRequestThrottle.set(key, { count: 1, first: now })
    return null
  }
  if (record.count >= ACCOUNT_REQUEST_LIMIT) {
    return Math.max(1, Math.ceil((ACCOUNT_REQUEST_WINDOW - (now - record.first)) / 60000))
  }
  record.count++
  return null
}

function requestClientIp(req) {
  return req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.ip || req.socket.remoteAddress || 'unknown'
}

// 提交注册申请（无需登录）
app.post('/api/account-requests/register', async (req, res) => {
  try {
    if (!(await ensureAccountRequestsTable())) {
      return res.status(500).json({ success: false, message: '申请数据表初始化失败，请稍后重试' })
    }
    const waitMinutes = checkAccountRequestThrottle('register:' + requestClientIp(req))
    if (waitMinutes !== null) {
      return res.json({ success: false, message: `提交过于频繁，请 ${waitMinutes} 分钟后再试` })
    }
    const body = req.body || {}
    const username = cleanRequestField(body.username, 50)
    const realName = cleanRequestField(body.name ?? body.real_name, 50)
    const department = cleanRequestField(body.department, 50)
    const position = cleanRequestField(body.position, 50)
    const phone = cleanRequestField(body.phone, 20)
    const email = cleanRequestField(body.email, 100)
    let role = cleanRequestField(body.role, 20) || 'user'
    if (!ACCOUNT_REQUEST_ROLES.includes(role)) role = 'user'
    const password = body.password === undefined || body.password === null ? '' : String(body.password)
    const confirmPassword = body.confirmPassword ?? body.confirm_password
    const confirm = confirmPassword === undefined || confirmPassword === null ? '' : String(confirmPassword)

    if (!realName) return res.json({ success: false, message: '请填写姓名' })
    if (!username) return res.json({ success: false, message: '请填写工号/用户名' })
    if (!/^[A-Za-z0-9_.@-]{2,50}$/.test(username)) {
      return res.json({ success: false, message: '工号/用户名只能包含字母、数字及 _ . @ -，长度 2-50 位' })
    }
    if (password.length < 6) return res.json({ success: false, message: '密码至少需要 6 位' })
    if (password !== confirm) return res.json({ success: false, message: '两次输入的密码不一致' })

    const [existingUsers] = await pool.execute('SELECT id FROM users WHERE username = ?', [username])
    if (existingUsers.length) return res.json({ success: false, message: '该工号/用户名已存在，请直接登录' })
    const [pending] = await pool.execute(
      "SELECT id FROM account_requests WHERE type = 'register' AND username = ? AND status = 'pending'",
      [username]
    )
    if (pending.length) return res.json({ success: false, message: '该工号已提交注册申请，请等待管理员审批' })

    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS)
    await pool.execute(
      `INSERT INTO account_requests
        (type, username, real_name, department, position, phone, email, role, password_hash, status, created_at)
       VALUES ('register', ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
      [username, realName, department || null, position || null, phone || null, email || null, role, passwordHash, nowUTC()]
    )
    res.json({ success: true, message: '注册申请已提交，管理员审批通过后即可使用该工号和密码登录' })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

// 提交忘记密码申请（无需登录）
app.post('/api/account-requests/reset-password', async (req, res) => {
  try {
    if (!(await ensureAccountRequestsTable())) {
      return res.status(500).json({ success: false, message: '申请数据表初始化失败，请稍后重试' })
    }
    const waitMinutes = checkAccountRequestThrottle('reset:' + requestClientIp(req))
    if (waitMinutes !== null) {
      return res.json({ success: false, message: `提交过于频繁，请 ${waitMinutes} 分钟后再试` })
    }
    const username = cleanRequestField(req.body && req.body.username, 50)
    if (!username) return res.json({ success: false, message: '请输入用户名/工号' })

    const [users] = await pool.execute('SELECT id, real_name FROM users WHERE username = ?', [username])
    if (!users.length) return res.json({ success: false, message: '该用户名不存在，请核对后重试' })

    const [pending] = await pool.execute(
      "SELECT id FROM account_requests WHERE type = 'reset_password' AND username = ? AND status = 'pending'",
      [username]
    )
    if (!pending.length) {
      await pool.execute(
        `INSERT INTO account_requests
          (type, username, real_name, role, status, created_at)
         VALUES ('reset_password', ?, ?, NULL, 'pending', ?)`,
        [username, users[0].real_name || null, nowUTC()]
      )
    }
    res.json({ success: true, message: '密码重置申请已提交，管理员处理后会重置为默认密码 123456' })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

function verifyToken(req) {
  const authHeader = req.headers.authorization
  if (authHeader && authHeader.startsWith('Bearer ')) {
    try { return jwt.verify(authHeader.split(' ')[1], JWT_SECRET) } catch { return null }
  }
  if (req.query.token) {
    try { return jwt.verify(req.query.token, JWT_SECRET) } catch { return null }
  }
  return null
}

app.get('/api/reports/download/:id', async (req, res) => {
  const user = verifyToken(req)
  if (!user) return res.status(401).send('未登录')
  try {
    const [rows] = await pool.execute('SELECT filename, original_name FROM reports WHERE id = ?', [req.params.id])
    if (!rows.length) return res.status(404).send('报告不存在')
    const filePath = path.join(uploadDir, rows[0].filename)
    if (!fs.existsSync(filePath)) return res.status(404).send('文件不存在')
    const originalName = rows[0].original_name || rows[0].filename
    const ext = path.extname(rows[0].filename || originalName).toLowerCase()
    const mimeMap = { '.pdf': 'application/pdf', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png' }
    res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(originalName)}`)
    res.setHeader('Content-Type', mimeMap[ext] || 'application/octet-stream')
    res.sendFile(filePath)
  } catch { res.status(500).send('服务器错误') }
})

app.get('/api/quality-standard/files/serve/:fileId', async (req, res) => {
  const user = verifyToken(req)
  if (!user) return res.status(401).send('未登录')
  try {
    const [rows] = await pool.execute('SELECT filename, original_name FROM quality_standard_files WHERE id = ?', [req.params.fileId])
    if (!rows.length) return res.status(404).send('文件不存在')
    const filePath = path.join(tsDir, rows[0].filename)
    if (!fs.existsSync(filePath)) return res.status(404).send('文件不存在')
    const originalName = rows[0].original_name || rows[0].filename
    const ext = path.extname(originalName).toLowerCase()
    const mimeMap = { '.pdf': 'application/pdf', '.doc': 'application/msword', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png' }
    res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(originalName)}`)
    res.setHeader('Content-Type', mimeMap[ext] || 'application/octet-stream')
    res.sendFile(filePath)
  } catch { res.status(500).send('服务器错误') }
})

// 以下所有路由需要登录认证
app.use(authenticate)

// 获取登录记录
app.get('/api/login-logs', requireAdmin, async (req, res) => {
  try {
    const pageLimit = Math.min(parseInt(req.query.limit) || 100, 500)
    const pageOffset = parseInt(req.query.offset) || 0
    const [rows] = await pool.query(
      'SELECT id, username, login_time, ip_address, success, fail_reason FROM login_logs ORDER BY login_time DESC LIMIT ? OFFSET ?',
      [pageLimit, pageOffset]
    )
    const [[{ total }]] = await pool.query('SELECT COUNT(*) as total FROM login_logs')
    res.json({ success: true, data: rows, total })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

// 获取统计数据
app.get('/api/stats', async (req, res) => {
  try {
    const [[{ drugCount }]] = await pool.execute('SELECT COUNT(*) as drugCount FROM drugs')
    const [[{ itemCount }]] = await pool.execute("SELECT COUNT(*) as itemCount FROM test_data WHERE drug_id IS NOT NULL OR test_item_id IS NOT NULL")
    const [[{ warnCount }]] = await pool.execute("SELECT COUNT(*) as warnCount FROM test_data WHERE status = 'warn'")
    const [[{ failCount }]] = await pool.execute("SELECT COUNT(*) as failCount FROM test_data WHERE status = 'fail'")
    const [[{ ootCount }]] = await pool.execute('SELECT COUNT(*) as ootCount FROM test_data WHERE oot = 1')

    res.json({
      success: true,
      data: {
        drugCount,
        itemCount,
        warnCount,
        failCount,
        ootCount
      }
    })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

// 获取品种-项目检验数据列表
app.get('/api/test-data', async (req, res) => {
  try {
    const { drugId, drugName, project, status } = req.query
    
    let sql = `
      SELECT td.id, td.drug_id, td.test_item_id,
             d.name as drug_name, d.approval_number, d.spec,
             COALESCE(ti_drug.name, ti.name) as test_item,
             COALESCE(ti_drug.unit, ti.unit) as unit,
             COALESCE(ti_drug.lower_limit, ti.lower_limit) as lower_limit,
             COALESCE(ti_drug.upper_limit, ti.upper_limit) as upper_limit,
             td.result, td.status, td.batch_number,
             td.report_date as test_date, td.tester, td.oot
      FROM test_data td
      JOIN drugs d ON td.drug_id = d.id
      JOIN test_items ti ON td.test_item_id = ti.id
      LEFT JOIN test_items ti_drug ON ti_drug.name = ti.name AND ti_drug.drug_id = td.drug_id
      WHERE 1=1
    `
    const params = []

    if (drugId) {
      sql += ' AND td.drug_id = ?'
      params.push(drugId)
    }
    if (drugName) {
      sql += ' AND d.name LIKE ?'
      params.push(`%${drugName}%`)
    }
    if (project && project !== '全部项目') {
      sql += ' AND COALESCE(ti_drug.name, ti.name) = ?'
      params.push(project)
    }
    if (status && status !== '全部') {
      if (status === 'OOT') {
        sql += ' AND td.oot = 1'
      } else {
        sql += ' AND td.status = ?'
        params.push(status === '预警' ? 'warn' : status === '不合格' ? 'fail' : status.toLowerCase())
      }
    }

    sql += ' ORDER BY td.report_date DESC'

    const [rows] = await pool.execute(sql, params)

    // 计算每个品种-项目的合格率
    const passRateMap = {}
    for (const row of rows) {
      const key = `${row.drug_id}_${row.test_item_id}`
      if (!passRateMap[key]) passRateMap[key] = { total: 0, pass: 0 }
      passRateMap[key].total++
      if (row.status === 'pass') passRateMap[key].pass++
    }

    const data = rows.map(row => {
      const key = `${row.drug_id}_${row.test_item_id}`
      const pr = passRateMap[key]
      const progressPct = pr ? Math.round((pr.pass / pr.total) * 100) : 0
      
      let trendClass = 'stable'
      let trendText = '稳定'
      if (row.status === 'pass') { trendClass = 'up'; trendText = '上升' }
      if (row.status === 'fail') { trendClass = 'down'; trendText = '超标' }

      const isPct = row.unit === '%'
      const fmtLim = (v) => String(v).replace(/%/g, '') + (isPct ? '%' : '')
      const fmtRange = () => {
        const lo = row.lower_limit, hi = row.upper_limit
        if (lo && hi) return `${fmtLim(lo)} ~ ${fmtLim(hi)}`
        if (lo) return `≥ ${fmtLim(lo)}`
        if (hi) return `≤ ${fmtLim(hi)}`
        return '应符合规定'
      }
      const fmtResult = (v) => {
        if (!isPct) return v
        const n = parseFloat(v)
        return isNaN(n) ? v : String(parseFloat((n * 100).toFixed(10))) + '%'
      }

      return {
        id: row.id,
        drug_id: row.drug_id,
        batch_number: row.batch_number,
        name: row.drug_name,
        approval: row.approval_number,
        spec: row.spec,
        project: row.test_item,
        testDate: row.test_date ? (() => { const d = new Date(row.test_date); return isNaN(d.getTime()) ? String(row.test_date) : `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}` })() : '',
        range: fmtRange(),
        result: fmtResult(row.result),
        oot: !!row.oot,
        progressPct: Math.round(progressPct),
        progressClass: row.status === 'pass' ? 'green' : row.status === 'warn' ? 'orange' : 'red',
        progressColor: row.status === 'pass' ? '#2e7d32' : row.status === 'warn' ? '#ef6c00' : '#c62828',
        trendClass,
        trendIcon: trendClass === 'up' ? 'fas fa-arrow-up' : trendClass === 'down' ? 'fas fa-arrow-down' : 'fas fa-minus',
        trendText,
        statusClass: row.status === 'pass' ? 'status-pass' : row.status === 'warn' ? 'status-warn' : 'status-fail',
        statusText: row.status === 'pass' ? '合格' : row.status === 'warn' ? '预警' : '不合格'
      }
    })

    res.json({ success: true, data })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

// 数据管理 - 获取检验数据（支持品种和年份筛选，仅浏览；写操作仍由数据管理员控制）
app.get('/api/test-data/manage', async (req, res) => {
  try {
    const { drugId, testItemId, year } = req.query
    let sql = `
      SELECT td.*, d.name as drug_name, d.spec as drug_spec,
             COALESCE(ti_drug.name, ti.name) as test_item_name,
             COALESCE(ti_drug.unit, ti.unit) as unit,
             COALESCE(ti_drug.lower_limit, ti.lower_limit) as lower_limit,
             COALESCE(ti_drug.upper_limit, ti.upper_limit) as upper_limit
      FROM test_data td
      LEFT JOIN drugs d ON td.drug_id = d.id
      LEFT JOIN test_items ti ON td.test_item_id = ti.id
      LEFT JOIN test_items ti_drug ON ti_drug.name = ti.name AND ti_drug.drug_id = td.drug_id
      WHERE 1=1
    `
    const params = []
    if (drugId) { sql += ' AND td.drug_id = ?'; params.push(drugId) }
    if (testItemId) { sql += ' AND td.test_item_id = ?'; params.push(testItemId) }
    if (year) { sql += ' AND YEAR(td.report_date) = ?'; params.push(year) }
    sql += ' ORDER BY td.report_date DESC, td.id DESC'

    const [rows] = await pool.execute(sql, params)
    const fmtDate = (d) => {
      if (!d) return ''
      if (typeof d === 'string') return d.slice(0, 10)
      try { const dt = new Date(d); if (isNaN(dt.getTime())) return String(d); return `${dt.getFullYear()}-${String(dt.getMonth()+1).padStart(2,'0')}-${String(dt.getDate()).padStart(2,'0')}` }
      catch { return String(d) }
    }
    res.json({ success: true, data: rows.map(r => {
      const fmtPct = (v) => {
        if (r.unit !== '%') return v
        const n = parseFloat(v)
        return isNaN(n) ? v : String(parseFloat((n * 100).toFixed(10)))
      }
      return { ...r, test_date: fmtDate(r.test_date), report_date: fmtDate(r.report_date), result: fmtPct(r.result) }
    }) })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

// 将 test_data 查询结果转换为前端透视表所需格式（批次详情 / 检验台账共用）
function mapTestDataRow(h) {
  const fmtDate = (v) => {
    if (!v) return ''
    const d = new Date(v)
    if (isNaN(d.getTime())) return String(v)
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`
  }
  const fmtLim = (v, isPct) => {
    if (v === null || v === undefined || v === '') return ''
    return isPct ? String(v).replace(/%/g, '') : String(v)
  }

  const isPct = h.unit === '%'
  const num = h.result === '未检出' ? 0 : parseFloat(h.result)
  const rawRaw = isNaN(num) ? null : num
  const rawValue = isPct && rawRaw !== null ? parseFloat((rawRaw * 100).toFixed(10)) : rawRaw
  const result = isPct && rawValue !== null ? String(parseFloat(rawValue.toFixed(4))) : (h.result || '')

  const lo = h.lower_limit, hi = h.upper_limit
  let range = ''
  if (lo && hi) range = `${fmtLim(lo, isPct)} ~ ${fmtLim(hi, isPct)}` + (isPct ? '%' : '')
  else if (lo) range = `≥ ${fmtLim(lo, isPct)}` + (isPct ? '%' : '')
  else if (hi) range = `≤ ${fmtLim(hi, isPct)}` + (isPct ? '%' : '')
  else range = '应符合规定'

  let statusClass = 'green', statusText = '合格'
  if (rawValue !== null) {
    if (hi !== null && hi !== '' && rawValue > parseFloat(hi)) { statusClass = 'red'; statusText = '不合格' }
    else if (lo !== null && lo !== '' && rawValue < parseFloat(lo)) { statusClass = 'red'; statusText = '不合格' }
  } else if (h.status === 'fail') { statusClass = 'red'; statusText = '不合格' }
  else if (h.status === 'warn') { statusClass = 'orange'; statusText = '预警' }

  return {
    id: h.id,
    testItemId: h.test_item_id,
    testItem: h.test_item_name || '-',
    batch: h.batch_number,
    reportNumber: h.report_number || '',
    samplingDate: fmtDate(h.sampling_date),
    reportDate: fmtDate(h.report_date),
    result,
    unit: h.unit || '',
    range,
    packagingSpec: h.packaging_spec || '',
    representativeQuantity: h.representative_quantity || '',
    manufacturer: h.manufacturer || '',
    tester: h.tester || '',
    statusClass,
    statusText,
    oot: !!h.oot
  }
}

// 按品种+批号获取该批次全部检验项目数据（趋势详情点击批号）
app.get('/api/test-data/batch', async (req, res) => {
  try {
    const { drugId, drugName, batch } = req.query
    if (!batch) return res.json({ success: false, message: '请提供批号' })
    if (!drugId && !drugName) return res.json({ success: false, message: '请提供品种ID或名称' })

    let sql = `
      SELECT td.*, ti.name as test_item_name, ti.unit, ti.lower_limit, ti.upper_limit,
             d.name as drug_name, d.spec as drug_spec
      FROM test_data td
      LEFT JOIN drugs d ON td.drug_id = d.id
      LEFT JOIN test_items ti ON td.test_item_id = ti.id
      WHERE td.batch_number = ?
    `
    const params = [batch]
    if (drugId) { sql += ' AND td.drug_id = ?'; params.push(drugId) }
    else { sql += ' AND d.name = ?'; params.push(drugName) }
    sql += ' ORDER BY td.test_item_id ASC, td.report_date ASC, td.id ASC'
    const [rows] = await pool.execute(sql, params)

    const data = rows.map(mapTestDataRow)

    res.json({
      success: true,
      data: {
        drugName: rows.length ? rows[0].drug_name : '',
        drugSpec: rows.length ? (rows[0].drug_spec || '') : '',
        batch,
        count: data.length,
        rows: data
      }
    })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

// 数据管理 - 检验台账：按品种展示多批次全项目数据（所有登录用户可查看）
app.get('/api/test-data/ledger', async (req, res) => {
  try {
    const { drugId, year } = req.query
    if (!drugId) return res.json({ success: false, message: '请先选择品种' })

    let sql = `
      SELECT td.*, ti.name as test_item_name, ti.unit, ti.lower_limit, ti.upper_limit,
             d.name as drug_name, d.spec as drug_spec
      FROM test_data td
      LEFT JOIN drugs d ON td.drug_id = d.id
      LEFT JOIN test_items ti ON td.test_item_id = ti.id
      WHERE td.drug_id = ?
    `
    const params = [drugId]
    if (year) { sql += ' AND YEAR(td.report_date) = ?'; params.push(year) }
    sql += ' ORDER BY td.test_item_id ASC, td.report_date DESC, td.id ASC'
    const [rows] = await pool.execute(sql, params)

    // 批次的厂检/自检报告附件：与「检验报告管理」共用 reports 表，
    // 因此无论先上传报告还是先导入数据，都能按 品种 + 批号 + 类型 自动匹配。
    const [attachments] = await pool.execute(
      `SELECT id, batch_number, report_type, original_name, file_size, created_at
       FROM reports
       WHERE drug_id = ? AND batch_number IS NOT NULL AND batch_number <> ''
       ORDER BY created_at ASC, id ASC`,
      [drugId]
    )
    const attachmentMap = new Map()
    for (const a of attachments) {
      const key = String(a.batch_number).trim()
      if (!key) continue
      if (!attachmentMap.has(key)) attachmentMap.set(key, {})
      attachmentMap.get(key)[a.report_type === 'self' ? 'self' : 'factory'] = a
    }

    const data = rows.map(r => {
      const mapped = mapTestDataRow(r)
      const key = String(mapped.batch || '').trim()
      return { ...mapped, reports: attachmentMap.get(key) || {} }
    })
    res.json({
      success: true,
      data: {
        drugName: rows.length ? rows[0].drug_name : '',
        drugSpec: rows.length ? (rows[0].drug_spec || '') : '',
        count: data.length,
        batchCount: new Set(data.map(r => r.batch)).size,
        rows: data
      }
    })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

// 新增检验数据
app.post('/api/test-data', requireDataManager, async (req, res) => {
  try {
    const { drug_id, test_item_id, batch_number, report_number, sampling_date, report_date, packaging_spec, representative_quantity, manufacturer, result } = req.body
    const uploader = getRequestUserName(req.user) || req.user.username || '未知'
    const [r] = await pool.execute(
      'INSERT INTO test_data (drug_id, test_item_id, batch_number, report_number, sampling_date, report_date, packaging_spec, representative_quantity, manufacturer, result, tester, status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
      [drug_id, test_item_id, batch_number, report_number || null, sampling_date || null, report_date || null, packaging_spec || null, representative_quantity || null, manufacturer || null, result, uploader, 'pass']
    )
    res.json({ success: true, id: r.insertId })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

// 更新检验数据（仅更新请求中携带的字段，避免字段缺失导致已有数据被清空）
app.put('/api/test-data/:id', requireDataManager, async (req, res) => {
  try {
    const fieldMap = {
      batch_number: v => v,
      report_number: v => v || null,
      sampling_date: v => v || null,
      report_date: v => v || null,
      packaging_spec: v => v || null,
      representative_quantity: v => v || null,
      manufacturer: v => v || null,
      result: v => v,
      tester: v => v,
      instrument: v => v ?? null,
      status: v => v,
      oot: v => v ?? 0
    }
    const sets = []
    const values = []
    for (const [field, normalize] of Object.entries(fieldMap)) {
      if (Object.prototype.hasOwnProperty.call(req.body, field)) {
        sets.push(`${field}=?`)
        values.push(normalize(req.body[field]))
      }
    }
    if (sets.length) {
      values.push(req.params.id)
      await pool.execute(`UPDATE test_data SET ${sets.join(', ')} WHERE id=?`, values)
    }
    res.json({ success: true })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

app.delete('/api/test-data/:id', requireDataManager, async (req, res) => {
  try {
    await pool.execute('DELETE FROM test_data WHERE id = ?', [req.params.id])
    res.json({ success: true })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

// 趋势分析详情
// 计算趋势分析数据（/api/analysis 与导出报告共用）
async function computeAnalysisData({ drugId, drugName, projectName, dateFrom, dateTo } = {}) {
  let drug = null, item = null

  if (drugId) {
    const [drugRows] = await pool.execute('SELECT * FROM drugs WHERE id = ?', [drugId])
    if (!drugRows.length) return { success: false, message: '品种不存在' }
    drug = drugRows[0]
    const [items] = await pool.execute(
      'SELECT * FROM test_items WHERE id IN (SELECT DISTINCT test_item_id FROM test_data WHERE drug_id = ?) AND name = ?',
      [drug.id, projectName]
    )
    if (items.length) item = items[0]
  } else if (drugName) {
    const [drugs] = await pool.execute('SELECT * FROM drugs WHERE name = ? ORDER BY id DESC', [drugName])
    if (!drugs.length) return { success: false, message: '品种不存在' }

    for (const d of drugs) {
      const [items] = await pool.execute(
        'SELECT * FROM test_items WHERE id IN (SELECT DISTINCT test_item_id FROM test_data WHERE drug_id = ?) AND name = ?',
        [d.id, projectName]
      )
      if (items.length) {
        drug = d; item = items[0]; break
      }
    }
  } else {
    return { success: false, message: '请提供品种ID或名称' }
  }

  if (!drug || !item) return { success: false, message: '品种或检验项目不存在' }

  // 查询检验数据
  let sql = `
    SELECT td.*, ti.name as test_item, ti.unit, ti.lower_limit, ti.upper_limit
    FROM test_data td
    JOIN test_items ti ON td.test_item_id = ti.id
    WHERE td.drug_id = ? AND td.test_item_id = ?
  `
  const params = [drug.id, item.id]
  if (dateFrom) { sql += ' AND td.report_date >= ?'; params.push(dateFrom) }
  if (dateTo) { sql += ' AND td.report_date <= ?'; params.push(dateTo) }
  sql += ' ORDER BY td.report_date ASC'
  const [rows] = await pool.execute(sql, params)

  if (!rows.length) {
    return {
      success: true,
      data: {
        drug: { name: drug.name, category: drug.category, type: drug.type, approval_number: drug.approval_number, spec: drug.spec, manufacturer: drug.manufacturer },
        stats: { mean: '-', sd: '-', cv: '-', min: '-', max: '-', count: 0 },
        history: [],
        lowerLimit: item.lower_limit,
        upperLimit: item.upper_limit,
        unit: item.unit || ''
      }
    }
  }

  const isPct = item.unit === '%'
  const vals = rows.map(h => h.result === '未检出' ? 0 : parseFloat(h.result)).filter(n => !isNaN(n))
  const sum = vals.reduce((a, b) => a + b, 0)
  const count = vals.length
  const mean = count ? sum / count : 0
  const sd = count > 1 ? Math.sqrt(vals.reduce((s, v) => s + (v - mean) ** 2, 0) / (count - 1)) : 0
  const min = count ? Math.min(...vals) : 0
  const max = count ? Math.max(...vals) : 0
  const cv = mean !== 0 ? (sd / mean) * 100 : 0

  const fmtLim = (v) => isPct ? String(v).replace(/%/g, '') : String(v)

  const history = rows.map(h => {
    const val = h.result === '未检出' ? 0 : parseFloat(h.result)
    const rawRaw = isNaN(val) ? null : val
    const scaledRaw = isPct && rawRaw !== null ? parseFloat((rawRaw * 100).toFixed(10)) : rawRaw
    const lo = h.lower_limit, hi = h.upper_limit

    let range = ''
    if (lo && hi) range = `${fmtLim(lo)} ~ ${fmtLim(hi)}` + (isPct ? '%' : '')
    else if (lo) range = `≥ ${fmtLim(lo)}` + (isPct ? '%' : '')
    else if (hi) range = `≤ ${fmtLim(hi)}` + (isPct ? '%' : '')
    else range = '应符合规定'

    let statusClass = 'green', statusText = '合格'
    if (scaledRaw !== null) {
      if (hi !== null && scaledRaw > parseFloat(hi)) { statusClass = 'red'; statusText = '不合格' }
      else if (lo !== null && scaledRaw < parseFloat(lo)) { statusClass = 'red'; statusText = '不合格' }
    } else if (h.status === 'fail') { statusClass = 'red'; statusText = '不合格' }
    else if (h.status === 'warn') { statusClass = 'orange'; statusText = '预警' }

    return {
      id: h.id,
      batch: h.batch_number,
      testDate: h.report_date ? (() => { const d = new Date(h.report_date); return isNaN(d.getTime()) ? String(h.report_date) : `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}` })() : '',
      result: isPct && scaledRaw !== null ? String(parseFloat((scaledRaw).toFixed(4))) : h.result,
      range,
      unit: item.unit || '',
      rawValue: scaledRaw,
      deviation: h.deviation || '-',
      tester: h.tester || '',
      statusClass,
      statusText
    }
  })

  // 计算控制限（OOT规则）
  const cfg = loadConfig()
  const ootRule = cfg.ootRule || '3sd'
  const pctScale = isPct ? 100 : 1
  const controlMean = mean * pctScale
  const controlSd = sd * pctScale
  let controlLimits = null
  if (count > 1) {
    if (ootRule === '3sd') {
      controlLimits = { rule: '3sd', mean: parseFloat(controlMean.toFixed(4)), ucl3: parseFloat((controlMean + 3 * controlSd).toFixed(4)), lcl3: parseFloat((controlMean - 3 * controlSd).toFixed(4)), ucl2: null, lcl2: null }
    } else if (ootRule === '2sd') {
      controlLimits = { rule: '2sd', mean: parseFloat(controlMean.toFixed(4)), ucl2: parseFloat((controlMean + 2 * controlSd).toFixed(4)), lcl2: parseFloat((controlMean - 2 * controlSd).toFixed(4)), ucl3: null, lcl3: null }
    } else if (ootRule === 'westgard') {
      controlLimits = { rule: 'westgard', mean: parseFloat(controlMean.toFixed(4)), ucl2: parseFloat((controlMean + 2 * controlSd).toFixed(4)), lcl2: parseFloat((controlMean - 2 * controlSd).toFixed(4)), ucl3: parseFloat((controlMean + 3 * controlSd).toFixed(4)), lcl3: parseFloat((controlMean - 3 * controlSd).toFixed(4)) }
    }
  }

  // OOT标记（考虑规格限方向：只有上限时不考虑LCL，只有下限时不考虑UCL）
  const hasUpper = item.upper_limit !== '' && item.upper_limit !== null
  const hasLower = item.lower_limit !== '' && item.lower_limit !== null
  const onlyUpper = hasUpper && !hasLower
  const onlyLower = hasLower && !hasUpper
  history.forEach(h => {
    if (h.rawValue !== null && controlLimits) {
      let oot = false
      if (ootRule === '3sd' && controlLimits.ucl3 !== null) {
        const chkUcl = !onlyLower && h.rawValue > controlLimits.ucl3
        const chkLcl = !onlyUpper && h.rawValue < controlLimits.lcl3
        oot = chkUcl || chkLcl
      } else if (ootRule === '2sd' && controlLimits.ucl2 !== null) {
        const chkUcl = !onlyLower && h.rawValue > controlLimits.ucl2
        const chkLcl = !onlyUpper && h.rawValue < controlLimits.lcl2
        oot = chkUcl || chkLcl
      } else if (ootRule === 'westgard' && controlLimits.ucl3 !== null) {
        const chkUcl = !onlyLower && h.rawValue > controlLimits.ucl3
        const chkLcl = !onlyUpper && h.rawValue < controlLimits.lcl3
        oot = chkUcl || chkLcl
      }
      h.oot = oot
    } else {
      h.oot = false
    }
  })

  return {
    success: true,
    data: {
      drug: { name: drug.name, category: drug.category, type: drug.type, approval_number: drug.approval_number, spec: drug.spec, manufacturer: drug.manufacturer },
      stats: {
        count,
        mean: count > 1 ? parseFloat((mean * pctScale).toFixed(10)) : '-',
        sd: count > 1 ? parseFloat((sd * pctScale).toFixed(10)) : '-',
        cv: count > 1 ? parseFloat(cv.toFixed(10)) : '-',
        min: count ? parseFloat((min * pctScale).toFixed(10)) : '-',
        max: count ? parseFloat((max * pctScale).toFixed(10)) : '-'
      },
      history,
      lowerLimit: item.lower_limit !== '' ? item.lower_limit : null,
      upperLimit: item.upper_limit !== '' ? item.upper_limit : null,
      unit: item.unit || '',
      controlLimits,
      ootRule
    }
  }
}

app.get('/api/analysis', async (req, res) => {
  try {
    const result = await computeAnalysisData(req.query || {})
    res.json(result)
  } catch (error) {
    console.error('/api/analysis error:', error.message)
    res.status(500).json({ success: false, message: error.message })
  }
})

// ===== 趋势分析 AI 解读与 Excel 报告生成 =====

function trendRangeText(lower, upper, unit) {
  const hasLo = lower !== null && lower !== undefined && lower !== ''
  const hasHi = upper !== null && upper !== undefined && upper !== ''
  const pct = unit === '%'
  const suffix = unit ? (pct ? '%' : ' ' + unit) : ''
  const fmt = (v) => String(v).replace(/%/g, '')
  if (hasLo && hasHi) return `${fmt(lower)} ~ ${fmt(upper)}${suffix}`
  if (hasLo) return `≥ ${fmt(lower)}${suffix}`
  if (hasHi) return `≤ ${fmt(upper)}${suffix}`
  return '应符合规定'
}

function buildTrendAnalysisPrompt(data, projectName) {
  const unit = data.unit || ''
  const u = unit ? ' ' + unit : ''
  const s = data.stats
  const fmt = (v) => (v === '-' || v === null || v === undefined) ? '-' : `${v}${u}`
  const lines = []
  lines.push('请基于以下药品检验趋势统计数据，输出一份简明、专业的数据分析结论。')
  lines.push(`品种：${data.drug.name}；规格：${data.drug.spec || '-'}；批准文号：${data.drug.approval_number || '-'}；上市许可持有人：${data.drug.manufacturer || '-'}`)
  lines.push(`检验项目：${projectName}；单位：${unit || '-'}；标准范围：${trendRangeText(data.lowerLimit, data.upperLimit, unit)}`)
  lines.push(`统计摘要：样本数 ${s.count}；平均值 ${fmt(s.mean)}；标准偏差 ${fmt(s.sd)}；变异系数 CV ${s.cv === '-' ? '-' : s.cv + '%'}；最小值 ${fmt(s.min)}；最大值 ${fmt(s.max)}`)

  const cl = data.controlLimits
  if (cl) {
    const ruleLabel = cl.rule === '3sd' ? '3σ 规则' : cl.rule === '2sd' ? '2σ 规则' : cl.rule === 'westgard' ? 'Westgard 规则' : cl.rule
    const parts = [`CL ${fmt(cl.mean)}`]
    if (cl.ucl3 !== null) parts.push(`UCL(+3σ) ${fmt(cl.ucl3)}`)
    if (cl.lcl3 !== null) parts.push(`LCL(-3σ) ${fmt(cl.lcl3)}`)
    if (cl.ucl2 !== null) parts.push(`UCL(+2σ) ${fmt(cl.ucl2)}`)
    if (cl.lcl2 !== null) parts.push(`LCL(-2σ) ${fmt(cl.lcl2)}`)
    lines.push(`控制限（${ruleLabel}）：${parts.join('，')}`)
  }

  const ootList = data.history.filter(h => h.oot)
  const failList = data.history.filter(h => h.statusText === '不合格')
  lines.push(`OOT 点数：${ootList.length}；不合格点数：${failList.length}`)

  if (ootList.length) {
    lines.push('OOT 明细：')
    for (const h of ootList.slice(0, 30)) {
      lines.push(`- 批号 ${h.batch || '-'}，日期 ${h.testDate || '-'}，结果 ${h.result}${unit ? ' ' + unit : ''}，偏差 ${h.deviation || '-'}`)
    }
    if (ootList.length > 30) lines.push(`- 其余 ${ootList.length - 30} 个 OOT 点省略`)
  }
  if (failList.length) {
    lines.push('不合格明细：')
    for (const h of failList.slice(0, 30)) {
      lines.push(`- 批号 ${h.batch || '-'}，日期 ${h.testDate || '-'}，结果 ${h.result}${unit ? ' ' + unit : ''}，标准范围 ${h.range || '-'}`)
    }
    if (failList.length > 30) lines.push(`- 其余 ${failList.length - 30} 个不合格点省略`)
  }

  const numeric = data.history.filter(h => h.rawValue !== null)
  if (numeric.length >= 2) {
    const ys = numeric.map(h => h.rawValue)
    const n = ys.length
    let sx = 0, sy = 0, sxx = 0, sxy = 0
    for (let i = 0; i < n; i++) {
      sx += i; sy += ys[i]; sxx += i * i; sxy += i * ys[i]
    }
    const denom = n * sxx - sx * sx
    const slope = denom !== 0 ? (n * sxy - sx * sy) / denom : 0
    const first = numeric[0], last = numeric[n - 1]
    lines.push(`走势：首个数据点 ${first.result}（${first.testDate || '-'}），最后数据点 ${last.result}（${last.testDate || '-'}）；线性趋势斜率 ${slope.toFixed(4)}/点，整体${slope > 0 ? '呈上升趋势' : slope < 0 ? '呈下降趋势' : '基本平稳'}。`)
  }

  lines.push('请用简体中文输出，分为「一、趋势概述」「二、异常点与风险分析」「三、结论与建议」三部分，使用纯文本分段，不要使用 Markdown 表格或代码块，控制在 800 字以内；如无异常点请明确说明。')
  return lines.join('\n')
}

function buildLocalTrendSummary(data, reason) {
  const s = data.stats
  const u = data.unit ? ' ' + data.unit : ''
  const fmt = (v) => (v === '-' || v === null || v === undefined) ? '-' : `${v}${u}`
  const ootCount = data.history.filter(h => h.oot).length
  const failCount = data.history.filter(h => h.statusText === '不合格').length
  return [
    `AI 分析暂不可用：${reason || '未知原因'}`,
    '',
    '本地统计摘要：',
    `- 样本数：${s.count}；平均值：${fmt(s.mean)}；标准偏差：${fmt(s.sd)}；变异系数 CV：${s.cv === '-' ? '-' : s.cv + '%'}`,
    `- 最小值：${fmt(s.min)}；最大值：${fmt(s.max)}；OOT 点数：${ootCount}；不合格点数：${failCount}`
  ].join('\n')
}

let trendAiTableReady = false
let trendAiTablePromise = null

async function ensureTrendAiAnalysesTable() {
  if (trendAiTableReady) return true
  if (trendAiTablePromise) return trendAiTablePromise
  trendAiTablePromise = (async () => {
    try {
      const [tables] = await pool.execute("SHOW TABLES LIKE 'trend_ai_analyses'")
      if (tables.length) {
        const [cols] = await pool.execute('SHOW COLUMNS FROM trend_ai_analyses')
        const names = new Set(cols.map(c => c.Field))
        const required = ['drug_id', 'drug_name', 'date_from', 'date_to', 'file_path', 'file_name', 'created_at']
        const deprecated = ['analysis', 'cache_key', 'project_name', 'model']
        const missing = required.filter(n => !names.has(n))
        const hasDeprecated = deprecated.some(n => names.has(n))
        // 旧版按分析内容缓存，升级为按品种+覆盖日期缓存 Excel 文件，旧表直接重建
        if (missing.length || hasDeprecated) {
          await pool.execute('DROP TABLE IF EXISTS trend_ai_analyses')
        }
      }
      await pool.execute(`CREATE TABLE IF NOT EXISTS trend_ai_analyses (
        id int NOT NULL AUTO_INCREMENT,
        drug_id int NOT NULL,
        drug_name varchar(255) DEFAULT NULL,
        date_from varchar(20) NOT NULL DEFAULT '',
        date_to varchar(20) NOT NULL DEFAULT '',
        file_path varchar(1024) NOT NULL,
        file_name varchar(255) NOT NULL,
        created_at datetime NOT NULL,
        updated_at datetime DEFAULT NULL,
        PRIMARY KEY (id),
        UNIQUE KEY uk_trend_ai_drug_dates (drug_id, date_from, date_to),
        KEY idx_trend_ai_drug (drug_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`)
      trendAiTableReady = true
      return true
    } catch (e) {
      console.warn('ensureTrendAiAnalysesTable failed:', e.message)
      return false
    } finally {
      trendAiTablePromise = null
    }
  })()
  return trendAiTablePromise
}
ensureTrendAiAnalysesTable()

async function findTrendAiAnalysesRecord(drugId, dateFrom, dateTo) {
  const ready = await ensureTrendAiAnalysesTable()
  if (!ready) return null
  try {
    const [rows] = await pool.execute(
      'SELECT * FROM trend_ai_analyses WHERE drug_id = ? AND date_from = ? AND date_to = ? LIMIT 1',
      [drugId, String(dateFrom || ''), String(dateTo || '')]
    )
    return rows[0] || null
  } catch (e) {
    console.warn('findTrendAiAnalysesRecord failed:', e.message)
    return null
  }
}

async function saveTrendAiAnalysesRecord({ drugId, drugName, dateFrom, dateTo, filePath, fileName }) {
  const ready = await ensureTrendAiAnalysesTable()
  if (!ready) return
  const now = nowUTC()
  try {
    await pool.execute(`INSERT INTO trend_ai_analyses
      (drug_id, drug_name, date_from, date_to, file_path, file_name, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        drug_name = VALUES(drug_name),
        file_path = VALUES(file_path),
        file_name = VALUES(file_name),
        created_at = VALUES(created_at),
        updated_at = VALUES(updated_at)`,
      [drugId, drugName || '', String(dateFrom || ''), String(dateTo || ''), filePath, fileName, now, now]
    )
  } catch (e) {
    console.warn('saveTrendAiAnalysesRecord failed:', e.message)
  }
}

function sanitizeTrendFileSegment(value, fallback = '') {
  const cleaned = String(value ?? '').replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, ' ').trim()
  return cleaned || fallback
}

function buildTrendReportFileName({ drugName, drugSpec, dateStr }) {
  const safeName = sanitizeTrendFileSegment(drugName, '趋势分析')
  const safeSpec = sanitizeTrendFileSegment(drugSpec, '')
  const safeDate = sanitizeTrendFileSegment(dateStr, '')
  const parts = ['趋势分析', safeName]
  if (safeSpec) parts.push(safeSpec)
  if (safeDate) parts.push(safeDate)
  return parts.join('-') + '.xlsx'
}

function getTrendFileDateStr(fileName) {
  const m = String(fileName || '').match(/(\d{8})(?=\.xlsx$)/i)
  if (m) return m[1]
  const now = new Date()
  return `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`
}

function buildTrendDisplayFileName(record, fallbackSpec = '') {
  const spec = record && record.drug_spec !== undefined && record.drug_spec !== null
    ? record.drug_spec
    : fallbackSpec
  const dateStr = getTrendFileDateStr(record && record.file_name)
  if (!record || !record.drug_name) {
    return (record && record.file_name) || buildTrendReportFileName({ drugName: '', drugSpec: spec, dateStr })
  }
  return buildTrendReportFileName({ drugName: record.drug_name, drugSpec: spec, dateStr })
}

async function buildTrendStoragePath(saveDir, { drugId, drugName, drugSpec, dateStr, dateFrom, dateTo }) {
  const baseName = buildTrendReportFileName({ drugName, drugSpec, dateStr })
  const basePath = path.join(saveDir, baseName)
  const from = String(dateFrom || '')
  const to = String(dateTo || '')
  try {
    const [rows] = await pool.execute(
      'SELECT id, drug_id, date_from, date_to FROM trend_ai_analyses WHERE file_path = ?',
      [basePath]
    )
    const belongsToSameKey = rows.some(r =>
      Number(r.drug_id) === Number(drugId) && String(r.date_from || '') === from && String(r.date_to || '') === to
    )
    const ownedByOther = rows.some(r =>
      !(Number(r.drug_id) === Number(drugId) && String(r.date_from || '') === from && String(r.date_to || '') === to)
    )
    // 同名同规格品种按日期保存；仅当同一品种同日存在不同覆盖区间或存在无人引用的同名文件时追加唯一后缀
    if (!ownedByOther && (belongsToSameKey || !fs.existsSync(basePath))) return basePath
  } catch (e) {
    console.warn('buildTrendStoragePath conflict check failed:', e.message)
  }
  const uniqueSuffix = `${drugId}${from ? '-' + from : ''}${to ? '_' + to : ''}`.replace(/[^A-Za-z0-9_-]/g, '_')
  const dot = baseName.toLowerCase().endsWith('.xlsx') ? baseName.length - 5 : baseName.length
  return path.join(saveDir, `${baseName.slice(0, dot)}-${uniqueSuffix}${baseName.slice(dot)}`)
}

async function isTrendAnalysisFileUsable(record) {
  if (!record || !record.file_path) return false
  try {
    const stat = await fs.promises.stat(record.file_path)
    if (!stat.isFile() || stat.size <= 100) return false
  } catch {
    return false
  }
  try {
    const updatedAt = record.updated_at || '1970-01-01 00:00:00'
    const [rows] = await pool.execute(
      `SELECT id FROM trend_ai_analyses
       WHERE file_path = ? AND id <> ?
         AND (COALESCE(updated_at, '1970-01-01 00:00:00') > ?
              OR (COALESCE(updated_at, '1970-01-01 00:00:00') = ? AND id > ?))
       LIMIT 1`,
      [record.file_path, record.id, updatedAt, updatedAt, record.id]
    )
    return rows.length === 0
  } catch (e) {
    console.warn('isTrendAnalysisFileUsable failed:', e.message)
    return true
  }
}

async function listTrendAiAnalysesRecords(drugId) {
  const ready = await ensureTrendAiAnalysesTable()
  if (!ready) return []
  try {
    const [rows] = await pool.execute(
      `SELECT a.id, a.drug_id, a.drug_name, a.date_from, a.date_to, a.file_path, a.file_name,
              a.created_at, a.updated_at, d.spec AS drug_spec
       FROM trend_ai_analyses a
       LEFT JOIN drugs d ON d.id = a.drug_id
       WHERE a.drug_id = ?
       ORDER BY a.date_to DESC, a.date_from DESC, a.id DESC`,
      [drugId]
    )
    const list = []
    for (const r of rows) {
      if (!(await isTrendAnalysisFileUsable(r))) continue
      const stat = await fs.promises.stat(r.file_path)
      list.push({
        id: r.id,
        drug_id: r.drug_id,
        drug_name: r.drug_name || '',
        drug_spec: r.drug_spec || '',
        date_from: r.date_from || '',
        date_to: r.date_to || '',
        file_name: buildTrendDisplayFileName(r),
        created_at: r.created_at || null,
        updated_at: r.updated_at || null,
        file_size: stat.size
      })
    }
    return list
  } catch (e) {
    console.warn('listTrendAiAnalysesRecords failed:', e.message)
    return []
  }
}

let trendAnalysisRequestsTableReady = false
let trendAnalysisRequestsTablePromise = null

async function ensureTrendAnalysisRequestsTable() {
  if (trendAnalysisRequestsTableReady) return true
  if (trendAnalysisRequestsTablePromise) return trendAnalysisRequestsTablePromise
  trendAnalysisRequestsTablePromise = (async () => {
    try {
      await pool.execute(`CREATE TABLE IF NOT EXISTS trend_analysis_requests (
        id int NOT NULL AUTO_INCREMENT,
        drug_id int NOT NULL,
        drug_name varchar(255) DEFAULT NULL,
        date_from varchar(20) NOT NULL DEFAULT '',
        date_to varchar(20) NOT NULL DEFAULT '',
        requester varchar(50) NOT NULL,
        requester_name varchar(50) DEFAULT NULL,
        remark varchar(500) DEFAULT NULL,
        status varchar(20) NOT NULL DEFAULT 'pending',
        handled_by varchar(50) DEFAULT NULL,
        handled_name varchar(50) DEFAULT NULL,
        handle_remark varchar(500) DEFAULT NULL,
        handled_at datetime DEFAULT NULL,
        created_at datetime NOT NULL,
        PRIMARY KEY (id),
        KEY idx_trend_req_drug (drug_id),
        KEY idx_trend_req_status (status),
        KEY idx_trend_req_requester (requester)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`)
      trendAnalysisRequestsTableReady = true
      return true
    } catch (e) {
      console.warn('ensureTrendAnalysisRequestsTable failed:', e.message)
      return false
    } finally {
      trendAnalysisRequestsTablePromise = null
    }
  })()
  return trendAnalysisRequestsTablePromise
}
ensureTrendAnalysisRequestsTable()

function normalizeRequestDate(value) {
  if (value === undefined || value === null) return ''
  const s = String(value).trim()
  if (!s) return ''
  const m = s.match(/^(\d{4})[-/.]?(\d{2})[-/.]?(\d{2})/)
  if (m) return `${m[1]}-${m[2]}-${m[3]}`
  return s.slice(0, 20)
}

async function findPendingTrendRequest(drugId, username, dateFrom, dateTo) {
  const ready = await ensureTrendAnalysisRequestsTable()
  if (!ready) return null
  try {
    const [rows] = await pool.execute(
      `SELECT id, drug_id, drug_name, date_from, date_to, requester, requester_name, remark, status, created_at
       FROM trend_analysis_requests
       WHERE drug_id = ? AND requester = ? AND status = 'pending' AND date_from = ? AND date_to = ?
       ORDER BY id DESC LIMIT 1`,
      [drugId, username, normalizeRequestDate(dateFrom), normalizeRequestDate(dateTo)]
    )
    return rows[0] || null
  } catch (e) {
    console.warn('findPendingTrendRequest failed:', e.message)
    return null
  }
}

async function completeMatchingTrendRequests({ drugId, dateFrom, dateTo, user, remark }) {
  try {
    if (!(await ensureTrendAnalysisRequestsTable())) return
    await pool.execute(
      `UPDATE trend_analysis_requests
       SET status = 'approved', handled_at = ?, handled_by = ?, handled_name = ?, handle_remark = ?
       WHERE drug_id = ? AND status = 'pending' AND date_from = ? AND date_to = ?`,
      [
        nowUTC(),
        user?.username || '',
        getRequestUserName(user) || null,
        remark || '已生成趋势分析报告',
        drugId,
        normalizeRequestDate(dateFrom),
        normalizeRequestDate(dateTo)
      ]
    )
  } catch (e) {
    console.warn('completeMatchingTrendRequests failed:', e.message)
  }
}

function formatCoverageDate(value) {
  if (!value) return ''
  if (typeof value === 'string') return value.slice(0, 10)
  const d = new Date(value)
  if (isNaN(d.getTime())) return String(value).slice(0, 10)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

async function getTrendCoverageDates(drugId, projectNames, dateFrom, dateTo) {
  if (!projectNames.length) return { dateFrom: '', dateTo: '' }
  const placeholders = projectNames.map(() => '?').join(',')
  let sql = `
    SELECT MIN(td.report_date) AS min_date, MAX(td.report_date) AS max_date
    FROM test_data td
    JOIN test_items ti ON ti.id = td.test_item_id
    WHERE td.drug_id = ? AND ti.name IN (${placeholders})
  `
  const params = [drugId, ...projectNames]
  if (dateFrom) { sql += ' AND td.report_date >= ?'; params.push(dateFrom) }
  if (dateTo) { sql += ' AND td.report_date <= ?'; params.push(dateTo) }
  try {
    const [rows] = await pool.execute(sql, params)
    return {
      dateFrom: formatCoverageDate(rows[0]?.min_date),
      dateTo: formatCoverageDate(rows[0]?.max_date)
    }
  } catch (e) {
    console.warn('getTrendCoverageDates failed:', e.message)
    return { dateFrom: '', dateTo: '' }
  }
}

const TREND_AI_SYSTEM_PROMPT = '你是药品检验实验室的质量趋势分析专家，擅长依据检验数据判断趋势、OOT 异常和质量风险。仅依据给定数据进行分析，不编造事实，用简体中文输出。'

async function requestTrendAiAnalysis(data, projectName) {
  const cfg = loadConfig()
  const { model } = resolveAiConfig(cfg)
  const generatedAt = new Date().toLocaleString('zh-CN', { hour12: false })
  const messages = [
    { role: 'system', content: TREND_AI_SYSTEM_PROMPT },
    { role: 'user', content: buildTrendAnalysisPrompt(data, projectName) }
  ]
  try {
    const result = await callAiChat(cfg, messages, { maxTokens: 1600, temperature: 0.2, timeoutMs: 90000 })
    if (result.error) {
      return { analysis: buildLocalTrendSummary(data, result.error), error: result.error, model, generatedAt, cached: false }
    }
    const analysis = result.content.trim().slice(0, 20000)
    return { analysis, error: '', model, generatedAt, cached: false }
  } catch (e) {
    const reason = e.message || '请求异常'
    return { analysis: buildLocalTrendSummary(data, reason), error: reason, model, generatedAt, cached: false }
  }
}

function sanitizeSheetName(name, usedNames) {
  let base = String(name || '未命名项目')
    .replace(/[\\/*?:\[\]]/g, '_')
    .replace(/^'+|'+$/g, '')
    .trim()
  if (!base) base = '未命名项目'
  base = base.slice(0, 31)
  let candidate = base
  let seq = 2
  while (usedNames.has(candidate.toLowerCase())) {
    const suffix = `_${seq++}`
    candidate = base.slice(0, 31 - suffix.length) + suffix
  }
  usedNames.add(candidate.toLowerCase())
  return candidate
}

function decodeChartImage(image) {
  if (typeof image !== 'string' || !image.trim()) return null
  const base64 = image.trim().replace(/^data:image\/png;base64,/i, '')
  if (!base64 || base64.length > 15 * 1024 * 1024) return null
  try {
    const buf = Buffer.from(base64, 'base64')
    if (buf.length > 100) return buf
  } catch {}
  return null
}

function buildProjectWorksheet(wb, { sheetName, projectName, data, ai, chartBuffer }) {
  const COLORS = {
    primary: 'FF1A237E',
    light: 'FFE8EAF6',
    labelBg: 'FFF5F7FA',
    border: 'FFE0E0E0',
    text: 'FF37474F',
    muted: 'FF78909C',
    ok: 'FF2E7D32',
    fail: 'FFC62828',
    warn: 'FFEF6C00'
  }
  const thinBorder = { style: 'thin', color: { argb: COLORS.border } }
  const allBorders = { top: thinBorder, left: thinBorder, bottom: thinBorder, right: thinBorder }
  const baseFont = { name: 'Microsoft YaHei', size: 10, color: { argb: COLORS.text } }
  const labelFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.labelBg } }

  // 传入的 ws 已按项目名命名，并已设置列宽
  const ws = wb.getWorksheet(sheetName) || wb.addWorksheet(sheetName)

  const borderRange = (row, fromCol, toCol) => {
    for (let c = fromCol; c <= toCol; c++) ws.getCell(row, c).border = allBorders
  }
  const setRowValues = (rowNumber, values) => {
    values.forEach((v, i) => { ws.getCell(rowNumber, i + 1).value = v })
  }

  // 标题
  ws.mergeCells('A1:I1')
  const titleCell = ws.getCell('A1')
  titleCell.value = `药品检验趋势分析报告 - ${projectName}`
  titleCell.font = { name: 'Microsoft YaHei', size: 18, bold: true, color: { argb: 'FFFFFFFF' } }
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.primary } }
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' }
  ws.getRow(1).height = 36

  const s = data.stats
  const unit = data.unit || ''
  const u = unit ? ' ' + unit : ''
  const fmtVal = (v) => (v === '-' || v === null || v === undefined || v === '') ? '-' : `${v}${u}`
  const rangeText = trendRangeText(data.lowerLimit, data.upperLimit, unit)
  const cl = data.controlLimits
  const loNum = data.lowerLimit !== null && data.lowerLimit !== undefined && data.lowerLimit !== '' ? parseFloat(data.lowerLimit) : null
  const hiNum = data.upperLimit !== null && data.upperLimit !== undefined && data.upperLimit !== '' ? parseFloat(data.upperLimit) : null
  const mid = loNum !== null && hiNum !== null && !isNaN(loNum) && !isNaN(hiNum) ? parseFloat(((loNum + hiNum) / 2).toFixed(4)) : null
  const ootCount = data.history.filter(h => h.oot).length
  const failCount = data.history.filter(h => h.statusText === '不合格').length
  const firstDate = data.history.length ? data.history[0].testDate : ''
  const lastDate = data.history.length ? data.history[data.history.length - 1].testDate : ''
  const nowText = new Date().toLocaleString('zh-CN', { hour12: false })
  const ootRuleLabel = data.ootRule === '3sd' ? '3σ 规则' : data.ootRule === '2sd' ? '2σ 规则' : data.ootRule === 'westgard' ? 'Westgard 规则' : (data.ootRule || '-')

  function putPair(row, label1, value1, label2, value2) {
    ws.getCell(row, 1).value = label1
    ws.mergeCells(row, 2, row, 4)
    ws.getCell(row, 2).value = value1
    ws.getCell(row, 5).value = label2
    ws.mergeCells(row, 6, row, 9)
    ws.getCell(row, 6).value = value2
    for (const col of [1, 2, 5, 6]) {
      const c = ws.getCell(row, col)
      c.font = { ...baseFont, bold: col === 1 || col === 5 }
      c.alignment = { vertical: 'middle', wrapText: true }
      if (col === 1 || col === 5) c.fill = labelFill
    }
    borderRange(row, 1, 9)
    ws.getRow(row).height = 21
  }

  function putWide(row, label, value) {
    ws.getCell(row, 1).value = label
    ws.mergeCells(row, 2, row, 9)
    ws.getCell(row, 2).value = value
    ws.getCell(row, 1).font = { ...baseFont, bold: true }
    ws.getCell(row, 1).fill = labelFill
    ws.getCell(row, 1).alignment = { vertical: 'middle' }
    ws.getCell(row, 2).font = baseFont
    ws.getCell(row, 2).alignment = { vertical: 'middle', wrapText: true }
    borderRange(row, 1, 9)
    ws.getRow(row).height = 21
  }

  function putSection(row, text) {
    ws.mergeCells(row, 1, row, 9)
    const c = ws.getCell(row, 1)
    c.value = text
    c.font = { name: 'Microsoft YaHei', size: 12, bold: true, color: { argb: COLORS.primary } }
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.light } }
    c.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 }
    borderRange(row, 1, 9)
    ws.getRow(row).height = 26
  }

  let row = 2
  putPair(row, '品种名称', data.drug.name || '-', '检验项目', projectName || '-'); row++
  putPair(row, '规格', data.drug.spec || '-', '批准文号', data.drug.approval_number || '-'); row++
  putWide(row, '上市许可持有人', data.drug.manufacturer || '-'); row++
  putPair(row, '标准范围', rangeText, '单位', unit || '-'); row++
  putPair(row, '数据条数', s.count + ' 条', '统计区间', data.history.length ? `${firstDate || '-'} ~ ${lastDate || '-'}` : '-'); row++
  putPair(row, '导出时间', nowText, '单位名称', '药品检验实验室'); row++

  putSection(row, '一、统计摘要'); row++
  putPair(row, '平均值 (Mean)', fmtVal(s.mean), '标准偏差 (SD)', fmtVal(s.sd)); row++
  putPair(row, '变异系数 (CV)', s.cv === '-' ? '-' : `${s.cv} %`, '样本数', String(s.count)); row++
  putPair(row, '最小值', fmtVal(s.min), '最大值', fmtVal(s.max)); row++
  putPair(row, '下限', data.lowerLimit !== null && data.lowerLimit !== '' ? `${data.lowerLimit}${u}` : '-', '上限', data.upperLimit !== null && data.upperLimit !== '' ? `${data.upperLimit}${u}` : '-'); row++
  putPair(row, '中限', mid !== null ? `${mid}${u}` : '-', 'OOT 判定规则', ootRuleLabel); row++
  if (cl) {
    const ucl = cl.ucl3 !== null ? cl.ucl3 : cl.ucl2
    const lcl = cl.lcl3 !== null ? cl.lcl3 : cl.lcl2
    putPair(row, '上控制限 (UCL)', ucl !== null ? `${ucl}${u}` : '-', '下控制限 (LCL)', lcl !== null ? `${lcl}${u}` : '-'); row++
    if (cl.rule === 'westgard') {
      putPair(row, 'UCL(+2σ)', `${cl.ucl2}${u}`, 'LCL(-2σ)', `${cl.lcl2}${u}`); row++
      putPair(row, 'UCL(+3σ)', `${cl.ucl3}${u}`, 'LCL(-3σ)', `${cl.lcl3}${u}`); row++
    }
    putPair(row, '中心线 (CL)', `${cl.mean}${u}`, 'OOT 点数', `${ootCount} 点`); row++
    putPair(row, '不合格点数', `${failCount} 点`, '数据状态', failCount > 0 || ootCount > 0 ? '存在异常' : '正常'); row++
  } else {
    putPair(row, 'OOT 点数', `${ootCount} 点`, '不合格点数', `${failCount} 点`); row++
  }

  // 趋势图
  putSection(row, '二、趋势图'); row++
  if (chartBuffer) {
    const imageId = wb.addImage({ buffer: chartBuffer, extension: 'png' })
    const imageStartRow = row
    ws.addImage(imageId, {
      tl: { col: 0, row: imageStartRow - 1 },
      ext: { width: 900, height: 300 }
    })
    // 图片约占 15 行，预留空间避免与下方内容重叠
    row = imageStartRow + 17
  } else {
    ws.mergeCells(row, 1, row, 9)
    const c = ws.getCell(row, 1)
    c.value = '数据点不足或该项目无标准限值，未生成趋势图。'
    c.font = { ...baseFont, color: { argb: COLORS.muted } }
    c.alignment = { vertical: 'middle', indent: 1 }
    borderRange(row, 1, 9)
    ws.getRow(row).height = 24
    row++
  }

  // AI 分析
  putSection(row, '三、AI 数据分析'); row++
  const aiMeta = `AI 模型：${ai.model || '-'}　生成时间：${ai.generatedAt || '-'}${ai.error ? '　（AI 调用失败，以下为本地统计摘要）' : ''}${ai.cached ? '　（已复用服务器缓存结果）' : ''}`
  ws.mergeCells(row, 1, row, 9)
  const metaCell = ws.getCell(row, 1)
  metaCell.value = aiMeta
  metaCell.font = { ...baseFont, size: 9, color: { argb: COLORS.muted } }
  metaCell.alignment = { vertical: 'middle', wrapText: true, indent: 1 }
  borderRange(row, 1, 9)
  ws.getRow(row).height = 20
  row++

  const aiText = ai.analysis || ''
  ws.mergeCells(row, 1, row, 9)
  const aiCell = ws.getCell(row, 1)
  aiCell.value = aiText
  aiCell.font = { ...baseFont, size: 11 }
  aiCell.alignment = { vertical: 'top', horizontal: 'left', wrapText: true, indent: 1 }
  const aiLines = String(aiText).split(/\r?\n/)
  const estLines = aiLines.reduce((sum, line) => sum + Math.max(1, Math.ceil(Array.from(line).length / 52)), 0)
  ws.getRow(row).height = Math.min(450, Math.max(80, estLines * 17))
  borderRange(row, 1, 9)
  row++

  // 明细表
  putSection(row, '四、检验数据明细'); row++
  const headerRowNumber = row
  setRowValues(headerRowNumber, ['序号', '批号', '报告日期', '检验结果', '标准范围', '偏差', '数据上传者', '状态', 'OOT'])
  ws.getRow(headerRowNumber).height = 24
  for (let c = 1; c <= 9; c++) {
    const cell = ws.getCell(headerRowNumber, c)
    cell.font = { name: 'Microsoft YaHei', size: 10, bold: true, color: { argb: 'FFFFFFFF' } }
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.primary } }
    cell.alignment = { horizontal: 'center', vertical: 'middle' }
    cell.border = allBorders
  }
  row++

  data.history.forEach((h, i) => {
    const r = row + i
    setRowValues(r, [
      i + 1,
      h.batch || '',
      h.testDate || '',
      h.result,
      h.range || '',
      h.deviation || '-',
      h.tester || '',
      h.statusText || '',
      h.oot ? 'OOT' : ''
    ])
    ws.getRow(r).height = 19
    for (let c = 1; c <= 9; c++) {
      const cell = ws.getCell(r, c)
      cell.font = { ...baseFont }
      cell.border = allBorders
      cell.alignment = { vertical: 'middle', wrapText: true }
    }
    ws.getCell(r, 1).alignment = { horizontal: 'center', vertical: 'middle' }
    ws.getCell(r, 3).alignment = { horizontal: 'center', vertical: 'middle' }
    const statusCell = ws.getCell(r, 8)
    statusCell.alignment = { horizontal: 'center', vertical: 'middle' }
    if (h.statusText === '不合格') statusCell.font = { ...baseFont, bold: true, color: { argb: COLORS.fail } }
    else if (h.statusText === '预警') statusCell.font = { ...baseFont, bold: true, color: { argb: COLORS.warn } }
    else statusCell.font = { ...baseFont, color: { argb: COLORS.ok } }
    const ootCell = ws.getCell(r, 9)
    ootCell.alignment = { horizontal: 'center', vertical: 'middle' }
    if (h.oot) {
      ootCell.value = 'OOT'
      ootCell.font = { ...baseFont, bold: true, color: { argb: COLORS.fail } }
      ootCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFEBEE' } }
    }
  })

  const lastRow = row + Math.max(0, data.history.length - 1)
  if (data.history.length > 0) {
    ws.autoFilter = { from: { row: headerRowNumber, column: 1 }, to: { row: lastRow, column: 9 } }
  }
  ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 }
}

async function buildTrendReportWorkbook({ projects }) {
  const wb = new ExcelJS.Workbook()
  wb.creator = '药品检验实验室趋势分析系统'
  wb.created = new Date()

  const usedNames = new Set()
  for (const project of projects) {
    const sheetName = sanitizeSheetName(project.projectName, usedNames)
    const ws = wb.addWorksheet(sheetName, { views: [{ showGridLines: false }] })
    ws.columns = [
      { width: 12 }, { width: 18 }, { width: 12 }, { width: 14 }, { width: 12 },
      { width: 18 }, { width: 14 }, { width: 10 }, { width: 10 }
    ]
    buildProjectWorksheet(wb, {
      sheetName,
      projectName: project.projectName,
      data: project.data,
      ai: project.ai,
      chartBuffer: project.chartBuffer
    })
  }

  const out = await wb.xlsx.writeBuffer()
  return Buffer.from(out)
}

async function mapWithConcurrency(items, limit, fn) {
  const results = new Array(items.length)
  let nextIndex = 0
  const workerCount = Math.min(limit, items.length)
  async function worker() {
    while (true) {
      const i = nextIndex++
      if (i >= items.length) return
      results[i] = await fn(items[i], i)
    }
  }
  await Promise.all(Array.from({ length: workerCount }, () => worker()))
  return results
}

async function listDrugProjects({ drugId, drugName }) {
  let drugs = []
  if (drugId) {
    const [rows] = await pool.execute('SELECT * FROM drugs WHERE id = ?', [drugId])
    drugs = rows
  } else if (drugName) {
    const [rows] = await pool.execute('SELECT * FROM drugs WHERE name = ? ORDER BY id DESC', [drugName])
    drugs = rows
  }
  if (!drugs.length) return { success: false, message: '品种不存在' }

  for (const drug of drugs) {
    // 仅保留可做数值趋势分析的项目，排除性状、鉴别等纯定性项目
    const [itemRows] = await pool.execute(`
      SELECT ti.name, MIN(ti.id) AS first_id,
             SUM(CASE WHEN td.result = '未检出'
                       OR td.result REGEXP '^[[:space:]]*[-+]?([0-9]+([.][0-9]*)?|[.][0-9]+)([eE][-+]?[0-9]+)?$'
                      THEN 1 ELSE 0 END) AS numeric_count
      FROM test_data td
      JOIN test_items ti ON ti.id = td.test_item_id
      WHERE td.drug_id = ?
      GROUP BY ti.name
      HAVING numeric_count > 0
      ORDER BY first_id ASC
    `, [drug.id])
    if (itemRows.length) {
      return { success: true, drug, projects: itemRows.map(r => r.name) }
    }
  }
  return { success: false, message: '该品种暂无可导出的检验项目数据' }
}

async function buildTrendExportPlan({ drugId, drugName, dateFrom, dateTo }) {
  const resolved = await listDrugProjects({ drugId, drugName })
  if (!resolved.success) return resolved
  const { drug, projects: projectNames } = resolved
  const coverage = await getTrendCoverageDates(drug.id, projectNames, dateFrom, dateTo)
  const record = await findTrendAiAnalysesRecord(drug.id, coverage.dateFrom, coverage.dateTo)
  const cachedRecord = record && await isTrendAnalysisFileUsable(record) ? record : null
  return { success: true, drug, projectNames, coverage, cachedRecord }
}

function sendTrendWorkbook(res, buffer, fileName, dateStr) {
  const encoded = encodeURIComponent(fileName)
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  res.setHeader('Content-Disposition', `attachment; filename="trend_analysis_${dateStr}.xlsx"; filename*=UTF-8''${encoded}`)
  res.setHeader('Content-Length', buffer.length)
  res.send(buffer)
}

// 查询该品种+日期覆盖范围是否已有趋势分析 Excel，并返回该品种全部已分析文件
app.get('/api/analysis/export/cache', async (req, res) => {
  try {
    const plan = await buildTrendExportPlan(req.query || {})
    if (!plan.success) return res.json({ success: false, message: plan.message })
    const records = await listTrendAiAnalysesRecords(plan.drug.id)
    const pendingRequest = await findPendingTrendRequest(plan.drug.id, req.user.username, req.query.dateFrom, req.query.dateTo)
    res.json({
      success: true,
      data: {
        hit: !!plan.cachedRecord,
        drug_id: plan.drug.id,
        drug_name: plan.drug.name,
        drug_spec: plan.drug.spec || '',
        date_from: plan.coverage.dateFrom,
        date_to: plan.coverage.dateTo,
        file_name: plan.cachedRecord ? buildTrendDisplayFileName({ ...plan.cachedRecord, drug_name: plan.drug.name, drug_spec: plan.drug.spec }) : '',
        created_at: plan.cachedRecord?.created_at || null,
        can_analyze: isDataManagerRole(req.user.role),
        records,
        pending_request: pendingRequest || null
      }
    })
  } catch (error) {
    console.error('/api/analysis/export/cache error:', error.message)
    res.status(500).json({ success: false, message: error.message })
  }
})

// 下载服务器中已分析的某个趋势分析文件
app.get('/api/analysis/export/records/:id/download', async (req, res) => {
  try {
    const ready = await ensureTrendAiAnalysesTable()
    if (!ready) return res.status(500).json({ success: false, message: '分析记录表不可用，请稍后重试' })
    const [rows] = await pool.execute(
      `SELECT a.*, d.spec AS drug_spec
       FROM trend_ai_analyses a
       LEFT JOIN drugs d ON d.id = a.drug_id
       WHERE a.id = ? LIMIT 1`,
      [req.params.id]
    )
    const record = rows[0]
    if (!record || !record.file_path) return res.status(404).json({ success: false, message: '未找到该分析文件' })
    if (!(await isTrendAnalysisFileUsable(record))) {
      return res.status(404).json({ success: false, message: '该历史分析文件已失效，请联系管理员重新生成' })
    }
    let buffer
    try {
      buffer = await fs.promises.readFile(record.file_path)
    } catch {
      return res.status(404).json({ success: false, message: '分析文件已不存在，请联系管理员重新生成' })
    }
    const now = new Date()
    const dateStr = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`
    const fileName = buildTrendDisplayFileName(record)
    sendTrendWorkbook(res, buffer, fileName, dateStr)
  } catch (error) {
    console.error('/api/analysis/export/records/:id/download error:', error.message)
    res.status(500).json({ success: false, message: error.message })
  }
})

// 普通用户提交趋势分析申请（由管理员或数据管理员处理）
app.post('/api/analysis/export/requests', async (req, res) => {
  try {
    if (!(await ensureTrendAnalysisRequestsTable())) {
      return res.status(500).json({ success: false, message: '申请数据表初始化失败，请稍后重试' })
    }
    const { drugId, drugName, dateFrom, dateTo, remark } = req.body || {}
    const plan = await buildTrendExportPlan({ drugId, drugName, dateFrom, dateTo })
    if (!plan.success) return res.status(400).json({ success: false, message: plan.message })
    const drug = plan.drug
    const df = normalizeRequestDate(dateFrom)
    const dt = normalizeRequestDate(dateTo)
    const requester = String(req.user.username || '')
    const [existing] = await pool.execute(
      `SELECT id, date_from, date_to, created_at
       FROM trend_analysis_requests
       WHERE drug_id = ? AND requester = ? AND status = 'pending' AND date_from = ? AND date_to = ?
       ORDER BY id DESC LIMIT 1`,
      [drug.id, requester, df, dt]
    )
    if (existing.length) {
      return res.json({
        success: true,
        message: '该品种的分析申请已提交，正在等待管理员或数据管理员处理',
        data: { id: existing[0].id, already: true }
      })
    }
    const cleanRemark = cleanRequestField(remark, 500)
    const [r] = await pool.execute(
      `INSERT INTO trend_analysis_requests
       (drug_id, drug_name, date_from, date_to, requester, requester_name, remark, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
      [
        drug.id,
        drug.name || '',
        df,
        dt,
        requester,
        getRequestUserName(req.user) || requester,
        cleanRemark || null,
        nowUTC()
      ]
    )
    res.json({
      success: true,
      message: '分析申请已提交，管理员或数据管理员处理后即可下载分析文件',
      data: { id: r.insertId }
    })
  } catch (error) {
    console.error('/api/analysis/export/requests POST error:', error.message)
    res.status(500).json({ success: false, message: error.message })
  }
})

// 管理员/数据管理员查询趋势分析申请列表
app.get('/api/analysis/export/requests', requireDataManager, async (req, res) => {
  try {
    if (!(await ensureTrendAnalysisRequestsTable())) {
      return res.status(500).json({ success: false, message: '申请数据表初始化失败，请稍后重试' })
    }
    const status = cleanRequestField(req.query.status, 20) || 'pending'
    let sql = `SELECT r.*, d.spec AS drug_spec
      FROM trend_analysis_requests r
      LEFT JOIN drugs d ON d.id = r.drug_id`
    const params = []
    if (status !== 'all') {
      sql += ' WHERE r.status = ?'
      params.push(status)
    }
    sql += ' ORDER BY r.created_at DESC, r.id DESC'
    const [rows] = await pool.execute(sql, params)
    res.json({ success: true, data: rows })
  } catch (error) {
    console.error('/api/analysis/export/requests GET error:', error.message)
    res.status(500).json({ success: false, message: error.message })
  }
})

app.get('/api/analysis/export/requests/pending-count', requireDataManager, async (req, res) => {
  try {
    if (!(await ensureTrendAnalysisRequestsTable())) return res.json({ success: true, data: { pendingCount: 0 } })
    const [[{ pendingCount }]] = await pool.execute(
      "SELECT COUNT(*) AS pendingCount FROM trend_analysis_requests WHERE status = 'pending'"
    )
    res.json({ success: true, data: { pendingCount } })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

app.post('/api/analysis/export/requests/:id/approve', requireDataManager, async (req, res) => {
  try {
    if (!(await ensureTrendAnalysisRequestsTable())) {
      return res.status(500).json({ success: false, message: '申请数据表初始化失败，请稍后重试' })
    }
    const remark = cleanRequestField(req.body && req.body.remark, 500)
    const [result] = await pool.execute(
      `UPDATE trend_analysis_requests
       SET status = 'approved', handled_at = ?, handled_by = ?, handled_name = ?, handle_remark = ?
       WHERE id = ? AND status = 'pending'`,
      [nowUTC(), req.user.username, getRequestUserName(req.user) || null, remark || '已处理', req.params.id]
    )
    if (!result.affectedRows) return res.json({ success: false, message: '申请不存在或已处理' })
    res.json({ success: true, message: '已标记为已处理' })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

app.post('/api/analysis/export/requests/:id/reject', requireDataManager, async (req, res) => {
  try {
    if (!(await ensureTrendAnalysisRequestsTable())) {
      return res.status(500).json({ success: false, message: '申请数据表初始化失败，请稍后重试' })
    }
    const remark = cleanRequestField(req.body && req.body.remark, 500)
    const [result] = await pool.execute(
      `UPDATE trend_analysis_requests
       SET status = 'rejected', handled_at = ?, handled_by = ?, handled_name = ?, handle_remark = ?
       WHERE id = ? AND status = 'pending'`,
      [nowUTC(), req.user.username, getRequestUserName(req.user) || null, remark || null, req.params.id]
    )
    if (!result.affectedRows) return res.json({ success: false, message: '申请不存在或已处理' })
    res.json({ success: true, message: '已拒绝该申请' })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

// 导出趋势分析 Excel 报告（该品种所有项目各占一个工作表，含趋势图与 AI 分析）
app.post('/api/analysis/export', async (req, res) => {
  try {
    const { drugId, drugName, dateFrom, dateTo, chartImages, chartImage, projectName: legacyProjectName } = req.body || {}
    const plan = await buildTrendExportPlan({ drugId, drugName, dateFrom, dateTo })
    if (!plan.success) return res.status(400).json({ success: false, message: plan.message })

    const { drug, projectNames, coverage } = plan
    const now = new Date()
    const dateStr = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`
    const fileName = buildTrendReportFileName({ drugName: drug.name, drugSpec: drug.spec, dateStr })
    const canAnalyze = isDataManagerRole(req.user.role)

    // 已分析过的品种+日期覆盖范围，直接下载服务器保存的 Excel，不再调用 AI 分析
    if (plan.cachedRecord) {
      const record = plan.cachedRecord
      try {
        const cachedBuffer = await fs.promises.readFile(record.file_path)
        const cachedFileName = buildTrendDisplayFileName({ ...record, drug_name: drug.name, drug_spec: drug.spec })
        return sendTrendWorkbook(res, cachedBuffer, cachedFileName, dateStr)
      } catch (e) {
        console.warn('读取趋势分析缓存文件失败，将重新生成:', e.message)
      }
    }

    // 普通用户不能发起 AI 分析，只能下载已分析文件或提交申请
    if (!canAnalyze) {
      return res.status(403).json({
        success: false,
        code: 'TREND_ANALYSIS_FORBIDDEN',
        message: '普通用户不能使用 AI 分析，请从已分析文件中选择下载，或向管理员/数据管理员提交分析申请'
      })
    }

    const imageMap = (chartImages && typeof chartImages === 'object' && !Array.isArray(chartImages)) ? { ...chartImages } : {}
    if (typeof chartImage === 'string' && legacyProjectName && !imageMap[legacyProjectName]) {
      imageMap[legacyProjectName] = chartImage
    }

    const results = await mapWithConcurrency(projectNames, 3, async (projectName) => {
      const result = await computeAnalysisData({ drugId: drug.id, projectName, dateFrom, dateTo })
      const data = result.success
        ? result.data
        : {
            drug: { name: drug.name, category: drug.category, type: drug.type, approval_number: drug.approval_number, spec: drug.spec, manufacturer: drug.manufacturer },
            stats: { mean: '-', sd: '-', cv: '-', min: '-', max: '-', count: 0 },
            history: [],
            lowerLimit: null,
            upperLimit: null,
            unit: '',
            controlLimits: null,
            ootRule: loadConfig().ootRule || '3sd'
          }
      const chartBuffer = decodeChartImage(imageMap[projectName])
      const ai = await requestTrendAiAnalysis(data, projectName)
      if (ai.error) console.warn(`Trend export AI fallback [${drug.name}/${projectName}]:`, ai.error)
      return { projectName, data, ai, chartBuffer }
    })

    const buffer = await buildTrendReportWorkbook({ projects: results })

    // 同步保存一份 Excel 到服务器 uploads/trend-reports 目录；路径按品种ID+覆盖日期唯一，避免同名不同规格文件互相覆盖
    const saveDir = path.join(__dirname, '../uploads/trend-reports')
    await fs.promises.mkdir(saveDir, { recursive: true })
    const savedPath = await buildTrendStoragePath(saveDir, {
      drugId: drug.id,
      drugName: drug.name,
      drugSpec: drug.spec,
      dateStr,
      dateFrom: coverage.dateFrom,
      dateTo: coverage.dateTo
    })
    await fs.promises.writeFile(savedPath, buffer)
    await saveTrendAiAnalysesRecord({
      drugId: drug.id,
      drugName: drug.name,
      dateFrom: coverage.dateFrom,
      dateTo: coverage.dateTo,
      filePath: savedPath,
      fileName
    })
    await completeMatchingTrendRequests({
      drugId: drug.id,
      dateFrom,
      dateTo,
      user: req.user,
      remark: '已生成趋势分析报告'
    })

    sendTrendWorkbook(res, buffer, fileName, dateStr)
  } catch (error) {
    console.error('/api/analysis/export error:', error.message)
    res.status(500).json({ success: false, message: '导出失败：' + error.message })
  }
})

// 获取趋势详情
app.get('/api/trend/:drugId/:testItemId', async (req, res) => {
  try {
    const { drugId, testItemId } = req.params

    const [[drug]] = await pool.execute('SELECT * FROM drugs WHERE id = ?', [drugId])
    if (!drug) return res.json({ success: false, message: '品种不存在' })

    const [history] = await pool.execute(`
      SELECT td.*, ti.name as test_item, ti.lower_limit, ti.upper_limit
      FROM test_data td
      JOIN test_items ti ON td.test_item_id = ti.id
      WHERE td.drug_id = ? AND td.test_item_id = ?
      ORDER BY td.report_date DESC
      LIMIT 20
    `, [drugId, testItemId])

    const vals = history.map(h => parseFloat(h.result)).filter(n => !isNaN(n))
    const stats = vals.length ? {
      count: vals.length,
      mean: parseFloat((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(10)),
      sd: vals.length > 1 ? parseFloat(Math.sqrt(vals.reduce((sum, v) => sum + (v - vals.reduce((a, b) => a + b, 0) / vals.length) ** 2, 0) / (vals.length - 1)).toFixed(10)) : 0,
      cv: parseFloat(((vals.length > 1 ? Math.sqrt(vals.reduce((sum, v) => sum + (v - vals.reduce((a, b) => a + b, 0) / vals.length) ** 2, 0) / (vals.length - 1)) : 0) / (vals.reduce((a, b) => a + b, 0) / vals.length) * 100).toFixed(10)),
      min: parseFloat(Math.min(...vals).toFixed(10)),
      max: parseFloat(Math.max(...vals).toFixed(10))
    } : { count: 0, mean: '-', sd: '-', cv: '-', min: '-', max: '-' }
    
    res.json({
      success: true,
      data: {
        drug,
        history: history.map(h => ({
          id: h.id,
          batch: h.batch_number,
          prodDate: h.production_date ? (typeof h.production_date === 'string' ? h.production_date.slice(0, 10) : `${h.production_date.getFullYear()}-${String(h.production_date.getMonth()+1).padStart(2,'0')}-${String(h.production_date.getDate()).padStart(2,'0')}`) : null,
          testDate: (() => { const d = h.report_date; if (!d) return ''; if (typeof d === 'string') return d.slice(0, 10); try { const dt = new Date(d); if (isNaN(dt.getTime())) return String(d); return `${dt.getFullYear()}-${String(dt.getMonth()+1).padStart(2,'0')}-${String(dt.getDate()).padStart(2,'0')}` } catch { return String(d) } })(),
          result: h.result,
          range: (() => {
            const lo = h.lower_limit, hi = h.upper_limit
            const clean = (v) => String(v).replace(/%/g, '')
            if (lo && hi) return `${clean(lo)}% ~ ${clean(hi)}%`
            if (lo) return `≥ ${clean(lo)}%`
            if (hi) return `≤ ${clean(hi)}%`
            return '-'
	  })()
        }))
      }
    })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

// 获取人员列表
app.get('/api/personnel', async (req, res) => {
  try {
    const { department, status, keyword } = req.query
    let sql = `
      SELECT u.id, u.username, u.real_name as name, u.role,
             p.department, p.position, p.phone, p.email,
             p.entry_date, IFNULL(p.status, 1) as status
      FROM users u
      LEFT JOIN personnel p ON u.username = p.username
      WHERE 1=1
    `
    const params = []
    if (department) {
      sql += ' AND p.department = ?'
      params.push(department)
    }
    if (status !== undefined && status !== '') {
      sql += ' AND IFNULL(p.status, 1) = ?'
      params.push(Number(status))
    }
    if (keyword) {
      sql += ' AND (u.real_name LIKE ? OR u.username LIKE ? OR p.department LIKE ? OR p.position LIKE ?)'
      const kw = `%${keyword}%`
      params.push(kw, kw, kw, kw)
    }
    sql += ' ORDER BY u.id'
    const [rows] = await pool.execute(sql, params)
    const data = rows.map(r => ({
      id: r.id, name: r.name, username: r.username,
      department: r.department || '', position: r.position || '',
      phone: r.phone || '', email: r.email || '',
      role: r.role, status: r.status,
      entry_date: r.entry_date ? (() => { const d = new Date(r.entry_date); if (isNaN(d.getTime())) return String(r.entry_date); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}` })() : ''
    }))
    res.json({ success: true, data })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

// 获取单个人员
app.get('/api/personnel/:id', async (req, res) => {
  try {
    const [rows] = await pool.execute(`
      SELECT u.id as uid, u.username, u.real_name as name, u.role,
             p.id as pid, p.department, p.position, p.phone, p.email,
             p.entry_date, IFNULL(p.status, 1) as status
      FROM users u
      LEFT JOIN personnel p ON u.username = p.username
      WHERE u.id = ?
    `, [req.params.id])
    if (rows.length) {
      const r = rows[0]
      res.json({ success: true, data: (() => { const f = (d) => { if (!d) return ''; if (typeof d === 'string') return d.slice(0, 10); try { const dt = new Date(d); if (isNaN(dt.getTime())) return String(d); return `${dt.getFullYear()}-${String(dt.getMonth()+1).padStart(2,'0')}-${String(dt.getDate()).padStart(2,'0')}` } catch { return String(d) } }; return { id: r.uid, name: r.name, username: r.username, department: r.department || '', position: r.position || '', phone: r.phone || '', email: r.email || '', role: r.role, status: r.status, entry_date: f(r.entry_date) } })() })
    } else res.json({ success: false, message: '人员不存在' })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

// 新增人员
app.post('/api/personnel', requireAdmin, async (req, res) => {
  try {
    let { name, username, department, position, phone, email, role, status, entryDate } = req.body
    if (entryDate === '') entryDate = null
    const conn = await pool.getConnection()
    await conn.execute("SET NAMES utf8mb4")
    try {
      const [result] = await conn.execute(
        'INSERT INTO personnel (name, username, department, position, phone, email, role, status, entry_date, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
        [name, username, department, position, phone, email, role || 'user', status !== undefined ? status : 1, entryDate || null, nowUTC()]
      )
      const hashed = await bcrypt.hash('123456', SALT_ROUNDS)
      await conn.execute(
        'INSERT INTO users (username, password, real_name, role) VALUES (?, ?, ?, ?)',
        [username, hashed, name, role || 'inspector']
      )
      res.json({ success: true, id: result.insertId })
    } catch (err) {
      await conn.rollback()
      throw err
    } finally {
      conn.release()
    }
  } catch (error) {
    res.status(500).json({ success: false, message: error.code === 'ER_DUP_ENTRY' ? '用户名已存在' : error.message })
  }
})

// 更新人员（同步更新users和personnel）
app.put('/api/personnel/:id', requireAdmin, async (req, res) => {
  try {
    let { name, username, department, position, phone, email, role, status, entryDate } = req.body
    if (entryDate === '') entryDate = null
    const conn = await pool.getConnection()
    await conn.execute("SET NAMES utf8mb4")
    try {
      // 先获取原username判断是否变更
      const [old] = await conn.execute('SELECT username FROM users WHERE id = ?', [req.params.id])
      const oldUsername = old.length ? old[0].username : username

      await conn.execute(
        'UPDATE users SET username=?, real_name=?, role=? WHERE id=?',
        [username, name, role, req.params.id]
      )
      // personnel表用username关联，检查是否存在再更新或插入
      const [exist] = await conn.execute('SELECT id FROM personnel WHERE username = ?', [oldUsername])
      if (exist.length) {
        await conn.execute(
          'UPDATE personnel SET name=?, username=?, department=?, position=?, phone=?, email=?, role=?, status=?, entry_date=? WHERE username=?',
          [name, username, department, position, phone, email, role, status, entryDate, oldUsername]
        )
      } else {
        await conn.execute(
          'INSERT INTO personnel (name, username, department, position, phone, email, role, status, entry_date) VALUES (?,?,?,?,?,?,?,?,?)',
          [name, username, department, position, phone, email, role, status, entryDate]
        )
      }
      res.json({ success: true })
    } catch (err) { throw err }
    finally { conn.release() }
  } catch (error) {
    res.status(500).json({ success: false, message: error.code === 'ER_DUP_ENTRY' ? '用户名已存在' : error.message })
  }
})

// 删除人员（同步删除users和personnel）
app.delete('/api/personnel/:id', requireAdmin, async (req, res) => {
  try {
    const conn = await pool.getConnection()
    try {
      const [rows] = await conn.execute('SELECT username, real_name FROM users WHERE id = ?', [req.params.id])
      if (rows.length) {
        const username = rows[0].username
        // 不允许删除admin
        if (username === 'admin') {
          res.json({ success: false, message: '不能删除管理员账号' })
          return
        }
        await conn.execute('DELETE FROM personnel WHERE username = ?', [username])
        await conn.execute('DELETE FROM users WHERE id = ?', [req.params.id])
      }
      res.json({ success: true })
    } catch (err) { throw err }
    finally { conn.release() }
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

// 获取部门列表
app.get('/api/personnel-departments', async (req, res) => {
  try {
    const [rows] = await pool.execute('SELECT DISTINCT department FROM personnel WHERE department IS NOT NULL AND department != \'\' ORDER BY department')
    res.json({ success: true, data: rows.map(r => r.department) })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

// 修改密码
app.put('/api/user/password', async (req, res) => {
  try {
    const { oldPassword, newPassword } = req.body
    const username = req.user.username
    const [rows] = await pool.execute('SELECT id, password FROM users WHERE username = ?', [username])
    if (!rows.length || !(await bcrypt.compare(oldPassword, rows[0].password)))
      return res.json({ success: false, message: '原密码错误' })
    const hashed = await bcrypt.hash(newPassword, SALT_ROUNDS)
    await pool.execute('UPDATE users SET password = ? WHERE username = ?', [hashed, username])
    res.json({ success: true })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

// 获取当前用户信息
app.get('/api/user/me', async (req, res) => {
  try {
    const username = req.user.username
    const [rows] = await pool.execute('SELECT id, username, real_name, role FROM users WHERE username = ?', [username])
    if (rows.length) res.json({ success: true, data: rows[0] })
    else res.json({ success: false })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

// 重置密码（管理员操作）
app.put('/api/user/reset-password/:id', requireAdmin, async (req, res) => {
  try {
    const hashed = await bcrypt.hash('123456', SALT_ROUNDS)
    await pool.execute('UPDATE users SET password = ? WHERE id = ?', [hashed, req.params.id])
    res.json({ success: true })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

// === 账号申请审批（管理员）===

// 查询申请列表（默认待处理）
app.get('/api/account-requests', requireAdmin, async (req, res) => {
  try {
    if (!(await ensureAccountRequestsTable())) {
      return res.status(500).json({ success: false, message: '申请数据表初始化失败，请稍后重试' })
    }
    const status = cleanRequestField(req.query.status, 20) || 'pending'
    let sql = `
      SELECT ar.*, u.real_name AS current_real_name
      FROM account_requests ar
      LEFT JOIN users u ON u.username = ar.username
      WHERE 1 = 1
    `
    const params = []
    if (status !== 'all') { sql += ' AND ar.status = ?'; params.push(status) }
    sql += ' ORDER BY ar.created_at DESC, ar.id DESC'
    const [rows] = await pool.execute(sql, params)
    res.json({ success: true, data: rows })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

// 查询待处理数量（登录后提醒用）
app.get('/api/account-requests/pending-count', requireAdmin, async (req, res) => {
  try {
    await ensureAccountRequestsTable()
    const [[{ pendingCount }]] = await pool.execute(
      "SELECT COUNT(*) AS pendingCount FROM account_requests WHERE status = 'pending'"
    )
    res.json({ success: true, data: { pendingCount } })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

// 顶部导航消息汇总：待处理的趋势分析申请与账号申请（注册/密码重置）
app.get('/api/notifications/summary', async (req, res) => {
  try {
    const canManageAnalysis = isDataManagerRole(req.user.role)
    const isAdmin = isAdminRole(req.user.role)
    const items = []
    let analysisPendingCount = 0
    let accountPendingCount = 0

    if (canManageAnalysis && await ensureTrendAnalysisRequestsTable()) {
      const [[analysisCountRow]] = await pool.execute(
        "SELECT COUNT(*) AS cnt FROM trend_analysis_requests WHERE status = 'pending'"
      )
      analysisPendingCount = Number(analysisCountRow?.cnt || 0)
      const [rows] = await pool.execute(
        `SELECT r.id, r.drug_id, r.drug_name, r.date_from, r.date_to, r.requester, r.requester_name,
                r.remark, r.created_at, d.spec AS drug_spec
         FROM trend_analysis_requests r
         LEFT JOIN drugs d ON d.id = r.drug_id
         WHERE r.status = 'pending'
         ORDER BY r.created_at DESC, r.id DESC
         LIMIT 20`
      )
      for (const r of rows) {
        const range = r.date_from && r.date_to
          ? `${r.date_from} ~ ${r.date_to}`
          : r.date_from
            ? `${r.date_from} 起`
            : r.date_to
              ? `截至 ${r.date_to}`
              : '全部日期'
        items.push({
          key: `analysis-${r.id}`,
          category: 'analysis',
          id: r.id,
          title: `趋势分析申请：${r.drug_name || '未知品种'}${r.drug_spec ? `（${r.drug_spec}）` : ''}`,
          description: `申请人：${r.requester_name || r.requester || '-'} · ${range}`,
          created_at: r.created_at || null,
          target: '/data'
        })
      }
    }

    if (isAdmin && await ensureAccountRequestsTable()) {
      const [[accountCountRow]] = await pool.execute(
        "SELECT COUNT(*) AS cnt FROM account_requests WHERE status = 'pending'"
      )
      accountPendingCount = Number(accountCountRow?.cnt || 0)
      const [rows] = await pool.execute(
        `SELECT id, type, username, real_name, department, position, created_at
         FROM account_requests
         WHERE status = 'pending'
         ORDER BY created_at DESC, id DESC
         LIMIT 20`
      )
      for (const r of rows) {
        const isRegister = r.type === 'register'
        items.push({
          key: `account-${r.id}`,
          category: 'account',
          type: r.type,
          id: r.id,
          title: `${isRegister ? '注册申请' : '密码重置申请'}：${r.real_name || r.username || '未知用户'}`,
          description: isRegister
            ? `工号：${r.username || '-'}${r.department ? ` · ${r.department}` : ''}`
            : `工号：${r.username || '-'}`,
          created_at: r.created_at || null,
          target: '/personnel'
        })
      }
    }

    items.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
    res.json({
      success: true,
      data: {
        total: analysisPendingCount + accountPendingCount,
        analysisPendingCount,
        accountPendingCount,
        items: items.slice(0, 30)
      }
    })
  } catch (error) {
    console.error('/api/notifications/summary error:', error.message)
    res.status(500).json({ success: false, message: error.message })
  }
})

// 通过申请
app.post('/api/account-requests/:id/approve', requireAdmin, async (req, res) => {
  let conn
  try {
    if (!(await ensureAccountRequestsTable())) {
      return res.status(500).json({ success: false, message: '申请数据表初始化失败，请稍后重试' })
    }
    conn = await pool.getConnection()
    await conn.beginTransaction()
    const [rows] = await conn.execute('SELECT * FROM account_requests WHERE id = ? FOR UPDATE', [req.params.id])
    if (!rows.length) {
      await conn.rollback()
      return res.json({ success: false, message: '申请不存在' })
    }
    const r = rows[0]
    if (r.status !== 'pending') {
      await conn.rollback()
      return res.json({ success: false, message: '该申请已处理，请刷新列表' })
    }

    if (r.type === 'register') {
      const [existingUser] = await conn.execute('SELECT id FROM users WHERE username = ?', [r.username])
      const [existingPerson] = await conn.execute('SELECT id FROM personnel WHERE username = ?', [r.username])
      if (existingUser.length || existingPerson.length) {
        await conn.rollback()
        return res.json({ success: false, message: '该工号已存在，无法重复录入' })
      }
      // 申请角色不允许为管理员；管理员审批时可覆盖为合法角色
      let role = ACCOUNT_REQUEST_ROLES.includes(r.role) ? r.role : 'user'
      const overrideRole = cleanRequestField(req.body && req.body.role, 20)
      if (overrideRole && ['user', 'inspector', 'data_admin', 'admin'].includes(overrideRole)) role = overrideRole

      await conn.execute(
        'INSERT INTO personnel (name, username, department, position, phone, email, role, status, entry_date, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
        [r.real_name || r.username, r.username, r.department, r.position, r.phone, r.email, role, 1, null, nowUTC()]
      )
      const passwordHash = r.password_hash || await bcrypt.hash('123456', SALT_ROUNDS)
      await conn.execute(
        'INSERT INTO users (username, password, real_name, role) VALUES (?, ?, ?, ?)',
        [r.username, passwordHash, r.real_name || r.username, role]
      )
      await conn.execute(
        "UPDATE account_requests SET status = 'approved', handled_at = ?, handled_by = ?, remark = ? WHERE id = ?",
        [nowUTC(), req.user.username, cleanRequestField(req.body && req.body.remark, 500) || null, r.id]
      )
      await conn.commit()
      return res.json({ success: true, message: `已通过注册申请，人员「${r.real_name || r.username}」已录入` })
    }

    if (r.type === 'reset_password') {
      const [users] = await conn.execute('SELECT id FROM users WHERE username = ?', [r.username])
      if (!users.length) {
        await conn.rollback()
        return res.json({ success: false, message: '该用户不存在，无法重置密码' })
      }
      const hashed = await bcrypt.hash('123456', SALT_ROUNDS)
      await conn.execute('UPDATE users SET password = ? WHERE username = ?', [hashed, r.username])
      await conn.execute(
        "UPDATE account_requests SET status = 'approved', handled_at = ?, handled_by = ?, remark = ? WHERE id = ?",
        [nowUTC(), req.user.username, cleanRequestField(req.body && req.body.remark, 500) || null, r.id]
      )
      await conn.commit()
      return res.json({ success: true, message: `已将「${r.username}」的密码重置为默认密码 123456` })
    }

    await conn.rollback()
    res.json({ success: false, message: '未知的申请类型' })
  } catch (error) {
    if (conn) { try { await conn.rollback() } catch {} }
    res.status(500).json({ success: false, message: error.message })
  } finally {
    if (conn) conn.release()
  }
})

// 拒绝申请
app.post('/api/account-requests/:id/reject', requireAdmin, async (req, res) => {
  try {
    if (!(await ensureAccountRequestsTable())) {
      return res.status(500).json({ success: false, message: '申请数据表初始化失败，请稍后重试' })
    }
    const remark = cleanRequestField(req.body && req.body.remark, 500)
    const [result] = await pool.execute(
      "UPDATE account_requests SET status = 'rejected', handled_at = ?, handled_by = ?, remark = ? WHERE id = ? AND status = 'pending'",
      [nowUTC(), req.user.username, remark || null, req.params.id]
    )
    if (!result.affectedRows) return res.json({ success: false, message: '申请不存在或已处理' })
    res.json({ success: true, message: '已拒绝该申请' })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

// 获取用户偏好设置
app.get('/api/user/preferences', async (req, res) => {
  try {
    const username = req.user.username
    const [rows] = await pool.execute('SELECT preferences FROM personnel WHERE username = ?', [username])
    if (rows.length) {
      const prefs = rows[0].preferences ? JSON.parse(rows[0].preferences) : {}
      res.json({ success: true, data: prefs })
    } else {
      res.json({ success: true, data: {} })
    }
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

// 保存用户偏好设置
app.put('/api/user/preferences', async (req, res) => {
  try {
    const { preferences } = req.body
    const username = req.user.username
    await pool.execute('UPDATE personnel SET preferences = ? WHERE username = ?', [JSON.stringify(preferences), username])
    res.json({ success: true })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

// === Drugs API (品种管理) ===

app.get('/api/drugs', async (req, res) => {
  try {
    const { keyword, category } = req.query
    let sql = 'SELECT * FROM drugs WHERE 1=1'
    const params = []
    if (keyword) {
      sql += ' AND (name LIKE ? OR approval_number LIKE ?)'
      params.push(`%${keyword}%`, `%${keyword}%`)
    }
    if (category) {
      sql += ' AND category = ?'
      params.push(category)
    }
    sql += ' ORDER BY id DESC'
    const [rows] = await pool.execute(sql, params)
    res.json({ success: true, data: rows })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

app.post('/api/drugs', requireDataManager, async (req, res) => {
  try {
    const { name, category, type, approvalNumber, spec, manufacturer } = req.body
    const specValue = spec ? String(spec).trim() : null
    const [dup] = await pool.execute(
      'SELECT id FROM drugs WHERE name = ? AND (NULLIF(TRIM(spec), \'\') <=> ?)',
      [name, specValue]
    )
    if (dup.length) return res.json({ success: false, message: '相同品名和规格的品种已存在' })
    const [result] = await pool.execute(
      'INSERT INTO drugs (name, category, type, approval_number, spec, manufacturer) VALUES (?,?,?,?,?,?)',
      [name, category, type, approvalNumber, spec, manufacturer]
    )
    res.json({ success: true, id: result.insertId })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

// === Test Items API (检验项目管理) ===

app.get('/api/test-items', async (req, res) => {
  try {
    const { drugId, drugName } = req.query
    let sql = "SELECT ti.*, d.name as drug_name, d.spec as drug_spec FROM test_items ti LEFT JOIN drugs d ON ti.drug_id = d.id"
    const params = []

    const drugIds = []
    if (drugId) {
      drugIds.push(drugId)
    } else if (drugName) {
      const [matched] = await pool.execute('SELECT id FROM drugs WHERE name = ?', [drugName])
      for (const m of matched) drugIds.push(m.id)
    }

    if (drugIds.length) {
      sql += ` WHERE (ti.drug_id IN (${drugIds.map(() => '?').join(',')})`
      for (const id of drugIds) params.push(id)

      sql += ` OR (ti.drug_id IS NULL AND ti.name NOT IN (SELECT name FROM test_items WHERE drug_id IN (${drugIds.map(() => '?').join(',')}))))`
      for (const id of drugIds) params.push(id)
    }

    sql += ' ORDER BY ti.id ASC'
    const [rows] = await pool.execute(sql, params)

    if (drugIds.length) {
      // 从 drugs 表获取品种全名+规格
      if (drugId) {
        const [d] = await pool.execute('SELECT name, spec FROM drugs WHERE id = ?', [drugId])
        if (d.length) {
          for (const r of rows) {
            r.drug_name = d[0].name
            r.drug_spec = d[0].spec
          }
        }
      } else {
        // 按 drug_id 补名称
        const drugMap = {}
        for (const r of rows) {
          if (r.drug_id && !drugMap[r.drug_id]) drugMap[r.drug_id] = true
        }
        const ids = Object.keys(drugMap)
        if (ids.length) {
          const [dr] = await pool.execute(`SELECT id, name, spec FROM drugs WHERE id IN (${ids.join(',')})`)
          const nameMap = Object.fromEntries(dr.map(x => [x.id, { name: x.name, spec: x.spec }]))
          for (const r of rows) {
            if (r.drug_id && nameMap[r.drug_id]) {
              r.drug_name = nameMap[r.drug_id].name
              r.drug_spec = nameMap[r.drug_id].spec
            }
          }
        }
      }
    } else {
      // 无筛选：为全局项目补 drug_name
      const globalItems = rows.filter(r => !r.drug_name)
      if (globalItems.length) {
        const ids = globalItems.map(r => r.id)
        const [tdRows] = await pool.execute(`
          SELECT td.test_item_id, d.name FROM test_data td
          JOIN drugs d ON td.drug_id = d.id
          WHERE td.test_item_id IN (${ids.map(() => '?').join(',')})
          GROUP BY td.test_item_id, d.id
          ORDER BY td.test_item_id, COUNT(*) DESC
        `, ids)
        const nameMap = {}
        for (const tr of tdRows) {
          if (!nameMap[tr.test_item_id]) nameMap[tr.test_item_id] = tr.name
        }
        for (const r of rows) {
          if (!r.drug_name) r.drug_name = nameMap[r.id] || '全局'
        }
      }
    }

    res.json({ success: true, data: rows })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

app.post('/api/test-items', requireDataManager, async (req, res) => {
  try {
    const { name, drugId, unit, lowerLimit, upperLimit } = req.body
    const [r] = await pool.execute('INSERT INTO test_items (name, drug_id, unit, lower_limit, upper_limit) VALUES (?,?,?,?,?)',
      [name, drugId || null, unit, lowerLimit, upperLimit])
    res.json({ success: true, id: r.insertId })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

app.put('/api/test-items/:id', requireDataManager, async (req, res) => {
  try {
    const { name, drugId, unit, lowerLimit, upperLimit } = req.body
    // 如果编辑的是全局项目(drug_id IS NULL)且指定了品种，则创建一份品种专属副本而非原地修改
    if (drugId) {
      const [[item]] = await pool.execute('SELECT drug_id FROM test_items WHERE id = ?', [req.params.id])
      if (item && item.drug_id === null) {
        const [r] = await pool.execute(
          'INSERT INTO test_items (name, drug_id, unit, lower_limit, upper_limit) VALUES (?,?,?,?,?)',
          [name, drugId, unit, lowerLimit, upperLimit]
        )
        res.json({ success: true, id: r.insertId })
        return
      }
    }
    await pool.execute('UPDATE test_items SET name=?, drug_id=?, unit=?, lower_limit=?, upper_limit=? WHERE id=?',
      [name, drugId || null, unit, lowerLimit, upperLimit, req.params.id])
    res.json({ success: true })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

app.delete('/api/test-items/:id', requireDataManager, async (req, res) => {
  try {
    await pool.execute('DELETE FROM test_data WHERE test_item_id = ?', [req.params.id])
    await pool.execute('DELETE FROM test_items WHERE id = ?', [req.params.id])
    res.json({ success: true })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

// === Reports API (检验报告) ===

import path from 'path'
import { fileURLToPath } from 'url'
import fs from 'fs'
import multer from 'multer'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const uploadDir = path.join(__dirname, '../uploads/reports')
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true })

app.use('/uploads/avatars', express.static(path.join(__dirname, '../uploads/avatars')))

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => cb(null, Date.now() + '-' + file.originalname)
})
const upload = multer({ storage, fileFilter: (req, file, cb) => {
  if (file.mimetype === 'application/pdf') cb(null, true)
  else cb(new Error('仅支持PDF文件'))
}})

// 头像上传
const avatarDir = path.join(__dirname, '../uploads/avatars')
if (!fs.existsSync(avatarDir)) fs.mkdirSync(avatarDir, { recursive: true })

const avatarStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, avatarDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname) || '.jpg'
    cb(null, Date.now() + '-' + Math.round(Math.random() * 1E9) + ext)
  }
})
const avatarUpload = multer({
  storage: avatarStorage,
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) cb(null, true)
    else cb(new Error('仅支持图片文件'))
  },
  limits: { fileSize: 2 * 1024 * 1024 }
})

app.post('/api/user/avatar', avatarUpload.single('avatar'), async (req, res) => {
  try {
    if (!req.file) return res.json({ success: false, message: '请选择图片文件' })
    const username = req.user.username
    const avatarUrl = `/uploads/avatars/${req.file.filename}`
    // 删除旧头像文件
    const [old] = await pool.execute('SELECT avatar FROM personnel WHERE username = ?', [username])
    if (old.length && old[0].avatar) {
      const oldPath = path.join(__dirname, '..', old[0].avatar)
      if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath)
    }
    await pool.execute('UPDATE personnel SET avatar = ? WHERE username = ?', [avatarUrl, username])
    res.json({ success: true, data: { avatar: avatarUrl } })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

app.get('/api/user/avatar', async (req, res) => {
  try {
    const username = req.user.username
    const [rows] = await pool.execute('SELECT avatar FROM personnel WHERE username = ?', [username])
    if (rows.length && rows[0].avatar) {
      res.json({ success: true, data: { avatar: rows[0].avatar } })
    } else {
      res.json({ success: false })
    }
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

function cleanupTempUpload(file) {
  if (!file || !file.filename) return
  try {
    const p = path.join(uploadDir, file.filename)
    if (fs.existsSync(p)) fs.unlinkSync(p)
  } catch {}
}

// 统一保存检验报告（厂检 / 自检）到 reports 表。
// 同一「品种 + 批号 + 类型」只保留一条记录，重复上传即覆盖，确保检验台账与检验报告管理共用同一份数据。
async function saveInspectionReport({ drugId, batch, reportType, file }) {
  const type = reportType === 'self' ? 'self' : 'factory'
  const typeLabel = type === 'self' ? '自检' : '厂检'
  const [drugRows] = await pool.execute('SELECT name, category FROM drugs WHERE id = ?', [drugId])
  if (!drugRows.length) {
    const err = new Error('品种不存在')
    err.status = 400
    throw err
  }
  const drugName = drugRows[0].name || '未命名品种'
  const category = drugRows[0].category || '未分类'

  const safeCat = category.replace(/[\\/:*?"<>|]/g, '_')
  const safeName = drugName.replace(/[\\/:*?"<>|]/g, '_')
  const rawBatch = String(batch || '').trim()
  const safeBatch = rawBatch.replace(/[\\/:*?"<>|]/g, '_')

  // 从批号提取年份和月份（前2位年份，中间2位月份）
  let yearMonthDir = ''
  if (safeBatch && safeBatch.length >= 4) {
    const yy = safeBatch.substring(0, 2)
    const mm = safeBatch.substring(2, 4)
    const yyyy = parseInt(yy, 10) < 70 ? '20' + yy : '19' + yy
    yearMonthDir = path.join(yyyy + '年', mm + '月')
  }

  const relDir = yearMonthDir ? path.join(safeCat, safeName, yearMonthDir) : path.join(safeCat, safeName)
  const targetDir = path.join(uploadDir, relDir)
  if (!fs.existsSync(targetDir)) fs.mkdirSync(targetDir, { recursive: true })

  const ext = path.extname(file.originalname || '').toLowerCase() || '.pdf'
  // 文件名区分厂检 / 自检，避免同一批次互相覆盖
  const plainName = safeBatch ? `${safeName}-${safeBatch}-${typeLabel}${ext}` : `${safeName}-${typeLabel}${ext}`
  const relPath = path.join(relDir, plainName)
  const targetPath = path.join(uploadDir, relPath)

  const tempPath = path.join(uploadDir, file.filename)
  if (fs.existsSync(targetPath)) fs.unlinkSync(targetPath)
  fs.renameSync(tempPath, targetPath)

  const originalName = (() => { try { return Buffer.from(file.originalname, 'latin1').toString('utf8') } catch { return file.originalname } })()
  const batchValue = rawBatch || null

  if (batchValue) {
    const [existing] = await pool.execute(
      'SELECT id, filename FROM reports WHERE drug_id = ? AND batch_number = ? AND report_type = ? ORDER BY id DESC',
      [drugId, batchValue, type]
    )
    if (existing.length) {
      await pool.execute(
        'UPDATE reports SET filename = ?, original_name = ?, file_size = ?, created_at = ? WHERE id = ?',
        [relPath, originalName, file.size, nowUTC(), existing[0].id]
      )
      // 清理同一批次的重复记录及其旧文件
      for (const dup of existing.slice(1)) {
        if (dup.filename) {
          const dupPath = path.resolve(uploadDir, dup.filename)
          if (dupPath !== path.resolve(targetPath)) {
            try { if (fs.existsSync(dupPath)) fs.unlinkSync(dupPath) } catch {}
          }
        }
        await pool.execute('DELETE FROM reports WHERE id = ?', [dup.id])
      }
    } else {
      await pool.execute(
        'INSERT INTO reports (drug_id, batch_number, report_type, filename, original_name, file_size, created_at) VALUES (?,?,?,?,?,?,?)',
        [drugId, batchValue, type, relPath, originalName, file.size, nowUTC()]
      )
    }
  } else {
    await pool.execute(
      'INSERT INTO reports (drug_id, batch_number, report_type, filename, original_name, file_size, created_at) VALUES (?,?,?,?,?,?,?)',
      [drugId, null, type, relPath, originalName, file.size, nowUTC()]
    )
  }

  return { filename: relPath, reportType: type }
}

app.post('/api/reports/upload', requireDataManager, upload.single('file'), async (req, res) => {
  try {
    const { drugId, batch } = req.body
    if (!drugId) { cleanupTempUpload(req.file); return res.status(400).json({ success: false, message: '请选择品种' }) }
    if (!req.file) return res.status(400).json({ success: false, message: '请选择PDF文件' })

    const result = await saveInspectionReport({ drugId, batch, reportType: req.body.reportType, file: req.file })
    res.json({ success: true, filename: result.filename, report_type: result.reportType })
  } catch (error) {
    cleanupTempUpload(req.file)
    res.status(error.status || 500).json({ success: false, message: error.message })
  }
})

app.get('/api/batches', async (req, res) => {
  try {
    const { drugId } = req.query
    if (!drugId) return res.status(400).json({ success: false, message: '请提供品种ID' })
    const [rows] = await pool.execute(
      'SELECT DISTINCT batch_number FROM test_data WHERE drug_id = ? AND batch_number IS NOT NULL ORDER BY batch_number DESC',
      [drugId]
    )
    res.json({ success: true, data: rows.map(r => r.batch_number) })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

app.get('/api/reports', async (req, res) => {
  try {
    const [rows] = await pool.execute(`
      SELECT r.*, d.name as drug_name
      FROM reports r
      LEFT JOIN drugs d ON r.drug_id = d.id
      ORDER BY r.created_at DESC
    `)
    res.json({ success: true, data: rows.map(r => {
      if (r.original_name) {
        const decoded = Buffer.from(r.original_name, 'latin1').toString('utf8')
        const roundtrip = Buffer.from(decoded, 'utf8').toString('latin1')
        if (roundtrip === r.original_name && decoded !== r.original_name) {
          r.original_name = decoded
        }
      }
      const typeLabel = (r.report_type || 'factory') === 'self' ? '自检' : '厂检'
      return {
        ...r,
        report_type: r.report_type || 'factory',
        display_name: r.batch_number ? `${r.drug_name || ''}-${r.batch_number}-${typeLabel}.pdf` : r.filename
      }
    }) })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

app.delete('/api/reports/:id', requireDataManager, async (req, res) => {
  try {
    const [rows] = await pool.execute('SELECT filename FROM reports WHERE id = ?', [req.params.id])
    if (rows.length) {
      const filepath = path.join(uploadDir, rows[0].filename)
      if (fs.existsSync(filepath)) fs.unlinkSync(filepath)
      await pool.execute('DELETE FROM reports WHERE id = ?', [req.params.id])
    }
    res.json({ success: true })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

// === 批次厂检报告 / 自检报告 ===
// 沿用「检验报告管理」的保存规则：uploads/reports/{分类}/{品种名}/{年}年/{月}月/{品种名}-{批号}-{厂检|自检}.{ext}
// 批号前 2 位为年份、随后 2 位为月份（与报告管理一致）
const legacyBatchReportDir = path.join(__dirname, '../uploads/batch-reports')

function sanitizePathSegment(value) {
  return String(value || '').replace(/[\\/:*?"<>|]/g, '_')
}

// 兼容早期保存在 uploads/batch-reports 下的文件
function resolveBatchReportFile(filename) {
  if (!filename) return ''
  const inReports = path.resolve(uploadDir, filename)
  if (fs.existsSync(inReports)) return inReports
  const legacy = path.resolve(legacyBatchReportDir, filename)
  if (fs.existsSync(legacy)) return legacy
  return inReports
}

const batchReportStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase() || '.pdf'
    cb(null, `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`)
  }
})
const batchReportUploadMiddle = multer({
  storage: batchReportStorage,
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = ['application/pdf', 'image/jpeg', 'image/png']
    if (allowed.includes(file.mimetype)) cb(null, true)
    else cb(new Error('仅支持 PDF、JPG、PNG 格式的文件'))
  }
})
function batchReportUpload(req, res, next) {
  batchReportUploadMiddle.single('file')(req, res, (err) => {
    if (err) return res.status(400).json({ success: false, message: err.message })
    next()
  })
}
function removeUploadedFile(file) {
  if (!file || !file.path) return
  try { if (fs.existsSync(file.path)) fs.unlinkSync(file.path) } catch {}
}

// 上传/替换某批次的厂检报告或自检报告（兼容接口，实际写入 reports 表）
app.post('/api/batch-reports/upload', requireDataManager, batchReportUpload, async (req, res) => {
  try {
    const drugId = Number(req.body.drugId)
    const batch = cleanRequestField(req.body.batch, 50)
    const reportType = req.body.reportType === 'self' ? 'self' : 'factory'
    if (!drugId) { removeUploadedFile(req.file); return res.json({ success: false, message: '请选择品种' }) }
    if (!batch) { removeUploadedFile(req.file); return res.json({ success: false, message: '缺少批号' }) }
    if (!req.file) return res.json({ success: false, message: '请选择文件' })

    const result = await saveInspectionReport({ drugId, batch, reportType, file: req.file })
    res.json({ success: true, message: '上传成功', filename: result.filename })
  } catch (error) {
    removeUploadedFile(req.file)
    res.status(error.status || 500).json({ success: false, message: error.message })
  }
})

// 查看/下载报告（兼容接口，读取 reports 表，所有登录用户可访问）
app.get('/api/batch-reports/:id/file', async (req, res) => {
  try {
    const [rows] = await pool.execute('SELECT filename, original_name FROM reports WHERE id = ?', [req.params.id])
    if (!rows.length) return res.status(404).send('报告不存在')
    const filePath = resolveBatchReportFile(rows[0].filename)
    if (!filePath || !fs.existsSync(filePath)) return res.status(404).send('文件不存在')
    const originalName = rows[0].original_name || rows[0].filename
    const ext = path.extname(originalName).toLowerCase()
    const mimeMap = { '.pdf': 'application/pdf', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png' }
    res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(originalName)}`)
    res.setHeader('Content-Type', mimeMap[ext] || 'application/octet-stream')
    res.sendFile(filePath)
  } catch {
    res.status(500).send('服务器错误')
  }
})

// 删除报告（兼容接口，删除 reports 表记录；管理员 / 数据管理员）
app.delete('/api/batch-reports/:id', requireDataManager, async (req, res) => {
  try {
    const [rows] = await pool.execute('SELECT filename FROM reports WHERE id = ?', [req.params.id])
    if (rows.length) {
      const filePath = resolveBatchReportFile(rows[0].filename)
      if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath)
      await pool.execute('DELETE FROM reports WHERE id = ?', [req.params.id])
    }
    res.json({ success: true })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

app.put('/api/drugs/:id', requireDataManager, async (req, res) => {
  try {
    const { name, category, type, approvalNumber, spec, manufacturer } = req.body
    const specValue = spec ? String(spec).trim() : null
    const [dup] = await pool.execute(
      'SELECT id FROM drugs WHERE name = ? AND (NULLIF(TRIM(spec), \'\') <=> ?) AND id <> ?',
      [name, specValue, req.params.id]
    )
    if (dup.length) return res.json({ success: false, message: '相同品名和规格的品种已存在' })
    await pool.execute(
      'UPDATE drugs SET name=?, category=?, type=?, approval_number=?, spec=?, manufacturer=? WHERE id=?',
      [name, category, type, approvalNumber, spec, manufacturer, req.params.id]
    )
    res.json({ success: true })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

app.delete('/api/drugs/:id', requireDataManager, async (req, res) => {
  try {
    const conn = await pool.getConnection()
    try {
      await conn.execute('DELETE FROM test_data WHERE drug_id = ?', [req.params.id])
      await conn.execute('DELETE FROM drugs WHERE id = ?', [req.params.id])
      res.json({ success: true })
    } catch (err) { throw err }
    finally { conn.release() }
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

app.get('/api/drug-categories', async (req, res) => {
  try {
    const [rows] = await pool.execute('SELECT * FROM categories ORDER BY id ASC')
    res.json({ success: true, data: rows })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

// Categories CRUD

app.post('/api/drug-categories', requireDataManager, async (req, res) => {
  try {
    const { name } = req.body
    if (!name || !name.trim()) return res.json({ success: false, message: '分类名称不能为空' })
    const [r] = await pool.execute('INSERT INTO categories (name) VALUES (?)', [name.trim()])
    res.json({ success: true, id: r.insertId })
  } catch (error) {
    res.status(500).json({ success: false, message: error.code === 'ER_DUP_ENTRY' ? '分类名称已存在' : error.message })
  }
})

app.put('/api/drug-categories/:id', requireDataManager, async (req, res) => {
  try {
    const { name } = req.body
    if (!name || !name.trim()) return res.json({ success: false, message: '分类名称不能为空' })
    const [oldCat] = await pool.execute('SELECT name FROM categories WHERE id = ?', [req.params.id])
    const oldName = oldCat.length ? oldCat[0].name : null
    await pool.execute('UPDATE categories SET name = ? WHERE id = ?', [name.trim(), req.params.id])
    // 同步更新 drugs 表中的分类名称
    if (oldName) {
      await pool.execute('UPDATE drugs SET category = ? WHERE category = ?', [name.trim(), oldName])
    }
    res.json({ success: true })
  } catch (error) {
    res.status(500).json({ success: false, message: error.code === 'ER_DUP_ENTRY' ? '分类名称已存在' : error.message })
  }
})

app.delete('/api/drug-categories/:id', requireDataManager, async (req, res) => {
  try {
    const [oldCat] = await pool.execute('SELECT name FROM categories WHERE id = ?', [req.params.id])
    await pool.execute('DELETE FROM categories WHERE id = ?', [req.params.id])
    // 同步清除 drugs 表中的该分类
    if (oldCat.length) {
      await pool.execute('UPDATE drugs SET category = NULL WHERE category = ?', [oldCat[0].name])
    }
    res.json({ success: true })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

app.get('/api/drug-names', async (req, res) => {
  try {
    const [rows] = await pool.execute('SELECT DISTINCT name FROM drugs ORDER BY name')
    res.json({ success: true, data: rows.map(r => r.name) })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

// === Drug Import / Export ===

const dataUpload = multer({ dest: path.join(__dirname, '../uploads/data') })

app.get('/api/drugs/export', requireDataManager, async (req, res) => {
  try {
    const [rows] = await pool.execute('SELECT * FROM drugs ORDER BY id ASC')
    const header = ['品种名称', '分类', '类型', '批准文号', '规格', '上市许可持有人']
    const body = rows.map(d => [d.name, d.category || '', d.type || '', d.approval_number || '', d.spec || '', d.manufacturer || ''])
    const ws = XLSX.utils.aoa_to_sheet([header, ...body])
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, '品种')
    ws['!cols'] = [{ wch: 24 }, { wch: 16 }, { wch: 16 }, { wch: 24 }, { wch: 12 }, { wch: 30 }]
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })
    const fileName = encodeURIComponent('品种数据.xlsx')
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${fileName}`)
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    res.send(buf)
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

app.post('/api/drugs/import', requireDataManager, dataUpload.single('file'), async (req, res) => {
  try {
    const wb = XLSX.readFile(req.file.path)
    const ws = wb.Sheets[wb.SheetNames[0]]
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1 })
    if (rows.length < 2) return res.json({ success: false, message: '文件数据不足' })
    let added = 0, updated = 0
    const errors = []
    const seenCats = new Set()
    for (let i = 1; i < rows.length; i++) {
      const row = rows[i]
      if (!row || !row[0]) continue
      const name = String(row[0]).trim()
      if (!name) continue
      try {
        const category = row[1] ? String(row[1]).trim() : null
        if (category && !seenCats.has(category)) {
          seenCats.add(category)
          try { await pool.execute('INSERT IGNORE INTO categories (name) VALUES (?)', [category]) } catch {}
        }
        const type = row[2] ? String(row[2]).trim() : null
        const approvalNumber = row[3] ? String(row[3]).trim() : null
        const spec = row[4] ? String(row[4]).trim() : null
        const manufacturer = row[5] ? String(row[5]).trim() : null
        const [exist] = await pool.execute(
          'SELECT * FROM drugs WHERE name = ? AND (spec = ? OR (spec IS NULL AND ? IS NULL))',
          [name, spec, spec])
        if (exist.length) {
          const e = exist[0]
          const same = (e.category || null) === (category || null) &&
                       (e.type || null) === (type || null) &&
                       (e.approval_number || null) === (approvalNumber || null) &&
                       (e.manufacturer || null) === (manufacturer || null)
          if (same) {
            // 信息完全相同，跳过
          } else {
            await pool.execute('UPDATE drugs SET category=?, type=?, approval_number=?, spec=?, manufacturer=? WHERE id=?',
              [category, type, approvalNumber, spec, manufacturer, e.id])
            updated++
          }
        } else {
          await pool.execute('INSERT INTO drugs (name, category, type, approval_number, spec, manufacturer) VALUES (?,?,?,?,?,?)',
            [name, category, type, approvalNumber, spec, manufacturer])
          added++
        }
      } catch (e) {
        errors.push(`第 ${i} 行「${row[0]}」: ${e.message}`)
      }
    }
    try { fs.unlinkSync(req.file.path) } catch {}
    let msg = `新增 ${added} 条，更新 ${updated} 条`
    if (errors.length) msg += `，${errors.length} 条失败`
    res.json({ success: true, message: msg, errors })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

// === Data Import API ===

import XLSX from 'xlsx'

function parseRange(str) {
  if (!str) return {}
  let s = String(str).trim()
  let unit = ''
  const unitMatch = s.match(/[a-zA-Z%°μμgΩ\/]+/)
  if (unitMatch) unit = unitMatch[0]
  s = s.replace(/[a-zA-Z%°μμgΩ\/]+/g, '').trim()
  const m1 = s.match(/^([\d.-]+)\s*[～~]\s*([\d.-]+)/)
  if (m1) return { lower_limit: m1[1], upper_limit: m1[2], unit }
  const m2 = s.match(/^≥\s*([\d.-]+)/)
  if (m2) return { lower_limit: m2[1], unit }
  const m3 = s.match(/^≤\s*([\d.-]+)/)
  if (m3) return { upper_limit: m3[1], unit }
  return {}
}

// 数据导入进度（内存记录，前端轮询获取真实处理进度）
const taskProgress = new Map()
const TASK_PROGRESS_TTL = 10 * 60 * 1000

function pruneTaskProgress() {
  const now = Date.now()
  for (const [id, p] of taskProgress) {
    if (now - (p.updatedAt || 0) > TASK_PROGRESS_TTL) taskProgress.delete(id)
  }
  if (taskProgress.size > 500) {
    let remove = taskProgress.size - 500
    for (const id of taskProgress.keys()) {
      taskProgress.delete(id)
      if (--remove <= 0) break
    }
  }
}

function setTaskProgress(id, patch) {
  if (!id) return
  const prev = taskProgress.get(id) || {}
  taskProgress.set(id, { ...prev, ...patch, updatedAt: Date.now() })
}

app.get('/api/data/import-progress/:id', requireDataManager, (req, res) => {
  pruneTaskProgress()
  const p = taskProgress.get(req.params.id)
  if (!p) return res.json({ success: false, message: '进度不存在或已过期' })
  res.json({ success: true, data: p })
})

app.get('/api/test-data/validate-progress/:id', requireDataManager, (req, res) => {
  pruneTaskProgress()
  const p = taskProgress.get(req.params.id)
  if (!p) return res.json({ success: false, message: '进度不存在或已过期' })
  res.json({ success: true, data: p })
})

app.post('/api/data/import', requireDataManager, dataUpload.single('file'), async (req, res) => {
  let importId = null
  try {
    const uploader = getRequestUserName(req.user) || req.user.username || '未知'
    importId = req.body.importId ? String(req.body.importId).slice(0, 100) : null
    pruneTaskProgress()
    setTaskProgress(importId, { phase: 'processing', percent: 0, processed: 0, total: 0, imported: 0, skipped: 0 })
    const wb = XLSX.readFile(req.file.path)
    const ws = wb.Sheets[wb.SheetNames[0]]
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1 })
    if (rows.length < 3) {
      setTaskProgress(importId, { phase: 'error', message: '文件数据不足，需要至少3行（表头行、标准范围行、数据行）' })
      return res.json({ success: false, message: '文件数据不足，需要至少3行（表头行、标准范围行、数据行）' })
    }
    const headers = rows[0]
    const itemNames = headers.slice(7).filter(h => h)
    if (!itemNames.length) {
      setTaskProgress(importId, { phase: 'error', message: '未找到检验项目列' })
      return res.json({ success: false, message: '未找到检验项目列' })
    }
    const rangeRow = rows[1] || []
    const rangeMap = {}
    for (let j = 0; j < itemNames.length; j++) {
      const val = rangeRow[j + 7]
      if (val !== undefined && val !== null && val !== '') {
        const parsed = parseRange(String(val).trim())
        if (Object.keys(parsed).length) rangeMap[itemNames[j]] = parsed
      }
    }
    const dataRowCount = rows.slice(2).filter(r => r && r[0]).length
    const totalCells = Math.max(1, dataRowCount * itemNames.length)
    let processed = 0
    setTaskProgress(importId, { total: totalCells, percent: 0 })
    let importCount = 0
    let skippedCount = 0
    const errors = []
    const conn = await pool.getConnection()
    try {
      const itemMap = {}
      const drugId = req.body.drugId || null
      for (const name of itemNames) {
        const [existing] = drugId
          ? await conn.execute(`
            SELECT ti.id, ti.lower_limit, ti.upper_limit
            FROM test_items ti
            WHERE ti.name = ? AND (ti.drug_id = ? OR ti.drug_id IS NULL)
            ORDER BY ti.drug_id IS NULL
            LIMIT 1
          `, [name, drugId])
          : await conn.execute('SELECT id, lower_limit, upper_limit FROM test_items WHERE name = ?', [name])
        if (existing.length) {
          itemMap[name] = existing[0].id
          const range = rangeMap[name]
          if (range) {
            const sets = []
            const vals = []
            if (range.lower_limit !== undefined) { sets.push('lower_limit = ?'); vals.push(range.lower_limit) }
            if (range.upper_limit !== undefined) { sets.push('upper_limit = ?'); vals.push(range.upper_limit) }
            if (range.unit) { sets.push('unit = ?'); vals.push(range.unit) }
            if (sets.length) {
              vals.push(existing[0].id)
              await conn.execute(`UPDATE test_items SET ${sets.join(', ')} WHERE id = ?`, vals)
            }
          }
        } else {
          const range = rangeMap[name] || {}
          const [r] = await conn.execute('INSERT INTO test_items (name, drug_id, lower_limit, upper_limit, unit) VALUES (?, ?, ?, ?, ?)',
            [name, drugId, range.lower_limit || null, range.upper_limit || null, range.unit || null])
          itemMap[name] = r.insertId
        }
      }
      const fmtDateFromCell = (cell) => {
        if (!cell) return null
        if (typeof cell === 'number') {
          const d = new Date((cell - 25569) * 86400 * 1000)
          return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`
        }
        return String(cell).trim().replace(/(\d{4})(\d{2})(\d{2})/, '$1-$2-$3')
      }
      for (let i = 2; i < rows.length; i++) {
        const row = rows[i]
        if (!row || !row[0]) continue
        const batch = String(row[0]).trim()
        const reportNo = row[1] ? String(row[1]).trim() : null
        const samplingDate = fmtDateFromCell(row[2])
        const reportDate = fmtDateFromCell(row[3])
        const packagingSpec = row[4] ? String(row[4]).trim() : null
        const representativeQuantity = row[5] ? String(row[5]).trim() : null
        const manufacturer = row[6] ? String(row[6]).trim() : null
        for (let j = 0; j < itemNames.length; j++) {
          processed++
          setTaskProgress(importId, {
            processed,
            total: totalCells,
            percent: Math.min(99, Math.round((processed / totalCells) * 100)),
            imported: importCount,
            skipped: skippedCount
          })
          const result = row[j + 7]
          if (result === undefined || result === null || result === '') continue
          try {
            const [dup] = await conn.execute(
              'SELECT id FROM test_data WHERE drug_id = ? AND batch_number = ? AND test_item_id = ?',
              [drugId, batch, itemMap[itemNames[j]]]
            )
            if (dup.length) { skippedCount++; continue }

            let resultStr
            if (typeof result === 'number') {
              resultStr = String(parseFloat(result.toFixed(10)))
            } else {
              resultStr = String(result).trim()
              const pctMatch = resultStr.match(/^(-?[\d.]+)\s*%$/)
              if (pctMatch) resultStr = String(parseFloat((parseFloat(pctMatch[1]) / 100).toFixed(10)))
            }
            await conn.execute(
              'INSERT INTO test_data (drug_id, test_item_id, batch_number, report_number, sampling_date, report_date, packaging_spec, representative_quantity, manufacturer, result, tester, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, \'pass\')',
              [drugId, itemMap[itemNames[j]], batch, reportNo, samplingDate, reportDate, packagingSpec, representativeQuantity, manufacturer, resultStr, uploader]
            )
            importCount++
          } catch (rowErr) {
            errors.push(`第 ${i} 行「${batch}」项目「${itemNames[j]}」: ${rowErr.message}`)
          }
        }
      }
      const fileName = (() => { try { return Buffer.from(req.file.originalname, 'latin1').toString('utf8') } catch { return req.file.originalname } })()
      await conn.execute('INSERT INTO data_imports (filename, total_rows, batch_count, created_at) VALUES (?,?,?,?)', [fileName, importCount, rows.length - 2, nowUTC()])
      let msg
      if (importCount === 0 && skippedCount > 0) {
        msg = `本次没有新增数据（${rows.length - 2} 批次）：该品种下这 ${skippedCount} 条数据已存在`
      } else {
        msg = `成功导入 ${importCount} 条数据（${rows.length - 2} 批次）`
        if (skippedCount) msg += `，跳过 ${skippedCount} 条已存在数据`
      }
      if (errors.length) msg += `，${errors.length} 条失败`
      setTaskProgress(importId, {
        phase: 'done',
        percent: 100,
        processed: totalCells,
        total: totalCells,
        imported: importCount,
        skipped: skippedCount,
        message: msg
      })
      res.json({ success: true, message: msg, errors })
    } finally { conn.release(); try { fs.unlinkSync(req.file.path) } catch {} }
  } catch (error) {
    setTaskProgress(importId, { phase: 'error', message: error.message })
    res.status(500).json({ success: false, message: error.message })
  }
})

// 质量标准
const tsDir = path.join(__dirname, '../uploads/ts')
if (!fs.existsSync(tsDir)) fs.mkdirSync(tsDir, { recursive: true })

const tsStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, tsDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.bin'
    cb(null, Date.now() + ext)
  }
})
const tsUpload = multer({
  storage: tsStorage,
  fileFilter: (req, file, cb) => {
    const allowed = ['.pdf', '.doc', '.docx', '.jpg', '.jpeg', '.png']
    const ext = path.extname(file.originalname).toLowerCase()
    if (allowed.includes(ext)) cb(null, true)
    else cb(new Error('仅支持 PDF、Word 或图片文件'))
  }
})

app.get('/api/quality-standard/:drugId', async (req, res) => {
  try {
    const drugId = req.params.drugId
    const [std] = await pool.execute('SELECT * FROM quality_standards WHERE drug_id = ?', [drugId])
    const [files] = await pool.execute('SELECT id, filename, original_name, file_size, created_at FROM quality_standard_files WHERE drug_id = ? ORDER BY created_at DESC', [drugId])
    // 修复乱码文件名（通过 latin1↔utf8 往返检测）
    for (const f of files) {
      const decoded = Buffer.from(f.original_name, 'latin1').toString('utf8')
      const roundtrip = Buffer.from(decoded, 'utf8').toString('latin1')
      if (roundtrip === f.original_name && decoded !== f.original_name) {
        f.original_name = decoded
      }
    }
    res.json({ success: true, data: { content: std.length ? std[0].content || '' : '', files } })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

app.put('/api/quality-standard/:drugId', requireDataManager, async (req, res) => {
  try {
    const drugId = req.params.drugId
    const { content } = req.body
    await pool.execute(
      'INSERT INTO quality_standards (drug_id, content) VALUES (?, ?) ON DUPLICATE KEY UPDATE content = ?',
      [drugId, content, content]
    )
    res.json({ success: true })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

app.post('/api/quality-standard/:drugId/upload', requireDataManager, (req, res, next) => {
  tsUpload.single('file')(req, res, (err) => {
    if (err) return res.status(400).json({ success: false, message: err.message || '文件上传失败' })
    next()
  })
}, async (req, res) => {
  try {
    if (!req.file) return res.json({ success: false, message: '请选择文件' })
    const drugId = req.params.drugId
    const originalName = Buffer.from(req.file.originalname, 'latin1').toString('utf8')
    await pool.execute(
      'INSERT INTO quality_standard_files (drug_id, filename, original_name, file_size) VALUES (?, ?, ?, ?)',
      [drugId, req.file.filename, originalName, req.file.size]
    )
    res.json({ success: true, data: { filename: req.file.filename, original_name: originalName } })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message }); return
  }
})

// Word 文档预览（转 HTML）
app.get('/api/quality-standard/:drugId/preview/:fileId', async (req, res) => {
  try {
    const [rows] = await pool.execute('SELECT filename, original_name FROM quality_standard_files WHERE id = ? AND drug_id = ?', [req.params.fileId, req.params.drugId])
    if (!rows.length) return res.status(404).json({ success: false, message: '文件不存在' })
    const filePath = path.join(tsDir, rows[0].filename)
    if (!fs.existsSync(filePath)) return res.status(404).json({ success: false, message: '文件不存在' })
    if (!rows[0].original_name.toLowerCase().endsWith('.docx')) return res.status(400).json({ success: false, message: '仅支持 .docx 格式预览' })
    const result = await mammoth.convertToHtml({ path: filePath })
    res.send(`<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{font-family:system-ui,sans-serif;padding:20px;line-height:1.6;color:#37474f}table{border-collapse:collapse;width:100%}td,th{border:1px solid #e0e0e0;padding:8px 12px;text-align:left}img{max-width:100%}</style></head><body>${result.value}</body></html>`)
  } catch (error) {
    res.status(500).send(`<html><body><p style="color:#c62828">预览渲染失败: ${error.message}</p></body></html>`)
  }
})

app.delete('/api/quality-standard/files/:fileId', requireDataManager, async (req, res) => {
  try {
    const [rows] = await pool.execute('SELECT filename FROM quality_standard_files WHERE id = ?', [req.params.fileId])
    if (rows.length) {
      const filePath = path.join(tsDir, rows[0].filename)
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath)
      await pool.execute('DELETE FROM quality_standard_files WHERE id = ?', [req.params.fileId])
    }
    res.json({ success: true })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

const CONFIG_PATH = path.join(path.dirname(fileURLToPath(import.meta.url)), 'config.json')

function loadConfig() {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8'))
    }
  } catch {}
  return {}
}

function saveConfig(data) {
  const cfg = loadConfig()
  Object.assign(cfg, data)
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2), 'utf-8')
}

const AI_KEY_MASK = '******'

function publicSettings(cfg) {
  const safe = { ...cfg }
  if (safe.aiApiKey) safe.aiApiKey = AI_KEY_MASK
  return safe
}

app.get('/api/settings', requireAdmin, (req, res) => {
  res.json({ success: true, data: publicSettings(loadConfig()) })
})

app.put('/api/settings', requireAdmin, (req, res) => {
  try {
    const body = { ...(req.body || {}) }
    // API Key 掩码表示不修改；显式清除时置空
    if (body.aiApiKey === AI_KEY_MASK) delete body.aiApiKey
    if (body.aiClearApiKey) {
      delete body.aiClearApiKey
      body.aiApiKey = ''
    }
    if (body.aiIntervalHours !== undefined) {
      body.aiIntervalHours = String(Math.max(1, Number(body.aiIntervalHours) || 24))
    }
    if (body.aiBatchSize !== undefined) {
      body.aiBatchSize = String(Math.max(1, Math.min(100000, Math.round(Number(body.aiBatchSize) || 2000))))
    }
    if (body.aiEnabled !== undefined) {
      body.aiEnabled = String(body.aiEnabled) === '1' ? '1' : '0'
    }
    const prev = loadConfig()
    saveConfig(body)
    const next = loadConfig()

    // 维护周期校验的下次执行时间
    if (next.aiEnabled === '1') {
      const intervalHours = Math.max(1, Number(next.aiIntervalHours) || 24)
      const intervalChanged = String(prev.aiIntervalHours ?? '') !== String(next.aiIntervalHours ?? '')
      const nextAt = next.aiNextRunAt ? Date.parse(next.aiNextRunAt) : NaN
      if (!Number.isFinite(nextAt) || intervalChanged) {
        const lastAt = next.aiLastRunAt ? Date.parse(next.aiLastRunAt) : NaN
        const candidate = Number.isFinite(lastAt)
          ? lastAt + intervalHours * 3600 * 1000
          : Date.now()
        saveConfig({ aiNextRunAt: new Date(Math.max(Date.now(), candidate)).toISOString() })
      }
    }
    res.json({ success: true })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

// ===== AI 接入与周期校验 =====

let aiValidationRunning = false
let aiSchedulerTimer = null
let aiValidationTableReady = false
let aiValidationTablePromise = null

async function ensureAiValidationTable() {
  if (aiValidationTableReady) return true
  if (aiValidationTablePromise) return aiValidationTablePromise
  aiValidationTablePromise = (async () => {
    try {
      await pool.execute(`CREATE TABLE IF NOT EXISTS ai_validation_runs (
        id int NOT NULL AUTO_INCREMENT,
        trigger_type varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'schedule',
        status varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'running',
        total int DEFAULT '0',
        pass_count int DEFAULT '0',
        fail_count int DEFAULT '0',
        qualitative_count int DEFAULT '0',
        oot_count int DEFAULT '0',
        validated_after int DEFAULT '0',
        dataset_total int DEFAULT '0',
        remaining_count int DEFAULT '0',
        ai_summary longtext COLLATE utf8mb4_unicode_ci,
        ai_error text COLLATE utf8mb4_unicode_ci,
        message varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        started_at datetime DEFAULT NULL,
        finished_at datetime DEFAULT NULL,
        PRIMARY KEY (id),
        KEY started_at (started_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`)
      // 兼容已有旧表：补充分批校验相关列
      for (const ddl of [
        "ALTER TABLE ai_validation_runs ADD COLUMN qualitative_count int DEFAULT '0'",
        "ALTER TABLE ai_validation_runs ADD COLUMN validated_after int DEFAULT '0'",
        "ALTER TABLE ai_validation_runs ADD COLUMN dataset_total int DEFAULT '0'",
        "ALTER TABLE ai_validation_runs ADD COLUMN remaining_count int DEFAULT '0'"
      ]) {
        try { await pool.execute(ddl) } catch {}
      }
      aiValidationTableReady = true
      return true
    } catch (e) {
      console.error('Failed to ensure ai_validation_runs table:', e.message)
      return false
    } finally {
      aiValidationTablePromise = null
    }
  })()
  return aiValidationTablePromise
}
ensureAiValidationTable()

// 检验数据的 AI 分批校验标记列（记录每条数据上次被 AI 校验的时间）
async function ensureTestDataAiColumn() {
  try {
    const [cols] = await pool.execute("SHOW COLUMNS FROM test_data LIKE 'ai_validated_at'")
    if (cols.length) return true
  } catch { return false }
  try { await pool.execute('ALTER TABLE test_data ADD COLUMN ai_validated_at datetime DEFAULT NULL') } catch {}
  try { await pool.execute('ALTER TABLE test_data ADD INDEX idx_test_data_ai_validated (ai_validated_at)') } catch {}
  return true
}

function resolveAiConfig(cfg = {}) {
  return {
    baseUrl: String(cfg.aiBaseUrl || 'https://api.openai.com/v1').trim().replace(/\/+$/, ''),
    apiKey: String(cfg.aiApiKey || '').trim(),
    model: String(cfg.aiModel || 'gpt-4o-mini').trim()
  }
}

// 调用兼容 OpenAI 协议的 /chat/completions 接口
async function callAiChat(cfg, messages, { maxTokens = 800, temperature = 0.2, timeoutMs = 60000 } = {}) {
  const { baseUrl, apiKey, model } = resolveAiConfig(cfg)
  if (!apiKey) return { error: '未配置 API Key' }
  if (!/^https?:\/\//i.test(baseUrl)) return { error: 'API 地址格式不正确，需以 http:// 或 https:// 开头' }
  const endpoint = /\/chat\/completions$/i.test(baseUrl) ? baseUrl : `${baseUrl}/chat/completions`

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        temperature,
        max_tokens: maxTokens,
        messages
      }),
      signal: controller.signal
    })
    const text = await resp.text()
    if (!resp.ok) {
      let detail = text
      try {
        const j = JSON.parse(text)
        detail = j?.error?.message || j?.message || text
      } catch {}
      return { error: `AI 接口返回 ${resp.status}：${String(detail).slice(0, 400)}` }
    }
    let data
    try { data = JSON.parse(text) } catch { return { error: 'AI 接口返回内容无法解析' } }
    const content = data?.choices?.[0]?.message?.content
    if (!content) return { error: 'AI 接口未返回有效内容' }
    return { content: String(content) }
  } catch (e) {
    if (e.name === 'AbortError') return { error: 'AI 接口请求超时' }
    return { error: `AI 接口请求失败：${e.message}` }
  } finally {
    clearTimeout(timer)
  }
}

function buildAiReviewPrompt(stats, customPrompt) {
  const parts = []
  parts.push(`【本次批次】本次校验 ${stats.totalRows} 条检验记录；合格 ${stats.passCount} 条；不合格 ${stats.failCount} 条；定性项目（未检出/符合规定/性状描述等）${stats.qualitativeCount} 条；OOT ${stats.ootCount} 条（OOT 判定规则：${stats.ootRule}）。`)
  parts.push(`【整体进度】累计已校验 ${stats.validatedAfter}/${stats.datasetTotal} 条，剩余 ${stats.remaining} 条${stats.cycleRestarted ? '（本轮已开始新一轮全量循环校验）' : ''}。`)
  if (stats.failSamples.length) {
    parts.push('【不合格样例】')
    for (const f of stats.failSamples) {
      parts.push(`- ${f.drug || '未知品种'} / ${f.item || '未知项目'} / 批号 ${f.batch || '-'} / 报告日期 ${f.date || '-'} / 结果 ${f.result}${f.unit || ''} / 标准范围 ${f.range}`)
    }
  }
  if (stats.ootSamples.length) {
    parts.push('【OOT 样例】')
    for (const o of stats.ootSamples) {
      parts.push(`- ${o.drug || '未知品种'} / ${o.item || '未知项目'} / 批号 ${o.batch || '-'} / 报告日期 ${o.date || '-'} / 结果 ${o.value} / 控制限 ${o.lcl}~${o.ucl}`)
    }
  }
  if (stats.groupSummaries.length) {
    parts.push('【分组统计（品种 / 项目）】')
    for (const g of stats.groupSummaries) {
      parts.push(`- ${g.drug || '未知品种'} / ${g.item || '未知项目'}：样本数 ${g.count}，均值 ${g.mean}，标准差 ${g.sd}，控制限 ${g.lcl}~${g.ucl}`)
    }
  }
  if (!stats.failSamples.length && !stats.ootSamples.length) {
    parts.push('【异常样例】本次未发现不合格或 OOT 记录。')
  }
  if (customPrompt && String(customPrompt).trim()) {
    parts.push(`【附加要求】${String(customPrompt).trim()}`)
  }
  return parts.join('\n')
}

async function requestAiReview(cfg, stats) {
  const messages = [
    {
      role: 'system',
      content: '你是药品检验实验室的数据审核专家。请根据给定的校验统计结果，用简体中文输出简洁的审核意见，包含：1) 数据整体质量判断；2) 主要风险点（不合格或 OOT 是否有集中趋势）；3) 建议的后续处理。不要编造未提供的数据，不要输出 Markdown 表格，控制在 500 字以内。'
    },
    { role: 'user', content: buildAiReviewPrompt(stats, cfg.aiPrompt) }
  ]
  const result = await callAiChat(cfg, messages, { maxTokens: 1200, temperature: 0.2, timeoutMs: 90000 })
  if (result.error) return { error: result.error }
  return { summary: result.content.slice(0, 20000) }
}

async function runAiValidation(triggerType = 'schedule') {
  if (aiValidationRunning) return { success: false, message: '校验任务正在进行中' }
  aiValidationRunning = true
  let runId = null
  try {
    await ensureAiValidationTable()
    try {
      const [ins] = await pool.execute(
        'INSERT INTO ai_validation_runs (trigger_type, status, started_at) VALUES (?, ?, NOW())',
        [triggerType, 'running'])
      runId = ins.insertId
    } catch (e) {
      console.error('Failed to create AI validation run record:', e.message)
    }

    const cfg = loadConfig()
    try {
      const batchSize = Math.max(1, Math.min(100000, Math.round(Number(cfg.aiBatchSize) || 2000)))
      const stats = await runTestDataValidation({ batchSize, markValidated: true })
      const review = await requestAiReview(cfg, stats)
      const message = `本轮校验 ${stats.totalRows} 条：合格 ${stats.passCount}，不合格 ${stats.failCount}，定性 ${stats.qualitativeCount}，OOT ${stats.ootCount}；累计 ${stats.validatedAfter}/${stats.datasetTotal}，剩余 ${stats.remaining}`
      const status = review.error ? 'partial' : 'success'

      if (runId) {
        await pool.execute(
          `UPDATE ai_validation_runs
           SET status=?, total=?, pass_count=?, fail_count=?, qualitative_count=?, oot_count=?,
               validated_after=?, dataset_total=?, remaining_count=?,
               ai_summary=?, ai_error=?, message=?, finished_at=NOW()
           WHERE id=?`,
          [status, stats.totalRows, stats.passCount, stats.failCount, stats.qualitativeCount, stats.ootCount,
            stats.validatedAfter, stats.datasetTotal, stats.remaining,
            review.summary || null, review.error || null, message, runId])
      }

      const intervalHours = Math.max(1, Number(cfg.aiIntervalHours) || 24)
      saveConfig({
        aiLastRunAt: new Date().toISOString(),
        aiNextRunAt: new Date(Date.now() + intervalHours * 3600 * 1000).toISOString(),
        aiLastStatus: status,
        aiLastError: review.error || ''
      })
      return { success: true, message, status, aiError: review.error || null }
    } catch (e) {
      if (runId) {
        await pool.execute(
          `UPDATE ai_validation_runs SET status='failed', message=?, ai_error=?, finished_at=NOW() WHERE id=?`,
          [String(e.message).slice(0, 500), String(e.message).slice(0, 1000), runId]
        ).catch(() => {})
      }
      const intervalHours = Math.max(1, Number(cfg.aiIntervalHours) || 24)
      saveConfig({
        aiLastRunAt: new Date().toISOString(),
        aiNextRunAt: new Date(Date.now() + intervalHours * 3600 * 1000).toISOString(),
        aiLastStatus: 'failed',
        aiLastError: String(e.message).slice(0, 500)
      })
      console.error('AI validation failed:', e.message)
      return { success: false, message: e.message }
    }
  } finally {
    aiValidationRunning = false
  }
}

async function checkAiSchedule() {
  try {
    if (aiValidationRunning) return
    const cfg = loadConfig()
    if (String(cfg.aiEnabled) !== '1') return
    const nextAt = cfg.aiNextRunAt ? Date.parse(cfg.aiNextRunAt) : NaN
    if (Number.isFinite(nextAt) && Date.now() < nextAt) return
    await runAiValidation('schedule')
  } catch (e) {
    console.error('AI schedule check failed:', e.message)
  }
}

function startAiScheduler() {
  if (aiSchedulerTimer) return
  aiSchedulerTimer = setInterval(checkAiSchedule, 60 * 1000)
  if (aiSchedulerTimer.unref) aiSchedulerTimer.unref()
  const initial = setTimeout(checkAiSchedule, 15000)
  if (initial.unref) initial.unref()
}

app.get('/api/ai/validation/status', requireAdmin, async (req, res) => {
  const cfg = loadConfig()
  let runs = []
  try {
    await ensureAiValidationTable()
    const [rows] = await pool.execute('SELECT * FROM ai_validation_runs ORDER BY id DESC LIMIT 10')
    runs = rows
  } catch {}
  res.json({
    success: true,
    data: {
      enabled: String(cfg.aiEnabled ?? '0') === '1',
      intervalHours: Math.max(1, Number(cfg.aiIntervalHours) || 24),
      batchSize: Math.max(1, Math.min(100000, Math.round(Number(cfg.aiBatchSize) || 2000))),
      lastRunAt: cfg.aiLastRunAt || null,
      nextRunAt: cfg.aiNextRunAt || null,
      lastStatus: cfg.aiLastStatus || null,
      lastError: cfg.aiLastError || '',
      running: aiValidationRunning,
      latest: runs[0] || null,
      runs
    }
  })
})

app.post('/api/ai/validation/run', requireAdmin, async (req, res) => {
  if (aiValidationRunning) {
    return res.json({ success: false, message: '校验任务正在进行中，请稍后再试' })
  }
  runAiValidation('manual').catch((e) => console.error('Manual AI validation failed:', e.message))
  res.json({ success: true, message: '已开始校验，请稍候查看结果' })
})

app.post('/api/ai/test', requireAdmin, async (req, res) => {
  try {
    const saved = loadConfig()
    const body = req.body || {}
    const key = (!body.aiApiKey || body.aiApiKey === AI_KEY_MASK)
      ? (body.aiClearApiKey ? '' : saved.aiApiKey)
      : body.aiApiKey
    const cfg = {
      aiBaseUrl: body.aiBaseUrl || saved.aiBaseUrl,
      aiApiKey: key,
      aiModel: body.aiModel || saved.aiModel
    }
    const result = await callAiChat(cfg, [
      { role: 'system', content: '你是接口连通性测试助手。' },
      { role: 'user', content: '请只回复：连接成功' }
    ], { maxTokens: 32, temperature: 0, timeoutMs: 20000 })
    if (result.error) return res.json({ success: false, message: result.error })
    res.json({ success: true, message: '连接成功', data: { reply: result.content.slice(0, 100) } })
  } catch (e) {
    res.status(500).json({ success: false, message: e.message })
  }
})

app.get('/api/db-version', async (req, res) => {
  try {
    const [[row]] = await pool.execute('SELECT VERSION() as version')
    res.json({ success: true, data: row.version })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

// 检查数据库是否已初始化（是否有数据）
app.get('/api/db-init-status', async (req, res) => {
  try {
    let initialized = false
    let tableCount = 0
    try {
      const [tables] = await pool.execute("SELECT COUNT(*) as cnt FROM information_schema.tables WHERE table_schema = ?", [dbConfig.database])
      tableCount = tables[0].cnt
    } catch {}
    try {
      const [[{ cnt }]] = await pool.execute('SELECT COUNT(*) as cnt FROM users')
      if (cnt > 0) initialized = true
    } catch {}
    res.json({ success: true, data: { initialized, tableCount } })
  } catch (error) {
    res.json({ success: true, data: { initialized: false, tableCount: 0 } })
  }
})

// 获取数据库配置（密码脱敏）
app.get('/api/db-config', (req, res) => {
  try {
    let config = {}
    if (fs.existsSync(DB_CONFIG_PATH)) {
      config = JSON.parse(fs.readFileSync(DB_CONFIG_PATH, 'utf-8'))
    }
    const safe = { ...config }
    if (safe.password) safe.password = '******'
    res.json({ success: true, data: safe })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

// 保存数据库配置
app.post('/api/db-config', (req, res) => {
  try {
    const { host, port, user, password, database } = req.body
    if (!host || !port || !user || !database) {
      return res.status(400).json({ success: false, message: '请填写完整的数据库连接信息' })
    }
    let existing = {}
    if (fs.existsSync(DB_CONFIG_PATH)) {
      existing = JSON.parse(fs.readFileSync(DB_CONFIG_PATH, 'utf-8'))
    }
    const newConfig = {
      host,
      user,
      password: (password && password !== '******') ? password : (existing.password || ''),
      database,
      port: parseInt(port) || 3306,
      charset: existing.charset || 'UTF8MB4_UNICODE_CI',
      waitForConnections: true,
      connectionLimit: 10
    }
    fs.writeFileSync(DB_CONFIG_PATH, JSON.stringify(newConfig, null, 2), 'utf-8')
    res.json({ success: true, message: '数据库配置已保存，重启后端服务后生效' })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

// 测试数据库连接
app.post('/api/db-test-connection', async (req, res) => {
  let conn
  try {
    const { host, port, user, password } = req.body
    let pw = password
    if (pw === '******') {
      try {
        const existing = JSON.parse(fs.readFileSync(DB_CONFIG_PATH, 'utf-8'))
        pw = existing.password || ''
      } catch {}
    }
    conn = await mysql.createConnection({
      host, user, password: pw || '',
      port: parseInt(port) || 3306, connectTimeout: 5000
    })
    const [[row]] = await conn.execute('SELECT VERSION() as version')
    await conn.execute(`CREATE DATABASE IF NOT EXISTS \`${req.body.database || 'lab_trend'}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`)
    res.json({ success: true, message: `连接成功，MySQL 版本：${row.version}` })
  } catch (error) {
    res.status(500).json({ success: false, message: `连接失败：${error.message}` })
  } finally {
    if (conn) try { await conn.end() } catch {}
  }
})

app.post('/api/init-database', async (req, res) => {
  let initConn
  try {
    initConn = await mysql.createConnection({
      host: dbConfig.host,
      user: dbConfig.user,
      password: dbConfig.password,
      port: dbConfig.port,
      connectTimeout: 5000
    })
    await initConn.execute(`CREATE DATABASE IF NOT EXISTS \`${dbConfig.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`)
  } catch (error) {
    return res.status(500).json({ success: false, message: `数据库创建失败：${error.message}` })
  } finally {
    if (initConn) try { await initConn.end() } catch {}
  }
  try {
    let userCount = 0
    try {
      [[{ userCount }]] = await pool.execute('SELECT COUNT(*) as userCount FROM users')
    } catch {
      userCount = 0
    }
    if (userCount > 0) {
      return res.status(400).json({ success: false, message: '数据库已初始化，不允许重复操作' })
    }
    const sqls = [
      `CREATE TABLE IF NOT EXISTS users (
        id int NOT NULL AUTO_INCREMENT,
        username varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
        password varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
        real_name varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        role varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT '普通用户',
        created_at timestamp NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        UNIQUE KEY username (username)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

      `CREATE TABLE IF NOT EXISTS drugs (
        id int NOT NULL AUTO_INCREMENT,
        name varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
        category varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        type varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        approval_number varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        spec varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        manufacturer varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        PRIMARY KEY (id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

      `CREATE TABLE IF NOT EXISTS test_items (
        id int NOT NULL AUTO_INCREMENT,
        name varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
        drug_id int DEFAULT NULL,
        unit varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        lower_limit varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        upper_limit varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        PRIMARY KEY (id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

      `CREATE TABLE IF NOT EXISTS test_data (
        id int NOT NULL AUTO_INCREMENT,
        drug_id int DEFAULT NULL,
        test_item_id int DEFAULT NULL,
        batch_number varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        report_number varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        sampling_date date DEFAULT NULL,
        report_date date DEFAULT NULL,
        packaging_spec varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        representative_quantity varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        manufacturer varchar(200) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        result text COLLATE utf8mb4_unicode_ci,
        tester varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        status varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT 'pending',
        oot tinyint(1) DEFAULT 0,
        PRIMARY KEY (id),
        KEY drug_id (drug_id),
        KEY test_item_id (test_item_id),
        CONSTRAINT test_data_ibfk_1 FOREIGN KEY (drug_id) REFERENCES drugs (id),
        CONSTRAINT test_data_ibfk_2 FOREIGN KEY (test_item_id) REFERENCES test_items (id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

      `CREATE TABLE IF NOT EXISTS personnel (
        id int NOT NULL AUTO_INCREMENT,
        name varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
        username varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
        department varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        position varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        phone varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        email varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        role varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT '普通用户',
        status tinyint DEFAULT '1',
        preferences TEXT COLLATE utf8mb4_unicode_ci DEFAULT NULL,
	avatar varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
	entry_date date DEFAULT NULL,
        created_at timestamp NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        UNIQUE KEY username (username)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

      `CREATE TABLE IF NOT EXISTS reports (
        id int NOT NULL AUTO_INCREMENT,
        drug_id int DEFAULT NULL,
        test_item_id int DEFAULT NULL,
        batch_number varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        report_type varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'factory',
        filename varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
        original_name varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        file_size int DEFAULT '0',
        created_at timestamp NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

      `CREATE TABLE IF NOT EXISTS batch_reports (
        id int NOT NULL AUTO_INCREMENT,
        drug_id int NOT NULL,
        batch_number varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
        report_type varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
        filename varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
        original_name varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        file_size int DEFAULT '0',
        uploaded_by varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        created_at timestamp NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        UNIQUE KEY uniq_drug_batch_type (drug_id, batch_number, report_type),
        KEY drug_id (drug_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

      `CREATE TABLE IF NOT EXISTS categories (
        id int NOT NULL AUTO_INCREMENT,
        name varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
        created_at timestamp NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        UNIQUE KEY name (name)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

      `CREATE TABLE IF NOT EXISTS data_imports (
        id int NOT NULL AUTO_INCREMENT,
        filename varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
        total_rows int DEFAULT '0',
        batch_count int DEFAULT '0',
        created_at timestamp NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

      `CREATE TABLE IF NOT EXISTS alert_rules (
        id int NOT NULL AUTO_INCREMENT,
        name varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
        description text COLLATE utf8mb4_unicode_ci,
        enabled tinyint DEFAULT '1',
        PRIMARY KEY (id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

      `CREATE TABLE IF NOT EXISTS alert_events (
        id int NOT NULL AUTO_INCREMENT,
        rule_id int DEFAULT NULL,
        title varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL,
        description text COLLATE utf8mb4_unicode_ci,
        alert_type varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        status varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT 'pending',
        PRIMARY KEY (id),
        KEY rule_id (rule_id),
        CONSTRAINT alert_events_ibfk_1 FOREIGN KEY (rule_id) REFERENCES alert_rules (id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

      `CREATE TABLE IF NOT EXISTS login_logs (
        id int NOT NULL AUTO_INCREMENT,
        username varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
        login_time timestamp DEFAULT CURRENT_TIMESTAMP,
        ip_address varchar(45) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        success tinyint(1) DEFAULT '0',
        fail_reason varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        PRIMARY KEY (id),
        KEY username (username)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

      `CREATE TABLE IF NOT EXISTS quality_standards (
        id int NOT NULL AUTO_INCREMENT,
        drug_id int NOT NULL,
        content text COLLATE utf8mb4_unicode_ci,
        updated_at timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        UNIQUE KEY drug_id (drug_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

      `CREATE TABLE IF NOT EXISTS quality_standard_files (
        id int NOT NULL AUTO_INCREMENT,
        drug_id int NOT NULL,
        filename varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
        original_name varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        file_size int DEFAULT '0',
        created_at timestamp NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        KEY drug_id (drug_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

      `CREATE TABLE IF NOT EXISTS account_requests (
        id int NOT NULL AUTO_INCREMENT,
        type varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
        username varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
        real_name varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        department varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        position varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        phone varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        email varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        role varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        password_hash varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        status varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT 'pending',
        remark text COLLATE utf8mb4_unicode_ci,
        created_at timestamp NULL DEFAULT CURRENT_TIMESTAMP,
        handled_at datetime DEFAULT NULL,
        handled_by varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        PRIMARY KEY (id),
        KEY status (status),
        KEY username (username)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
    ]

    for (const sql of sqls) {
      await pool.execute(sql)
    }

    // 插入默认数据
    const [[{cnt}]] = await pool.execute('SELECT COUNT(*) as cnt FROM users')
    if (cnt === 0) {
      const adminHashed = await bcrypt.hash('admin123', SALT_ROUNDS)
      await pool.execute("INSERT INTO users (username, password, real_name, role) VALUES ('admin', ?, '系统管理员', 'admin')", [adminHashed])
      await pool.execute("INSERT INTO personnel (name, username, department, position, role, status) VALUES ('系统管理员', 'admin', '管理部', '系统管理员', 'admin', 1)")
    }

    const [[{cc}]] = await pool.execute('SELECT COUNT(*) as cc FROM categories')
    if (cc === 0) {
      await pool.execute("INSERT INTO categories (name) VALUES ('化学药品'),('中成药'),('原料'),('辅料'),('中药材'),('中药饮片')")
    }

    const [[{rc}]] = await pool.execute('SELECT COUNT(*) as rc FROM alert_rules')
    if (rc === 0) {
      await pool.execute(`INSERT INTO alert_rules (name, description, enabled) VALUES
        ('含量测定结果超出标准范围', '当含量测定结果超出标准上下限时，自动标记为OOS并通知质量负责人', 1),
        ('连续3批趋势偏离（Westgard规则）', '当同一品种同一项目连续3批数据呈单调上升或下降趋势时触发OOT预警', 1),
        ('RSD超过预设阈值', '当平行样相对标准偏差超过预设阈值时触发预警', 1),
        ('仪器校准到期提醒', '当检验仪器校准/检定证书即将到期时发送提醒通知', 1),
        ('标准物质有效期监控', '当标准物质、对照品有效期即将到期时发送提醒', 0)`)
    }

    res.json({ success: true, message: '数据库初始化完成' })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

// 执行检验数据校验（手动校验与 AI 周期校验共用）
// batchSize > 0 时启用分批模式：每次只取未校验的数据，下次继续校验剩余部分
// 返回校验统计与异常样例，便于后续 AI 审核
async function runTestDataValidation({ drugId, testItemId, year, onProgress, batchSize = 0, markValidated = false } = {}) {
  const notify = (patch) => {
    if (typeof onProgress === 'function') {
      try { onProgress(patch) } catch {}
    }
  }

  const selectSql = `
    SELECT td.id, td.drug_id, td.test_item_id, td.result, td.batch_number, td.report_date,
           d.name AS drug_name, ti.name AS item_name,
           COALESCE(ti_drug.lower_limit, ti.lower_limit) as lower_limit,
           COALESCE(ti_drug.upper_limit, ti.upper_limit) as upper_limit,
           COALESCE(ti_drug.unit, ti.unit) as unit
    FROM test_data td
    JOIN test_items ti ON td.test_item_id = ti.id
    LEFT JOIN drugs d ON d.id = td.drug_id
    LEFT JOIN test_items ti_drug ON ti_drug.name = ti.name AND ti_drug.drug_id = td.drug_id
  `

  const isBatch = Number(batchSize) > 0
  let targetRows = []
  let statRows = []
  let datasetTotal = 0
  let validatedBefore = 0
  let cycleRestarted = false

  if (isBatch) {
    await ensureTestDataAiColumn()
    const batchLimit = Math.max(1, Math.min(100000, Math.floor(Number(batchSize) || 2000)))
    const fetchChunk = async () => {
      const [rows] = await pool.query(
        `${selectSql} WHERE td.ai_validated_at IS NULL ORDER BY td.id ASC LIMIT ${batchLimit}`)
      return rows
    }

    targetRows = await fetchChunk()
    if (!targetRows.length) {
      // 所有数据都已校验过：开始新一轮循环
      const [[countRow]] = await pool.execute('SELECT COUNT(*) AS cnt FROM test_data')
      datasetTotal = Number(countRow?.cnt || 0)
      if (datasetTotal > 0) {
        await pool.execute('UPDATE test_data SET ai_validated_at = NULL')
        cycleRestarted = true
        targetRows = await fetchChunk()
      }
    }

    if (targetRows.length) {
      // 计算 OOT 控制限需要该品种+项目的全部历史数据
      const pairMap = new Map()
      for (const row of targetRows) {
        const key = `${row.drug_id}|${row.test_item_id}`
        if (!pairMap.has(key)) pairMap.set(key, [row.drug_id, row.test_item_id])
      }
      const pairs = [...pairMap.values()]
      for (let i = 0; i < pairs.length; i += 2000) {
        const part = pairs.slice(i, i + 2000)
        const placeholders = part.map(() => '(?, ?)').join(', ')
        const [groupRows] = await pool.execute(
          `${selectSql} WHERE (td.drug_id, td.test_item_id) IN (${placeholders})`,
          part.flat())
        statRows.push(...groupRows)
      }
    }

    const [[totalRow]] = await pool.execute('SELECT COUNT(*) AS cnt FROM test_data')
    datasetTotal = Number(totalRow?.cnt || 0)
    const [[validRow]] = await pool.execute('SELECT COUNT(*) AS cnt FROM test_data WHERE ai_validated_at IS NOT NULL')
    validatedBefore = Number(validRow?.cnt || 0)
  } else {
    let sql = `${selectSql} WHERE 1=1`
    const params = []
    if (drugId) { sql += ' AND td.drug_id = ?'; params.push(drugId) }
    if (testItemId) { sql += ' AND td.test_item_id = ?'; params.push(testItemId) }
    if (year) { sql += ' AND YEAR(td.report_date) = ?'; params.push(year) }
    const [rows] = await pool.execute(sql, params)
    targetRows = rows
    statRows = rows
    datasetTotal = rows.length
  }

  const totalRows = Math.max(1, targetRows.length)
  let processedRows = 0
  notify({ total: targetRows.length, processed: 0, percent: 0 })

  const targetIds = new Set(targetRows.map(r => r.id))
  const failSamples = []
  const ootSamples = []

  // 1. 规格限校验（status：合格/不合格）；定性结果单独计数
  let passCount = 0, failCount = 0, qualitativeCount = 0
  for (const row of targetRows) {
    processedRows++
    notify({
      processed: processedRows,
      percent: Math.min(85, Math.round((processedRows / totalRows) * 85))
    })
    const rawVal = parseFloat(row.result)
    if (isNaN(rawVal)) {
      qualitativeCount++
      continue
    }
    const val = row.unit === '%' ? parseFloat((rawVal * 100).toFixed(10)) : rawVal
    const lo = row.lower_limit !== '' && row.lower_limit !== null ? parseFloat(row.lower_limit) : null
    const hi = row.upper_limit !== '' && row.upper_limit !== null ? parseFloat(row.upper_limit) : null
    let status = 'pass'
    if (lo !== null && val < lo) status = 'fail'
    else if (hi !== null && val > hi) status = 'fail'
    await pool.execute('UPDATE test_data SET status = ? WHERE id = ?', [status, row.id])
    if (status === 'pass') {
      passCount++
    } else {
      failCount++
      if (failSamples.length < 30) {
        failSamples.push({
          drug: row.drug_name || '',
          item: row.item_name || '',
          batch: row.batch_number || '',
          date: row.report_date || '',
          result: row.result,
          unit: row.unit || '',
          range: `${lo === null ? '' : lo}~${hi === null ? '' : hi}`
        })
      }
    }
  }

  // 2. OOT校验（按品种+项目分组，基于控制限判定）
  const cfg = loadConfig()
  const ootRule = cfg.ootRule || '3sd'
  const groups = {}
  for (const row of statRows) {
    const key = row.drug_id + '|' + row.test_item_id
    if (!groups[key]) groups[key] = []
    groups[key].push(row)
  }
  let ootCount = 0
  const groupKeys = Object.keys(groups)
  const totalGroups = Math.max(1, groupKeys.length)
  let processedGroups = 0
  const groupSummaries = []
  for (const key of groupKeys) {
    processedGroups++
    notify({
      percent: Math.min(99, 85 + Math.round((processedGroups / totalGroups) * 14))
    })
    const group = groups[key]
    const hasUpper = group[0].upper_limit !== '' && group[0].upper_limit !== null
    const hasLower = group[0].lower_limit !== '' && group[0].lower_limit !== null
    const onlyUpper = hasUpper && !hasLower
    const onlyLower = hasLower && !hasUpper
    const vals = group.map(r => {
      if (r.result === '未检出') return null
      const n = parseFloat(r.result)
      return isNaN(n) ? null : (r.unit === '%' ? parseFloat((n * 100).toFixed(10)) : n)
    }).filter(v => v !== null)
    if (vals.length < 2) continue
    const sum = vals.reduce((a, b) => a + b, 0)
    const mean = sum / vals.length
    const sd = Math.sqrt(vals.reduce((s, v) => s + (v - mean) ** 2, 0) / (vals.length - 1))
    let ucl, lcl
    if (ootRule === '3sd') { ucl = mean + 3 * sd; lcl = mean - 3 * sd }
    else if (ootRule === '2sd') { ucl = mean + 2 * sd; lcl = mean - 2 * sd }
    else if (ootRule === 'westgard') { ucl = mean + 3 * sd; lcl = mean - 3 * sd }
    else continue
    if (groupSummaries.length < 40) {
      groupSummaries.push({
        drug: group[0].drug_name || '',
        item: group[0].item_name || '',
        count: vals.length,
        mean: Number(mean.toFixed(4)),
        sd: Number(sd.toFixed(4)),
        ucl: Number(ucl.toFixed(4)),
        lcl: Number(lcl.toFixed(4))
      })
    }
    for (const row of group) {
      if (!targetIds.has(row.id)) continue
      const raw = row.result === '未检出' ? '0' : row.result
      const n = parseFloat(raw)
      if (isNaN(n)) continue
      const v = row.unit === '%' ? parseFloat((n * 100).toFixed(10)) : n
      const chkUcl = !onlyLower && v > ucl
      const chkLcl = !onlyUpper && v < lcl
      const isOot = chkUcl || chkLcl
      if (isOot) {
        ootCount++
        if (ootSamples.length < 30) {
          ootSamples.push({
            drug: row.drug_name || '',
            item: row.item_name || '',
            batch: row.batch_number || '',
            date: row.report_date || '',
            value: v,
            ucl: Number(ucl.toFixed(4)),
            lcl: Number(lcl.toFixed(4))
          })
        }
      }
      await pool.execute('UPDATE test_data SET oot = ? WHERE id = ?', [isOot ? 1 : 0, row.id])
    }
  }

  // 分批模式：将本批数据标记为已校验
  if (markValidated && targetRows.length) {
    const ids = targetRows.map(r => r.id)
    for (let i = 0; i < ids.length; i += 500) {
      const part = ids.slice(i, i + 500)
      await pool.execute(
        `UPDATE test_data SET ai_validated_at = NOW() WHERE id IN (${part.map(() => '?').join(',')})`,
        part)
    }
  }

  const validatedAfter = isBatch ? validatedBefore + targetRows.length : targetRows.length
  const remaining = isBatch ? Math.max(0, datasetTotal - validatedAfter) : 0
  return {
    totalRows: targetRows.length,
    datasetTotal,
    validatedAfter,
    remaining,
    cycleRestarted,
    passCount,
    failCount,
    qualitativeCount,
    ootCount,
    ootRule,
    failSamples,
    ootSamples,
    groupSummaries
  }
}

app.post('/api/test-data/validate', requireDataManager, async (req, res) => {
  const validationId = req.body && req.body.validationId ? String(req.body.validationId).slice(0, 100) : null
  try {
    pruneTaskProgress()
    setTaskProgress(validationId, { phase: 'validating', percent: 0, processed: 0, total: 0 })
    const { drugId, testItemId, year } = req.body || {}
    const stats = await runTestDataValidation({
      drugId,
      testItemId,
      year,
      onProgress: (patch) => setTaskProgress(validationId, patch)
    })

    const message = `校验完成：合格 ${stats.passCount} 条，不合格 ${stats.failCount} 条，定性 ${stats.qualitativeCount} 条，OOT ${stats.ootCount} 条`
    setTaskProgress(validationId, { phase: 'done', percent: 100, processed: stats.totalRows, total: stats.totalRows, message })
    res.json({ success: true, message })
  } catch (error) {
    setTaskProgress(validationId, { phase: 'error', message: error.message })
    res.status(500).json({ success: false, message: error.message })
  }
})

// 按品种导出 Excel
app.get('/api/test-data/export', requireDataManager, async (req, res) => {
  try {
    const { drugId, year } = req.query
    if (!drugId) return res.status(400).json({ success: false, message: '请选择品种' })

    const [drugRows] = await pool.execute('SELECT * FROM drugs WHERE id = ?', [drugId])
    if (!drugRows.length) return res.status(404).json({ success: false, message: '品种不存在' })
    const drug = drugRows[0]

    const [items] = await pool.execute('SELECT * FROM test_items WHERE drug_id = ? OR drug_id IS NULL ORDER BY id ASC', [drugId])

    let dataSql = `
      SELECT td.batch_number, td.report_number,
             td.sampling_date, td.report_date,
             td.packaging_spec, td.representative_quantity, td.manufacturer,
             td.result,
             ti.name as item_name, ti.unit, ti.lower_limit, ti.upper_limit
      FROM test_data td
      JOIN test_items ti ON td.test_item_id = ti.id
      WHERE td.drug_id = ?
    `
    const dataParams = [drugId]
    if (year) { dataSql += ' AND YEAR(td.report_date) = ?'; dataParams.push(year) }
    // 按报告日期正序导出
    dataSql += ' ORDER BY td.report_date ASC, td.batch_number ASC, ti.id ASC'
    const [dataRows] = await pool.execute(dataSql, dataParams)

    const itemNames = items.map(i => i.name)
    const batchMap = new Map()
    for (const row of dataRows) {
      if (!batchMap.has(row.batch_number)) {
        batchMap.set(row.batch_number, {
          batch_number: row.batch_number,
          report_number: row.report_number || '',
          test_date: row.test_date || '',
          sampling_date: row.sampling_date || '',
          report_date: row.report_date || '',
          packaging_spec: row.packaging_spec || '',
          representative_quantity: row.representative_quantity || '',
          manufacturer: row.manufacturer || '',
          results: {}
        })
      }
      const entry = batchMap.get(row.batch_number)
      entry.results[row.item_name] = row.result
    }

    const fmtDate = (d) => {
      if (!d) return ''
      if (typeof d === 'string') return d.slice(0, 10)
      try { const dt = new Date(d); if (isNaN(dt.getTime())) return String(d); return `${dt.getFullYear()}-${String(dt.getMonth()+1).padStart(2,'0')}-${String(dt.getDate()).padStart(2,'0')}` }
      catch { return String(d) }
    }

    const headerRow = ['批号', '报告书编号', '取样日期', '报告日期', '包装规格', '代表数量', '生产厂家', ...itemNames]
    const rangeRow = ['', '', '', '', '', '', '', ...items.map(item => {
      const lo = item.lower_limit
      const hi = item.upper_limit
      const u = item.unit || ''
      if (lo && hi) return `${lo}${u}~${hi}${u}`
      if (lo) return `≥${lo}${u}`
      if (hi) return `≤${hi}${u}`
      return ''
    })]

    const bodyRows = []
    for (const [, entry] of batchMap) {
      const row = [
        entry.batch_number,
        entry.report_number,
        fmtDate(entry.sampling_date),
        fmtDate(entry.report_date),
        entry.packaging_spec,
        entry.representative_quantity,
        entry.manufacturer,
        ...itemNames.map(name => {
          const val = entry.results[name]
          if (val === undefined || val === null) return ''
          const item = items.find(i => i.name === name)
          if (item && item.unit === '%') {
            const n = parseFloat(val)
            return isNaN(n) ? val : String(parseFloat((n * 100).toFixed(10))) + '%'
          }
          return val
        })
      ]
      bodyRows.push(row)
    }

    const wsData = [headerRow, rangeRow, ...bodyRows]
    const ws = XLSX.utils.aoa_to_sheet(wsData)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, '检验数据')

    ws['!cols'] = [
      { wch: 22 }, { wch: 22 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 22 },
      ...itemNames.map(() => ({ wch: 14 }))
    ]

    const now = new Date()
    const dateStr = `${now.getFullYear()}${String(now.getMonth()+1).padStart(2,'0')}${String(now.getDate()).padStart(2,'0')}`
    const fileName = [drug.category || '未分类', drug.name, drug.spec, dateStr].filter(Boolean).join('-') + '.xlsx'

    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`)
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    res.send(buffer)
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

let accountRequestsTableReady = false
let accountRequestsTablePromise = null

async function ensureAccountRequestsTable() {
  if (accountRequestsTableReady) return true
  if (accountRequestsTablePromise) return accountRequestsTablePromise
  accountRequestsTablePromise = (async () => {
    try {
      await pool.execute(`CREATE TABLE IF NOT EXISTS account_requests (
        id int NOT NULL AUTO_INCREMENT,
        type varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
        username varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
        real_name varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        department varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        position varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        phone varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        email varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        role varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        password_hash varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        status varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT 'pending',
        remark text COLLATE utf8mb4_unicode_ci,
        created_at timestamp NULL DEFAULT CURRENT_TIMESTAMP,
        handled_at datetime DEFAULT NULL,
        handled_by varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        PRIMARY KEY (id),
        KEY status (status),
        KEY username (username)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`)
      accountRequestsTableReady = true
      return true
    } catch (e) {
      console.error('Failed to ensure account_requests table:', e.message)
      return false
    } finally {
      accountRequestsTablePromise = null
    }
  })()
  return accountRequestsTablePromise
}
ensureAccountRequestsTable()

let batchReportsTableReady = false
let batchReportsTablePromise = null

async function ensureBatchReportsTable() {
  if (batchReportsTableReady) return true
  if (batchReportsTablePromise) return batchReportsTablePromise
  batchReportsTablePromise = (async () => {
    try {
      await pool.execute(`CREATE TABLE IF NOT EXISTS batch_reports (
        id int NOT NULL AUTO_INCREMENT,
        drug_id int NOT NULL,
        batch_number varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
        report_type varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
        filename varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
        original_name varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        file_size int DEFAULT '0',
        uploaded_by varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        created_at timestamp NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        UNIQUE KEY uniq_drug_batch_type (drug_id, batch_number, report_type),
        KEY drug_id (drug_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`)
      batchReportsTableReady = true
      return true
    } catch (e) {
      console.error('Failed to ensure batch_reports table:', e.message)
      return false
    } finally {
      batchReportsTablePromise = null
    }
  })()
  return batchReportsTablePromise
}
ensureBatchReportsTable()

async function migrateTestDataColumns() {
  try {
    await pool.execute("ALTER TABLE test_data ADD COLUMN sampling_date date DEFAULT NULL")
    await pool.execute("ALTER TABLE test_data ADD COLUMN report_date date DEFAULT NULL")
    await pool.execute("ALTER TABLE test_data ADD COLUMN packaging_spec varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL")
    await pool.execute("ALTER TABLE test_data ADD COLUMN representative_quantity varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL")
    await pool.execute("ALTER TABLE test_data ADD COLUMN manufacturer varchar(200) COLLATE utf8mb4_unicode_ci DEFAULT NULL")
    await pool.execute("ALTER TABLE test_data ADD COLUMN ai_validated_at datetime DEFAULT NULL")
    try { await pool.execute("ALTER TABLE test_data ADD INDEX idx_test_data_ai_validated (ai_validated_at)") } catch {}
    console.log('Migrated test_data table: added sampling_date, report_date, packaging_spec, representative_quantity, manufacturer, ai_validated_at')
  } catch (e) { /* columns may already exist or table doesn't exist yet */ }
}
migrateTestDataColumns()

async function migrateReportsColumns() {
  try {
    await pool.execute("ALTER TABLE reports ADD COLUMN report_type varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'factory'")
    console.log('Migrated reports table: added report_type')
  } catch (e) { /* column may already exist or table not created yet */ }
}
migrateReportsColumns()

async function fixGarbledFilenames() {
  try {
    const [rows] = await pool.execute('SELECT id, filename FROM data_imports')
    let count = 0
    for (const row of rows) {
      if (/[\x80-\xff]/.test(row.filename) && !/[\u4e00-\u9fff]/.test(row.filename)) {
        const fixed = Buffer.from(row.filename, 'latin1').toString('utf8')
        await pool.execute('UPDATE data_imports SET filename = ? WHERE id = ?', [fixed, row.id])
        count++
      }
    }
    if (count) console.log(`Fixed ${count} garbled import filenames`)
  } catch (e) { /* skip if table doesn't exist */ }
}
fixGarbledFilenames()

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`)
})

app.get('/api/data/imports', requireDataManager, async (req, res) => {
  try {
    const [rows] = await pool.execute('SELECT * FROM data_imports ORDER BY created_at DESC')
    res.json({ success: true, data: rows })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

app.delete('/api/data/imports', requireDataManager, async (req, res) => {
  try {
    const [result] = await pool.execute('DELETE FROM data_imports')
    res.json({ success: true, message: `已清除 ${result.affectedRows} 条导入记录` })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

// 启动 AI 周期校验调度（每分钟检查一次，按设置周期执行）
startAiScheduler()
