import { useEffect } from 'react'

const BASE_TITLE = 'Beszel UI'
const DEFAULT_FAVICON = '/favicon.svg'

function buildAlertFavicon(downCount: number): string {
  const label = downCount > 9 ? '9+' : String(downCount)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect x="2" y="4" width="22" height="9" rx="2.5" fill="none" stroke="#10b981" stroke-width="2.2"/><rect x="2" y="17" width="22" height="9" rx="2.5" fill="none" stroke="#10b981" stroke-width="2.2"/><circle cx="7" cy="8.5" r="1.4" fill="#10b981"/><circle cx="7" cy="21.5" r="1.4" fill="#10b981"/><circle cx="23.5" cy="9" r="8" fill="#ef4444"/><text x="23.5" y="12.5" text-anchor="middle" font-family="ui-sans-serif,system-ui,sans-serif" font-size="10" font-weight="700" fill="#ffffff">${label}</text></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

/**
 * Sync browser tab `document.title` and dynamic SVG favicon badge with the
 * current offline host count (`down > 0`).
 */
export function useDocumentStatus(downCount: number) {
  useEffect(() => {
    document.title = downCount > 0 ? `(${downCount} 离线) ${BASE_TITLE}` : BASE_TITLE

    let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
    if (!link) {
      link = document.createElement('link')
      link.rel = 'icon'
      link.type = 'image/svg+xml'
      document.head.appendChild(link)
    }
    link.href = downCount > 0 ? buildAlertFavicon(downCount) : DEFAULT_FAVICON

    return () => {
      document.title = BASE_TITLE
    }
  }, [downCount])
}
