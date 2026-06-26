const STORAGE_KEY = 'trend-timezone'
const DEFAULT_TZ = 'Asia/Shanghai'

export const COMMON_TIMEZONES = [
  { value: 'Asia/Shanghai', label: '中国标准时间 (UTC+8)' },
  { value: 'Asia/Tokyo', label: '日本标准时间 (UTC+9)' },
  { value: 'Asia/Seoul', label: '韩国标准时间 (UTC+9)' },
  { value: 'Asia/Hong_Kong', label: '香港时间 (UTC+8)' },
  { value: 'Asia/Taipei', label: '台北时间 (UTC+8)' },
  { value: 'Asia/Singapore', label: '新加坡时间 (UTC+8)' },
  { value: 'Asia/Kolkata', label: '印度标准时间 (UTC+5:30)' },
  { value: 'Asia/Bangkok', label: '曼谷时间 (UTC+7)' },
  { value: 'Asia/Dubai', label: '迪拜时间 (UTC+4)' },
  { value: 'Europe/London', label: '伦敦时间 (UTC+0/+1)' },
  { value: 'Europe/Berlin', label: '柏林时间 (UTC+1/+2)' },
  { value: 'Europe/Paris', label: '巴黎时间 (UTC+1/+2)' },
  { value: 'US/Eastern', label: '美国东部时间 (UTC-5/-4)' },
  { value: 'US/Central', label: '美国中部时间 (UTC-6/-5)' },
  { value: 'US/Mountain', label: '美国山地时间 (UTC-7/-6)' },
  { value: 'US/Pacific', label: '美国太平洋时间 (UTC-8/-7)' },
  { value: 'Pacific/Auckland', label: '新西兰时间 (UTC+12/+13)' },
  { value: 'Australia/Sydney', label: '澳大利亚东部时间 (UTC+10/+11)' },
  { value: 'UTC', label: '协调世界时 (UTC+0)' }
]

function getTimezoneOffset(tz) {
  try {
    const now = Date.now()
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', second: 'numeric',
      hour12: false
    })
    const parts = fmt.formatToParts(new Date(now))
    const get = (type) => {
      const p = parts.find(p => p.type === type)
      return p ? parseInt(p.value, 10) : 0
    }
    const tzMs = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'))
    return (tzMs - now) / 60000
  } catch {
    return 0
  }
}

export function formatUTCDateTime(dateStr) {
  if (!dateStr && dateStr !== 0) return ''
  let date
  if (typeof dateStr === 'string' && dateStr.includes('T')) {
    date = new Date(dateStr)
  } else if (typeof dateStr === 'string') {
    date = new Date(dateStr.replace(' ', 'T') + 'Z')
  } else {
    date = new Date(dateStr)
  }
  if (isNaN(date.getTime())) {
    console.warn('[tz] invalid date:', dateStr)
    return String(dateStr)
  }

  const tz = localStorage.getItem(STORAGE_KEY) || DEFAULT_TZ
  const offset = getTimezoneOffset(tz)
  const local = new Date(date.getTime() + offset * 60000)
  const Y = local.getUTCFullYear()
  const M = String(local.getUTCMonth() + 1).padStart(2, '0')
  const D = String(local.getUTCDate()).padStart(2, '0')
  const h = String(local.getUTCHours()).padStart(2, '0')
  const m = String(local.getUTCMinutes()).padStart(2, '0')
  const s = String(local.getUTCSeconds()).padStart(2, '0')
  const result = `${Y}-${M}-${D} ${h}:${m}:${s}`
  console.log('[tz] in:', dateStr, 'tz:', tz, 'offset:', offset, 'out:', result)
  return result
}

export function getCurrentTimezone() {
  return localStorage.getItem(STORAGE_KEY) || DEFAULT_TZ
}

export function setCurrentTimezone(tz) {
  localStorage.setItem(STORAGE_KEY, tz)
}
