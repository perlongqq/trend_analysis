// 根据趋势分析接口数据生成 SVG 趋势图，并转换为 PNG dataURL（用于导出 Excel 嵌入图片）

function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function toNumberOrNull(v) {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

export function buildTrendChartSvg(data) {
  if (!data) return null
  const margin = 60
  const chartW = 900
  const chartH = 300

  const lower = toNumberOrNull(data.lowerLimit)
  const upper = toNumberOrNull(data.upperLimit)
  const hasLimits = lower !== null || upper !== null
  if (!hasLimits) return null

  const history = Array.isArray(data.history) ? data.history : []
  if (!history.length) return null

  const numericHistory = history.filter(h => h && h.rawValue !== null && h.rawValue !== undefined && Number.isFinite(Number(h.rawValue)))
  if (numericHistory.length <= 1) return null

  const vals = numericHistory.map(h => Number(h.rawValue))
  const dataMin = Math.min(...vals)
  const dataMax = Math.max(...vals)
  const dataRange = dataMax - dataMin || 1
  const min = Math.min(dataMin - dataRange * 0.5, lower !== null ? lower : dataMin)
  const max = Math.max(dataMax + dataRange * 0.5, upper !== null ? upper : dataMax)
  const range = max - min || 1
  const yVal = (v) => 20 + (1 - (v - min) / range) * 240
  const yPos = (limit) => limit === null ? 20 : yVal(limit)

  const points = []
  history.forEach((h, i) => {
    if (!h || h.rawValue === null || h.rawValue === undefined) return
    const v = Number(h.rawValue)
    if (!Number.isFinite(v)) return
    const x = margin + (i / Math.max(history.length - 1, 1)) * (chartW - margin * 2)
    points.push({ x, y: yVal(v), rawValue: v, batch: h.batch || '', oot: !!h.oot })
  })
  if (points.length <= 1) return null

  const midLimit = (lower !== null && upper !== null)
    ? parseFloat(((lower + upper) / 2).toFixed(4))
    : null
  const cl = data.controlLimits || null
  const clNum = (key) => cl ? toNumberOrNull(cl[key]) : null

  const labels = []
  const step = Math.max(1, Math.floor(numericHistory.length / 8))
  for (let i = 0; i < numericHistory.length; i += step) {
    const x = margin + (i / Math.max(numericHistory.length - 1, 1)) * (chartW - margin * 2)
    labels.push({ x, label: numericHistory[i].batch || '' })
  }

  const parts = []
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${chartW} ${chartH}" width="${chartW}" height="${chartH}" font-family="Microsoft YaHei, Arial, sans-serif">`)
  parts.push(`<rect x="0" y="0" width="${chartW}" height="${chartH}" fill="#ffffff"/>`)

  // 合格范围区域
  if (upper !== null && lower !== null) {
    const yUpper = yPos(upper)
    const yLower = yPos(lower)
    parts.push(`<rect x="${margin}" y="${Math.min(yUpper, yLower)}" width="${chartW - margin * 2}" height="${Math.abs(yLower - yUpper)}" fill="#e8f5e9" opacity="0.3" rx="4"/>`)
  } else if (upper !== null) {
    const h = Math.max(0, yPos(upper) - margin)
    parts.push(`<rect x="${margin}" y="${margin}" width="${chartW - margin * 2}" height="${h}" fill="#e8f5e9" opacity="0.3" rx="4"/>`)
  } else if (lower !== null) {
    const y = yPos(lower)
    const h = Math.max(0, chartH - margin - y)
    parts.push(`<rect x="${margin}" y="${y}" width="${chartW - margin * 2}" height="${h}" fill="#e8f5e9" opacity="0.3" rx="4"/>`)
  }

  // 标准限值线
  if (upper !== null) {
    const y = yPos(upper)
    parts.push(`<line x1="${margin}" y1="${y}" x2="${chartW - margin}" y2="${y}" stroke="#e53935" stroke-width="1.5" stroke-dasharray="5,3"/>`)
    parts.push(`<text x="${chartW - margin}" y="${y - 4}" fill="#e53935" font-size="10" text-anchor="end">上限 ${escapeXml(upper)}</text>`)
  }
  if (lower !== null) {
    const y = yPos(lower)
    parts.push(`<line x1="${margin}" y1="${y}" x2="${chartW - margin}" y2="${y}" stroke="#e53935" stroke-width="1.5" stroke-dasharray="5,3"/>`)
    parts.push(`<text x="${chartW - margin}" y="${y + 14}" fill="#e53935" font-size="10" text-anchor="end">下限 ${escapeXml(lower)}</text>`)
  }
  // 中限线
  if (midLimit !== null) {
    const y = yPos(midLimit)
    parts.push(`<line x1="${margin}" y1="${y}" x2="${chartW - margin}" y2="${y}" stroke="#9c27b0" stroke-width="1.5" stroke-dasharray="5,3"/>`)
    parts.push(`<text x="${chartW - margin}" y="${y + 14}" fill="#9c27b0" font-size="10" text-anchor="end">中限 ${escapeXml(midLimit)}</text>`)
  }

  // 控制限线（OOT）
  if (cl) {
    const drawControl = (value, color, width, dash, label, offsetY) => {
      if (value === null) return
      const y = yPos(value)
      parts.push(`<line x1="${margin}" y1="${y}" x2="${chartW - margin}" y2="${y}" stroke="${color}" stroke-width="${width}" stroke-dasharray="${dash}"/>`)
      parts.push(`<text x="${chartW - margin}" y="${y + offsetY}" fill="${color}" font-size="10" text-anchor="end">${escapeXml(label)} ${escapeXml(value)}</text>`)
    }
    drawControl(clNum('ucl3'), '#ff9800', 1.5, '8,4', 'UCL', -4)
    drawControl(clNum('lcl3'), '#ff9800', 1.5, '8,4', 'LCL', 14)
    drawControl(clNum('ucl2'), '#ffb74d', 1, '5,3', '+2σ', -4)
    drawControl(clNum('lcl2'), '#ffb74d', 1, '5,3', '-2σ', 14)
    drawControl(clNum('mean'), '#4caf50', 1.5, '3,3', 'CL', -4)
  }

  // 数据折线与数据点
  const linePoints = points.map(p => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ')
  parts.push(`<polyline points="${linePoints}" fill="none" stroke="#1a237e" stroke-width="2" stroke-linejoin="round"/>`)
  points.forEach((pt, i) => {
    const isLast = i === points.length - 1
    parts.push(`<circle cx="${pt.x.toFixed(2)}" cy="${pt.y.toFixed(2)}" r="${isLast ? 6 : 4}" fill="${isLast ? '#ff5722' : '#1a237e'}" stroke="#ffffff" stroke-width="1.5"/>`)
    if (pt.oot) {
      parts.push(`<circle cx="${pt.x.toFixed(2)}" cy="${pt.y.toFixed(2)}" r="7" fill="none" stroke="#e53935" stroke-width="2.5"/>`)
    }
  })

  // X 轴批号标签
  labels.forEach(pt => {
    parts.push(`<text x="${pt.x.toFixed(2)}" y="290" fill="#90a4ae" font-size="9" text-anchor="middle">${escapeXml(pt.label)}</text>`)
  })

  // 图例
  parts.push('<rect x="60" y="5" width="10" height="10" fill="#1a237e" rx="2"/><text x="75" y="14" fill="#78909c" font-size="10">实测值</text>')
  parts.push('<line x1="130" y1="10" x2="150" y2="10" stroke="#e53935" stroke-width="2" stroke-dasharray="4,2"/><text x="155" y="14" fill="#78909c" font-size="10">标准限值</text>')
  if (midLimit !== null) {
    parts.push('<line x1="225" y1="10" x2="245" y2="10" stroke="#9c27b0" stroke-width="2" stroke-dasharray="4,2"/><text x="250" y="14" fill="#78909c" font-size="10">中限</text>')
  }
  if (cl) {
    parts.push('<line x1="310" y1="10" x2="330" y2="10" stroke="#ff9800" stroke-width="2" stroke-dasharray="8,4"/><text x="335" y="14" fill="#78909c" font-size="10">控制限</text>')
  }
  parts.push('<circle cx="415" cy="10" r="4" fill="none" stroke="#e53935" stroke-width="2"/><text x="420" y="14" fill="#78909c" font-size="10">OOT</text>')

  parts.push('</svg>')
  return parts.join('')
}

export async function buildTrendChartImage(data, { width = 1200, height = 400 } = {}) {
  const svg = buildTrendChartSvg(data)
  if (!svg) return null
  if (typeof document === 'undefined') return null
  return new Promise((resolve) => {
    try {
      const img = new Image()
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas')
          canvas.width = width
          canvas.height = height
          const ctx = canvas.getContext('2d')
          ctx.fillStyle = '#ffffff'
          ctx.fillRect(0, 0, canvas.width, canvas.height)
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
          resolve(canvas.toDataURL('image/png'))
        } catch (e) {
          console.warn('趋势图渲染失败:', e)
          resolve(null)
        }
      }
      img.onerror = () => resolve(null)
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
    } catch (e) {
      console.warn('趋势图截图失败:', e)
      resolve(null)
    }
  })
}
