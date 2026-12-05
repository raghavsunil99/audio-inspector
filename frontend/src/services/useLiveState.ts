import { useEffect, useState } from 'react'
import type { Snapshot } from '../types/audio'
import { source, type LinkStatus } from './source'

export type { LinkStatus }

/** Live snapshots from the Mac server or the on-phone engine. */
export function useLiveState() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [link, setLink] = useState<LinkStatus>('connecting')
  useEffect(() => source.subscribe(setSnapshot, setLink), [])
  return { snapshot, link }
}
