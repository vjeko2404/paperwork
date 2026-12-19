/**
 * Reads a typed date: `15.03.2024`, `15.3.24`, `15/03/2024`, `15032024` or ISO `2024-03-15`.
 * Returns ISO `YYYY-MM-DD`, null for an empty field, or undefined when it is not a date.
 */
export function parseDate(text: string): string | null | undefined {
  const s = text.trim()
  if (!s) return null
  let d: number, m: number, y: number
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s)
  if (match) {
    ;[y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])]
  } else if ((match = /^(\d{1,2})[.,/\-\s]+(\d{1,2})[.,/\-\s]+(\d{2}|\d{4})\.?$/.exec(s))) {
    ;[d, m, y] = [Number(match[1]), Number(match[2]), Number(match[3])]
  } else if ((match = /^(\d{2})(\d{2})(\d{4})$/.exec(s))) {
    ;[d, m, y] = [Number(match[1]), Number(match[2]), Number(match[3])]
  } else {
    return undefined
  }
  if (y < 100) y += y < 70 ? 2000 : 1900
  const date = new Date(Date.UTC(y, m - 1, d))
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return undefined
  const pad = (n: number, len = 2) => String(n).padStart(len, '0')
  return `${pad(y, 4)}-${pad(m)}-${pad(d)}`
}

/**
 * Reads a typed amount in either notation: `1.234,56`, `1,234.56`, `12,5`, `-40`.
 * Returns the number, null for an empty field, or undefined when it is not a number.
 */
export function parseAmount(text: string): number | null | undefined {
  let s = text.replace(/[\s'\u00a0€$£]/g, '')
  if (!s) return null
  const lastComma = s.lastIndexOf(',')
  const lastDot = s.lastIndexOf('.')
  if (lastComma >= 0 && lastDot >= 0) {
    // Both present: the later one is the decimal separator.
    const decimal = lastComma > lastDot ? ',' : '.'
    const thousands = decimal === ',' ? '.' : ','
    s = s.split(thousands).join('').replace(decimal, '.')
  } else if (lastComma >= 0 || lastDot >= 0) {
    const sep = lastComma >= 0 ? ',' : '.'
    const parts = s.split(sep)
    // A lone separator followed by exactly three digits groups thousands; otherwise it is the decimal point.
    const grouping = parts.length > 2 || (parts[1].length === 3 && parts[0].replace('-', '').length > 0)
    s = grouping ? parts.join('') : parts.join('.')
  }
  if (!/^-?\d+(\.\d+)?$/.test(s)) return undefined
  return Number(s)
}
