'use client'

import { useEffect, useState } from 'react'

import type { PhoneHealth } from '@/lib/whatsapp/phone-health'

/** The workspace's connected WhatsApp number as shown to people, or null. */
export function useWhatsAppNumber(): string | null {
  const [number, setNumber] = useState<string | null>(null)
  useEffect(() => {
    let cancelled = false
    fetch('/api/whatsapp/health')
      .then((res) => (res.ok ? (res.json() as Promise<PhoneHealth>) : null))
      .then((health) => {
        if (!cancelled && health?.state === 'connected') setNumber(health.displayPhoneNumber ?? null)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])
  return number
}
