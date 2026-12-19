'use client'

import { useMemo, useSyncExternalStore } from 'react'

const KEY = 'wacrm:starred-templates'
const EVENT = 'wacrm:starred-templates'

const subscribe = (cb: () => void) => {
  window.addEventListener(EVENT, cb)
  window.addEventListener('storage', cb)
  return () => {
    window.removeEventListener(EVENT, cb)
    window.removeEventListener('storage', cb)
  }
}
const read = () => {
  try {
    return localStorage.getItem(KEY) ?? ''
  } catch {
    return ''
  }
}

/** Templates this person starred, remembered in this browser. */
export function useStarredTemplates(): [ReadonlySet<string>, (id: string) => void] {
  const raw = useSyncExternalStore(subscribe, read, () => '')
  const starred = useMemo(() => new Set(raw.split(',').filter(Boolean)), [raw])
  const toggle = (id: string) => {
    const next = new Set(starred)
    if (!next.delete(id)) next.add(id)
    try {
      localStorage.setItem(KEY, [...next].join(','))
    } catch {
      // Private mode: the star isn't remembered.
    }
    window.dispatchEvent(new Event(EVENT))
  }
  return [starred, toggle]
}
