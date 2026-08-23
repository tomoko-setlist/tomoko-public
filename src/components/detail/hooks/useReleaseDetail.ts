import { useEffect, useState } from "react"

import { findAnnouncementDetail, loadAnnouncementData } from "../../../lib/announcementData"

import type { ReleaseDbChange, ReleaseNoteDetail } from "../../../lib/setlistSearchDb/types"

type ReleaseDetailState = {
  loading: boolean
  error: string
  detail: ReleaseNoteDetail | null
  changes: ReleaseDbChange[]
}

export function useReleaseDetail(releaseId: number): ReleaseDetailState {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [detail, setDetail] = useState<ReleaseNoteDetail | null>(null)
  const [changes, setChanges] = useState<ReleaseDbChange[]>([])

  useEffect(() => {
    let cancelled = false
    const run = async () => {
      setLoading(true)
      setError("")
      try {
        const data = await loadAnnouncementData()
        const releaseDetail = findAnnouncementDetail(data, releaseId)
        const dbChanges = data.dashboard.releases.find(
          (release) => release.releaseId === releaseId,
        )?.changes ?? []
        if (!cancelled) {
          setDetail(releaseDetail)
          setChanges(dbChanges)
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e))
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void run()
    return () => { cancelled = true }
  }, [releaseId])

  return { loading, error, detail, changes }
}
