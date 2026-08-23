import { parseReportIssueResponse } from "../shared/contracts/reportIssue";

import type { ReportIssuePayload } from "../shared/contracts/reportIssue";

export type { ReportIssuePayload } from "../shared/contracts/reportIssue";

export async function submitIssueReport(payload: ReportIssuePayload): Promise<void> {
    const response = await fetch("/api/report", {
        method: "POST",
        headers: {
            "content-type": "application/json",
        },
        body: JSON.stringify(payload),
    });

    if (!response.ok) {
        let message = `報告の送信に失敗しました (${response.status})`;
        try {
            const json = (await response.json()) as { error?: string };
            if (json?.error) {
                message = json.error;
            }
        } catch {
            // ignore response parse error
        }
        throw new Error(message);
    }

    const parsed = parseReportIssueResponse(await response.json());
    if (!parsed.ok) {
        throw new Error(parsed.error);
    }
}
