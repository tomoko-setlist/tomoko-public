import { parseSetlistSubmissionResponse } from "../shared/contracts/setlistSubmission";

import type {
    SetlistSubmissionPayload,
    SetlistSubmissionResponse,
} from "../shared/contracts/setlistSubmission";

export type {
    SetlistSubmissionEntryPayload,
    SetlistSubmissionPayload,
} from "../shared/contracts/setlistSubmission";

export async function submitSetlistSubmission(
    payload: SetlistSubmissionPayload,
): Promise<SetlistSubmissionResponse> {
    const response = await fetch("/api/intake/setlist-submissions", {
        method: "POST",
        headers: {
            "content-type": "application/json",
        },
        body: JSON.stringify(payload),
    });

    if (!response.ok) {
        let message = `送信に失敗しました (${response.status})`;
        try {
            const raw = await response.text();
            if (raw) {
                const parsed = JSON.parse(raw) as { error?: string };
                message = parsed.error || `${message}: ${raw}`;
            }
        } catch {
            // ignore parse errors
        }
        throw new Error(message);
    }

    const parsed = parseSetlistSubmissionResponse(await response.json());
    if (!parsed.ok) {
        throw new Error(parsed.error);
    }
    return parsed.value;
}
