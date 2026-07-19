import { useEffect, useState } from "react"

import type { OfficialLiveVideoCueDetail, PerformerSummaryRow, SetlistDetail, SetlistSearchDb, StageDetail } from "../../../lib/setlistSearchDb/types"

type StageDetailState = {
  loading: boolean
  error: string
  stage: StageDetail | null
  setlists: SetlistDetail[]
  performers: PerformerSummaryRow[]
  officialLiveVideoCues: OfficialLiveVideoCueDetail[]
}

export function useStageDetail(
  db: SetlistSearchDb,
  stageId: number,
  { loadPerformers = true }: { loadPerformers?: boolean } = {},
): StageDetailState {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [stage, setStage] = useState<StageDetail | null>(null)
  const [setlists, setSetlists] = useState<SetlistDetail[]>([])
  const [performers, setPerformers] = useState<PerformerSummaryRow[]>([])
  const [officialLiveVideoCues, setOfficialLiveVideoCues] = useState<OfficialLiveVideoCueDetail[]>([])

  useEffect(() => {
    let cancelled = false
    const run = async () => {
      setLoading(true)
      setError("")
      try {
        await db.whenDetailReady
        const [stageResult, rows, performerRows, videoCueRows] = await Promise.all([
          db.getStageDetail(stageId),
          db.getStageSetlists(stageId),
          loadPerformers ? db.getStagePerformers(stageId) : Promise.resolve([]),
          db.getStageOfficialLiveVideoCues(stageId),
        ])
        if (!cancelled) {
          setStage(stageResult)
          setSetlists(rows)
          setPerformers(performerRows)
          setOfficialLiveVideoCues(videoCueRows)
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e))
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void run()
    return () => { cancelled = true }
  }, [db, loadPerformers, stageId])

  return { loading, error, stage, setlists, performers, officialLiveVideoCues }
}
