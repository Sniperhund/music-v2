import { Album } from "../../models/album"
import { Artist } from "../../models/artist"
import { Track } from "../../models/track"
import { defineAuthenticatedEventHandler, requireAuthenticatedUser } from "../../utils/auth"
import { libraryGrowth } from "#server/utils/library-growth"
import { countVerificationTracks } from "../../utils/verified-tracks"

export default defineAuthenticatedEventHandler(async (event) => {
	await requireAuthenticatedUser(event, true, { allowBearer: true, skipOriginCheck: true })

	const [tracks, albums, artists, verification, trackGrowth, albumGrowth, artistGrowth] = await Promise.all([
		Track.countDocuments(),
		Album.countDocuments(),
		Artist.countDocuments(),
		countVerificationTracks(["awaiting", "verified", "minor-changes", "declined"]),
		libraryGrowth(Track),
		libraryGrowth(Album),
		libraryGrowth(Artist),
	])

	return {
		tracks,
		albums,
		artists,
		verification,
		growth: { tracks: trackGrowth, albums: albumGrowth, artists: artistGrowth },
	}
})
