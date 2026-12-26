import { Album } from "../../models/album"
import { Artist } from "../../models/artist"
import { Track } from "../../models/track"
import { defineAuthenticatedEventHandler, requireAuthenticatedUser } from "../../utils/auth"

export default defineAuthenticatedEventHandler(async (event) => {
	await requireAuthenticatedUser(event, true, { allowBearer: true, skipOriginCheck: true })

	const [tracks, albums, artists] = await Promise.all([
		Track.countDocuments(),
		Album.countDocuments(),
		Artist.countDocuments(),
	])

	return { tracks, albums, artists }
})
