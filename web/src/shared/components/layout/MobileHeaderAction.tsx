import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { MOBILE_HEADER_SLOT_ID } from '@/shared/components/layout/mobileHeaderSlot'

/** Lets a page put a control on the right of the phone-width header (e.g. "Mark all read"). */
export function MobileHeaderAction({ children }: { children: ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  useEffect(() => setSlot(document.getElementById(MOBILE_HEADER_SLOT_ID)), [])
  return slot ? createPortal(children, slot) : null
}
