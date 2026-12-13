/**
 * Browser side of the CSV / Excel exports: fetch the file, save it under
 * the name the server chose, and report how many rows it holds.
 */

/** The file name from Content-Disposition (plain `filename="…"`). */
export function fileNameFromDisposition(disposition: string | null, fallback: string): string {
  const m = disposition ? /filename="?([^";]+)"?/i.exec(disposition) : null
  return m?.[1] ?? fallback
}

export interface DownloadResult {
  rows: number
  truncated: boolean
}

/** Throws an Error with the server's message (or '') when the export is refused. */
export async function downloadExport(url: string, fallbackName: string): Promise<DownloadResult> {
  const res = await fetch(url, { cache: 'no-store' })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error(typeof body.error === 'string' ? body.error : '')
  }
  const blob = await res.blob()
  const href = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = href
  a.download = fileNameFromDisposition(res.headers.get('Content-Disposition'), fallbackName)
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(href), 10_000)
  return {
    rows: Number(res.headers.get('X-Export-Rows') ?? '0'),
    truncated: Boolean(res.headers.get('X-Export-Truncated')),
  }
}

/** The browser's time zone, for dates in the file. */
export function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}
