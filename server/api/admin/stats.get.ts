import { Album } from "../../models/album"
import { Artist } from "../../models/artist"
import { Track } from "../../models/track"
import { defineAuthenticatedEventHandler, requireAuthenticatedUser } from "../../utils/auth"
import { countVerificationTracks } from "../../utils/verified-tracks"

export default defineAuthenticatedEventHandler(async (event) => {
	await requireAuthenticatedUser(event, true, { allowBearer: true, skipOriginCheck: true })

	const [tracks, albums, artists, verification] = await Promise.all([
		Track.countDocuments(),
		Album.countDocuments(),
		Artist.countDocuments(),
		countVerificationTracks(["awaiting", "verified", "minor-changes", "declined"]),
	])

	return { tracks, albums, artists, verification }
})
