import express from 'express'
import mysql from 'mysql2/promise'
import cors from 'cors'
import bcrypt from 'bcrypt'
import mammoth from 'mammoth'
import jwt from 'jsonwebtoken'

const SALT_ROUNDS = 10
const JWT_SECRET = process.env.JWT_SECRET || 'trend-analysis-jwt-secret-' + Date.now()
const JWT_EXPIRES_IN = '24h'
const nowUTC = () => new Date().toISOString().slice(0, 19).replace('T', ' ')
const nowLocal = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}:${String(d.getSeconds()).padStart(2,'0')}` }

const app = express()
const PORT = 3001

app.use(cors())
app.use(express.json())

const PUBLIC_ROUTES = ['/api/login', '/api/auth/check', '/api/init-database', '/api/db-config', '/api/db-test-connection', '/api/db-init-status']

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

function requireAdmin(req, res, next) {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ success: false, message: '仅管理员可执行此操作' })
  }
  next()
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

// 启动时自动创建数据库（防止首次启动时连接失败）
;(async () => {
  try {
    const c = await mysql.createConnection({
      host: dbConfig.host, user: dbConfig.user,
      password: dbConfig.password, port: dbConfig.port,
      charset: dbConfig.charset, connectTimeout: 5000
    })
    await c.execute(`CREATE DATABASE IF NOT EXISTS \`${dbConfig.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`)
    await c.end()
  } catch (e) {
    console.warn('数据库自动创建失败（可在初始化向导中手动创建）:', e.message)
  }
})()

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

app.post('/api/login', async (req, res) => {
  try {
    const { username, password } = req.body
    const ip = req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.ip || req.socket.remoteAddress

    // 暴力登录防护
    const lockRemaining = checkBruteForce(ip)
    if (lockRemaining !== null) {
      return res.json({ success: false, message: `登录尝试过于频繁，请 ${lockRemaining} 分钟后再试` })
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
      await pool.execute('UPDATE users SET last_login = ? WHERE id = ?', [nowLocal(), rows[0].id])
      const { password: _, ...data } = rows[0]
      data.defaultPassword = password === '123456'
      data.token = jwt.sign(
        { username: rows[0].username, role: rows[0].role, real_name: rows[0].real_name },
        JWT_SECRET,
        { expiresIn: JWT_EXPIRES_IN }
      )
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
    res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(originalName)}`)
    res.setHeader('Content-Type', 'application/pdf')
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
             td.report_date as test_date, td.deviation, td.tester, td.instrument, td.oot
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

// 数据管理 - 获取检验数据（支持品种和年份筛选）
app.get('/api/test-data/manage', requireAdmin, async (req, res) => {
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
    if (year) { sql += ' AND YEAR(COALESCE(td.report_date, td.test_date)) = ?'; params.push(year) }
    sql += ' ORDER BY COALESCE(td.report_date, td.test_date) DESC, td.id DESC'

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

// 新增检验数据
app.post('/api/test-data', async (req, res) => {
  try {
    const { drug_id, test_item_id, batch_number, report_number, sampling_date, report_date, packaging_spec, representative_quantity, manufacturer, result, tester } = req.body
    const [r] = await pool.execute(
      'INSERT INTO test_data (drug_id, test_item_id, batch_number, report_number, sampling_date, report_date, packaging_spec, representative_quantity, manufacturer, result, tester, status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
      [drug_id, test_item_id, batch_number, report_number || null, sampling_date || null, report_date || null, packaging_spec || null, representative_quantity || null, manufacturer || null, result, tester || 'admin', 'pass']
    )
    res.json({ success: true, id: r.insertId })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

// 更新检验数据
app.put('/api/test-data/:id', async (req, res) => {
  try {
    const { batch_number, report_number, sampling_date, report_date, packaging_spec, representative_quantity, manufacturer, result, tester, instrument, status, oot } = req.body
    await pool.execute(
      'UPDATE test_data SET batch_number=?, report_number=?, sampling_date=?, report_date=?, packaging_spec=?, representative_quantity=?, manufacturer=?, result=?, tester=?, instrument=?, status=?, oot=? WHERE id=?',
      [batch_number, report_number, sampling_date || null, report_date || null, packaging_spec || null, representative_quantity || null, manufacturer || null, result, tester, instrument ?? null, status, oot ?? 0, req.params.id]
    )
    res.json({ success: true })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

app.delete('/api/test-data/:id', requireAdmin, async (req, res) => {
  try {
    await pool.execute('DELETE FROM test_data WHERE id = ?', [req.params.id])
    res.json({ success: true })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

// 趋势分析详情
app.get('/api/analysis', async (req, res) => {
  try {
    const { drugId, drugName, projectName, dateFrom, dateTo } = req.query

    let drug = null, item = null

    if (drugId) {
      const [drugRows] = await pool.execute('SELECT * FROM drugs WHERE id = ?', [drugId])
      if (!drugRows.length) return res.json({ success: false, message: '品种不存在' })
      drug = drugRows[0]
      const [items] = await pool.execute(
        'SELECT * FROM test_items WHERE id IN (SELECT DISTINCT test_item_id FROM test_data WHERE drug_id = ?) AND name = ?',
        [drug.id, projectName]
      )
      if (items.length) item = items[0]
    } else if (drugName) {
      const [drugs] = await pool.execute('SELECT * FROM drugs WHERE name = ? ORDER BY id DESC', [drugName])
      if (!drugs.length) return res.json({ success: false, message: '品种不存在' })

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
      return res.json({ success: false, message: '请提供品种ID或名称' })
    }

    if (!drug || !item) return res.json({ success: false, message: '品种或检验项目不存在' })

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
      return res.json({
        success: true,
        data: {
          drug: { name: drug.name, category: drug.category, type: drug.type, approval_number: drug.approval_number, spec: drug.spec, manufacturer: drug.manufacturer },
          stats: { mean: '-', sd: '-', cv: '-', min: '-', max: '-', count: 0 },
          history: [],
          lowerLimit: item.lower_limit,
          upperLimit: item.upper_limit,
          unit: item.unit || ''
        }
      })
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
    const fmtLimDisplay = (v) => isPct ? v + '%' : v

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

    res.json({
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
        controlLimits
      }
    })
  } catch (error) {
    console.error('/api/analysis error:', error.message)
    res.status(500).json({ success: false, message: error.message })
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

app.post('/api/drugs', requireAdmin, async (req, res) => {
  try {
    const { name, category, type, approvalNumber, spec, manufacturer } = req.body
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

app.post('/api/test-items', requireAdmin, async (req, res) => {
  try {
    const { name, drugId, unit, lowerLimit, upperLimit } = req.body
    const [r] = await pool.execute('INSERT INTO test_items (name, drug_id, unit, lower_limit, upper_limit) VALUES (?,?,?,?,?)',
      [name, drugId || null, unit, lowerLimit, upperLimit])
    res.json({ success: true, id: r.insertId })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

app.put('/api/test-items/:id', requireAdmin, async (req, res) => {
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

app.delete('/api/test-items/:id', requireAdmin, async (req, res) => {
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

app.post('/api/reports/upload', upload.single('file'), async (req, res) => {
  try {
    const { drugId, batch } = req.body
    if (!drugId) return res.status(400).json({ success: false, message: '请选择品种' })
    if (!req.file) return res.status(400).json({ success: false, message: '请选择PDF文件' })

    const [drugRows] = await pool.execute('SELECT name, category FROM drugs WHERE id = ?', [drugId])
    if (!drugRows.length) return res.status(400).json({ success: false, message: '品种不存在' })
    const drugName = drugRows[0].name
    const category = drugRows[0].category || '未分类'

    const safeCat = category.replace(/[\\/:*?"<>|]/g, '_')
    const safeName = drugName.replace(/[\\/:*?"<>|]/g, '_')
    const safeBatch = (batch || '').replace(/[\\/:*?"<>|]/g, '_')

    // 从批号提取年份和月份（前2位年份，中间2位月份）
    let yearMonthDir = ''
    if (safeBatch && safeBatch.length >= 4) {
      const yy = safeBatch.substring(0, 2)
      const mm = safeBatch.substring(2, 4)
      const yyyy = parseInt(yy) < 70 ? '20' + yy : '19' + yy
      yearMonthDir = path.join(yyyy + '年', mm + '月')
    }

    const relDir = yearMonthDir ? path.join(safeCat, safeName, yearMonthDir) : path.join(safeCat, safeName)
    const targetDir = path.join(uploadDir, relDir)
    if (!fs.existsSync(targetDir)) fs.mkdirSync(targetDir, { recursive: true })

    const ext = path.extname(req.file.originalname) || '.pdf'
    const plainName = safeBatch ? `${safeName}-${safeBatch}${ext}` : `${safeName}${ext}`
    const relPath = path.join(relDir, plainName)
    const targetPath = path.join(uploadDir, relPath)

    const oldPath = path.join(uploadDir, req.file.filename)
    if (fs.existsSync(targetPath)) fs.unlinkSync(targetPath)
    fs.renameSync(oldPath, targetPath)

    const originalName = (() => { try { return Buffer.from(req.file.originalname, 'latin1').toString('utf8') } catch { return req.file.originalname } })()
    await pool.execute(
      'INSERT INTO reports (drug_id, batch_number, filename, original_name, file_size, created_at) VALUES (?,?,?,?,?,?)',
      [drugId, batch || null, relPath, originalName, req.file.size, nowUTC()]
    )
    res.json({ success: true, filename: relPath })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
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
      return { ...r, display_name: r.batch_number ? `${r.drug_name || ''}-${r.batch_number}.pdf` : r.filename }
    }) })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

app.delete('/api/reports/:id', requireAdmin, async (req, res) => {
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

app.put('/api/drugs/:id', requireAdmin, async (req, res) => {
  try {
    const { name, category, type, approvalNumber, spec, manufacturer } = req.body
    await pool.execute(
      'UPDATE drugs SET name=?, category=?, type=?, approval_number=?, spec=?, manufacturer=? WHERE id=?',
      [name, category, type, approvalNumber, spec, manufacturer, req.params.id]
    )
    res.json({ success: true })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

app.delete('/api/drugs/:id', requireAdmin, async (req, res) => {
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

app.post('/api/drug-categories', requireAdmin, async (req, res) => {
  try {
    const { name } = req.body
    if (!name || !name.trim()) return res.json({ success: false, message: '分类名称不能为空' })
    const [r] = await pool.execute('INSERT INTO categories (name) VALUES (?)', [name.trim()])
    res.json({ success: true, id: r.insertId })
  } catch (error) {
    res.status(500).json({ success: false, message: error.code === 'ER_DUP_ENTRY' ? '分类名称已存在' : error.message })
  }
})

app.put('/api/drug-categories/:id', requireAdmin, async (req, res) => {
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

app.delete('/api/drug-categories/:id', requireAdmin, async (req, res) => {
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

app.get('/api/drugs/export', requireAdmin, async (req, res) => {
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

app.post('/api/drugs/import', requireAdmin, dataUpload.single('file'), async (req, res) => {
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

app.post('/api/data/import', requireAdmin, dataUpload.single('file'), async (req, res) => {
  try {
    const wb = XLSX.readFile(req.file.path)
    const ws = wb.Sheets[wb.SheetNames[0]]
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1 })
    if (rows.length < 3) return res.json({ success: false, message: '文件数据不足，需要至少3行（表头行、标准范围行、数据行）' })
    const headers = rows[0]
    const itemNames = headers.slice(7).filter(h => h)
    if (!itemNames.length) return res.json({ success: false, message: '未找到检验项目列' })
    const rangeRow = rows[1] || []
    const rangeMap = {}
    for (let j = 0; j < itemNames.length; j++) {
      const val = rangeRow[j + 7]
      if (val !== undefined && val !== null && val !== '') {
        const parsed = parseRange(String(val).trim())
        if (Object.keys(parsed).length) rangeMap[itemNames[j]] = parsed
      }
    }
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
              if (pctMatch) resultStr = String(parseFloat(pctMatch[1]) / 100)
            }
            await conn.execute(
              'INSERT INTO test_data (drug_id, test_item_id, batch_number, report_number, sampling_date, report_date, packaging_spec, representative_quantity, manufacturer, result, tester, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, \'pass\')',
              [drugId, itemMap[itemNames[j]], batch, reportNo, samplingDate, reportDate, packagingSpec, representativeQuantity, manufacturer, resultStr, 'admin']
            )
            importCount++
          } catch (rowErr) {
            errors.push(`第 ${i} 行「${batch}」项目「${itemNames[j]}」: ${rowErr.message}`)
          }
        }
      }
      const fileName = (() => { try { return Buffer.from(req.file.originalname, 'latin1').toString('utf8') } catch { return req.file.originalname } })()
      await conn.execute('INSERT INTO data_imports (filename, total_rows, batch_count, created_at) VALUES (?,?,?,?)', [fileName, importCount, rows.length - 2, nowUTC()])
      let msg = `成功导入 ${importCount} 条数据（${rows.length - 2} 批次）`
      if (skippedCount) msg += `，跳过 ${skippedCount} 条已存在数据`
      if (errors.length) msg += `，${errors.length} 条失败`
      res.json({ success: true, message: msg, errors })
    } finally { conn.release(); try { fs.unlinkSync(req.file.path) } catch {} }
  } catch (error) {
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

app.put('/api/quality-standard/:drugId', requireAdmin, async (req, res) => {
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

app.post('/api/quality-standard/:drugId/upload', requireAdmin, (req, res, next) => {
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

app.delete('/api/quality-standard/files/:fileId', requireAdmin, async (req, res) => {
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

app.get('/api/settings', requireAdmin, (req, res) => {
  res.json({ success: true, data: loadConfig() })
})

app.put('/api/settings', requireAdmin, (req, res) => {
  try {
    saveConfig(req.body)
    res.json({ success: true })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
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
    const { host, port, user, password, database } = req.body
    let pw = password
    if (pw === '******') {
      try {
        const existing = JSON.parse(fs.readFileSync(DB_CONFIG_PATH, 'utf-8'))
        pw = existing.password || ''
      } catch {}
    }
    // 先不指定数据库连接，用于验证凭据并自动创建数据库
    conn = await mysql.createConnection({
      host, user, password: pw || '',
      port: parseInt(port) || 3306, connectTimeout: 5000
    })
    await conn.execute(`CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`)
    await conn.end()
    // 再连接指定数据库验证完整连通性
    conn = await mysql.createConnection({
      host, user, password: pw || '', database,
      port: parseInt(port) || 3306, connectTimeout: 5000
    })
    const [[row]] = await conn.execute('SELECT VERSION() as version')
    res.json({ success: true, message: `连接成功，MySQL 版本：${row.version}` })
  } catch (error) {
    res.status(500).json({ success: false, message: `连接失败：${error.message}` })
  } finally {
    if (conn) try { await conn.end() } catch {}
  }
})

app.post('/api/init-database', async (req, res) => {
  let tempConn
  try {
    // 先确保数据库存在
    tempConn = await mysql.createConnection({
      host: dbConfig.host, user: dbConfig.user,
      password: dbConfig.password, port: dbConfig.port,
      charset: dbConfig.charset, connectTimeout: 5000
    })
    await tempConn.execute(`CREATE DATABASE IF NOT EXISTS \`${dbConfig.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`)
    await tempConn.end()
    tempConn = null

    const [[{ userCount }]] = await pool.execute('SELECT COUNT(*) as userCount FROM users')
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
        last_login timestamp NULL DEFAULT NULL,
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
        report_date date DEFAULT NULL,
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
        filename varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
        original_name varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
        file_size int DEFAULT '0',
        created_at timestamp NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id)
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
  } finally {
    if (tempConn) try { await tempConn.end() } catch {}
  }
})

app.post('/api/test-data/validate', requireAdmin, async (req, res) => {
  try {
    const { drugId, testItemId, year } = req.body || {}
    let sql = `
      SELECT td.id, td.drug_id, td.test_item_id, td.result,
             COALESCE(ti_drug.lower_limit, ti.lower_limit) as lower_limit,
             COALESCE(ti_drug.upper_limit, ti.upper_limit) as upper_limit,
             COALESCE(ti_drug.unit, ti.unit) as unit
      FROM test_data td
      JOIN test_items ti ON td.test_item_id = ti.id
      LEFT JOIN test_items ti_drug ON ti_drug.name = ti.name AND ti_drug.drug_id = td.drug_id
      WHERE 1=1
    `
    const params = []
    if (drugId) { sql += ' AND td.drug_id = ?'; params.push(drugId) }
    if (testItemId) { sql += ' AND td.test_item_id = ?'; params.push(testItemId) }
    if (year) { sql += ' AND YEAR(td.report_date) = ?'; params.push(year) }
    const [rows] = await pool.execute(sql, params)

    // 1. 规格限校验（status：合格/不合格）
    let passCount = 0, failCount = 0
    for (const row of rows) {
      const rawVal = parseFloat(row.result)
      if (isNaN(rawVal)) continue
      const val = row.unit === '%' ? parseFloat((rawVal * 100).toFixed(10)) : rawVal
      const lo = row.lower_limit !== '' && row.lower_limit !== null ? parseFloat(row.lower_limit) : null
      const hi = row.upper_limit !== '' && row.upper_limit !== null ? parseFloat(row.upper_limit) : null
      let status = 'pass'
      if (lo !== null && val < lo) status = 'fail'
      else if (hi !== null && val > hi) status = 'fail'
      await pool.execute('UPDATE test_data SET status = ? WHERE id = ?', [status, row.id])
      if (status === 'pass') { passCount++ } else { failCount++ }
    }

    // 2. OOT校验（按品种+项目分组，基于控制限判定）
    const cfg = loadConfig()
    const ootRule = cfg.ootRule || '3sd'
    const groups = {}
    for (const row of rows) {
      const key = row.drug_id + '|' + row.test_item_id
      if (!groups[key]) groups[key] = []
      groups[key].push(row)
    }
    let ootCount = 0
    for (const key of Object.keys(groups)) {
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
      for (const row of group) {
        const raw = row.result === '未检出' ? '0' : row.result
        const n = parseFloat(raw)
        if (isNaN(n)) continue
        const v = row.unit === '%' ? parseFloat((n * 100).toFixed(10)) : n
        const chkUcl = !onlyLower && v > ucl
        const chkLcl = !onlyUpper && v < lcl
        const isOot = chkUcl || chkLcl
        if (isOot) ootCount++
        await pool.execute('UPDATE test_data SET oot = ? WHERE id = ?', [isOot ? 1 : 0, row.id])
      }
    }

    res.json({ success: true, message: `校验完成：合格 ${passCount} 条，不合格 ${failCount} 条，OOT ${ootCount} 条` })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

// 按品种导出 Excel
app.get('/api/test-data/export', requireAdmin, async (req, res) => {
  try {
    const { drugId } = req.query
    if (!drugId) return res.status(400).json({ success: false, message: '请选择品种' })

    const [drugRows] = await pool.execute('SELECT * FROM drugs WHERE id = ?', [drugId])
    if (!drugRows.length) return res.status(404).json({ success: false, message: '品种不存在' })
    const drug = drugRows[0]

    const [items] = await pool.execute('SELECT * FROM test_items WHERE drug_id = ? OR drug_id IS NULL ORDER BY id ASC', [drugId])

    const [dataRows] = await pool.execute(`
      SELECT td.batch_number, td.report_number,
             td.sampling_date, td.report_date,
             td.packaging_spec, td.representative_quantity, td.manufacturer,
             td.result,
             ti.name as item_name, ti.unit, ti.lower_limit, ti.upper_limit
      FROM test_data td
      JOIN test_items ti ON td.test_item_id = ti.id
      WHERE td.drug_id = ?
      ORDER BY td.report_date DESC, td.batch_number ASC, ti.id ASC
    `, [drugId])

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

async function migrateTestDataColumns() {
  try {
    await pool.execute("ALTER TABLE users ADD COLUMN last_login timestamp NULL DEFAULT NULL")
  } catch (e) { /* columns may already exist or table doesn't exist yet */ }
  try {
    await pool.execute("ALTER TABLE test_data ADD COLUMN sampling_date date DEFAULT NULL")
    await pool.execute("ALTER TABLE test_data ADD COLUMN report_date date DEFAULT NULL")
    await pool.execute("ALTER TABLE test_data ADD COLUMN packaging_spec varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL")
    await pool.execute("ALTER TABLE test_data ADD COLUMN representative_quantity varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL")
    await pool.execute("ALTER TABLE test_data ADD COLUMN manufacturer varchar(200) COLLATE utf8mb4_unicode_ci DEFAULT NULL")
    console.log('Migrated test_data table: added sampling_date, report_date, packaging_spec, representative_quantity, manufacturer')
  } catch (e) { /* columns may already exist or table doesn't exist yet */ }
}
migrateTestDataColumns()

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

app.get('/api/data/imports', requireAdmin, async (req, res) => {
  try {
    const [rows] = await pool.execute('SELECT * FROM data_imports ORDER BY created_at DESC')
    res.json({ success: true, data: rows })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

app.delete('/api/data/imports', requireAdmin, async (req, res) => {
  try {
    const [result] = await pool.execute('DELETE FROM data_imports')
    res.json({ success: true, message: `已清除 ${result.affectedRows} 条导入记录` })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})
