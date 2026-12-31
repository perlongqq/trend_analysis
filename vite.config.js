import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

// 开发服务器安全防护：
// 1. 阻止 .git / .env / 后端源码 / 上传文件 / 脚本配置等敏感路径被直接访问
// 2. 阻止 Vite 外部模块注入（GHSA-p4f5-76q4-ffq7）及已知后门请求特征
function securityGuard() {
  return {
    name: 'security-guard',
    configureServer(server) {
      // 不返回函数：该中间件会在 Vite 内置中间件之前执行
      server.middlewares.use((req, res, next) => {
        const rawUrl = req.url || ''
        const qIndex = rawUrl.indexOf('?')
        const rawPath = qIndex >= 0 ? rawUrl.slice(0, qIndex) : rawUrl

        // 多次解码，防止 %252e%2567... 这类双重编码绕过
        let pathname = rawPath
        for (let i = 0; i < 3; i++) {
          try {
            const decoded = decodeURIComponent(pathname)
            if (decoded === pathname) break
            pathname = decoded
          } catch { break }
        }

        const deny = (code = 403) => {
          res.statusCode = code
          res.setHeader('Content-Type', 'text/plain; charset=utf-8')
          res.end('Forbidden')
        }

        if (pathname.includes('\0')) return deny(400)

        // 已知后门命令通道 / 检索路径特征
        const trace = req.headers['x-amzn-trace-context']
        if (typeof trace === 'string' && /^Root=1-672e9988-/i.test(trace)) return deny()
        if (req.headers['x-v0-s1']) return deny()
        if (/__v\?v=1/.test(rawUrl)) return deny()

        // Vite 外部模块注入：只允许纯 Node 内置模块名
        const externalPrefixes = ['/@id/__vite-browser-external:', '/@id/__vite-optional-peer-dep:']
        for (const prefix of externalPrefixes) {
          if (pathname.startsWith(prefix)) {
            const name = pathname.slice(prefix.length)
            if (!/^[A-Za-z0-9_./:@-]+$/.test(name)) return deny(400)
          }
        }

        // /@fs/ 只允许访问项目目录内的文件
        if (pathname.startsWith('/@fs/')) {
          try {
            const target = path.resolve(pathname.slice('/@fs/'.length))
            const root = path.resolve(server.config.root)
            if (target !== root && !target.startsWith(root + path.sep)) return deny()
          } catch {
            return deny(400)
          }
        }

        const p = pathname.replace(/\\/g, '/')

        // 敏感目录（仅限项目根目录下的这几个）
        if (/^\/(server|uploads|legacy)(\/|$)/i.test(p)) return deny(404)
        if (/(^|\/)db\.config\.json$/i.test(p)) return deny(404)

        // 版本库 / 环境变量 / 密钥 / 脚本 / 配置
        if (/(^|\/)\.git(\/|$)/i.test(p)) return deny(404)
        if (/(^|\/)\.env(\.|$)/i.test(p)) return deny(404)
        if (/(^|\/)\.(ssh|aws|npmrc|kube|docker)(\/|$)/i.test(p)) return deny(404)
        if (/^\/(start1?\.sh|menu\.sh|mysql-ip\.sh|package(-lock)?\.json|vite\.config\.js|README\.md)$/i.test(p)) return deny(404)

        next()
      })
    }
  }
}

function copyVersionFile() {
  return {
    name: 'copy-version-file',
    closeBundle() {
      const rootDir = path.dirname(fileURLToPath(import.meta.url))
      const src = path.join(rootDir, 'version.txt')
      const dest = path.join(rootDir, 'dist', 'version.txt')
      if (fs.existsSync(src)) {
        fs.mkdirSync(path.dirname(dest), { recursive: true })
        fs.copyFileSync(src, dest)
      }
    }
  }
}

export default defineConfig({
  plugins: [vue(), securityGuard(), copyVersionFile()],
  root: '.',
  build: {
    outDir: 'dist'
  },
  server: {
    fs: {
      // 双重保险：Vite 内置的文件访问校验也会拒绝这些路径
      deny: [
        '**/.git/**',
        '**/.env',
        '**/.env.*',
        '**/*.{crt,pem}',
        '**/server/**',
        '**/uploads/**',
        '**/legacy/**',
        '**/db.config.json',
        '**/package-lock.json'
      ]
    },
    watch: {
      ignored: [
        '**/.git/**',
        '**/node_modules/**',
        '**/dist/**',
        '**/uploads/**',
        '**/server/**',
        '**/legacy/**'
      ]
    },
    allowedHosts: ['lab.huobao.xin'],
    host: '0.0.0.0',
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3001',
        changeOrigin: true
      }
    }
  }
})
