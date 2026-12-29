import { readBody } from "h3"
import { parseMongoId, validationResponse } from "#server/utils/api-validation"
import { defineAuthenticatedEventHandler, requireAuthenticatedUser } from "#server/utils/auth"
import { reanalyzeTracks, retryFailedJobs } from "#server/utils/audio/queue"
import { superviseAudioWorker } from "#server/utils/audio/supervisor"

export default defineAuthenticatedEventHandler(async (event) => {
	await requireAuthenticatedUser(event, true, { allowBearer: true })
	const body = await readBody(event)
	let queued: number
	if (body?.action === "retry-failed") queued = await retryFailedJobs()
	else if (body?.action === "reanalyze-all") queued = await reanalyzeTracks()
	else if (body?.action === "reanalyze") {
		const parsed = parseMongoId(body.trackId)
		if ("error" in parsed) return validationResponse(event, parsed.error)
		queued = await reanalyzeTracks([parsed.value])
	} else return validationResponse(event, "Unknown action")
	void superviseAudioWorker().catch((error) => console.error("Audio worker check failed", error))
	return { queued }
})
