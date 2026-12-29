import { getQuery, setResponseStatus } from "h3"
import { Track } from "../../models/track"
import { defineAuthenticatedEventHandler, requireAuthenticatedUser } from "../../utils/auth"
import { parseMongoId, validationResponse } from "../../utils/api-validation"
import { invalidateStationCatalogue } from "../../utils/station-catalogue"
import { tryDeleteObjectPrefix } from "../../utils/object-storage"
import { audioTracksChanged } from "#server/utils/audio/supervisor"

export default defineAuthenticatedEventHandler(async (event) => {
	await requireAuthenticatedUser(event, true, { allowBearer: true, skipOriginCheck: true })
	const parsedId = parseMongoId(getQuery(event).id)
	if ("error" in parsedId) return validationResponse(event, parsedId.error)

	const track = await Track.findByIdAndDelete(parsedId.value)
	if (!track) {
		setResponseStatus(event, 404)
		return {}
	}
	invalidateStationCatalogue()
	audioTracksChanged()
	await tryDeleteObjectPrefix(event, `${track.fileDir}/`)
	return {}
})
