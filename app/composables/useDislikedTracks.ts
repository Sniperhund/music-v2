import { cfetch } from "@/utils/cfetch"
import { clearRequestCache } from "@/utils/requestCache"

/** "Not for me": tracks the station never picks. */
export const useDislikedTracks = () => {
	const toast = useToast()
	const { removeFromStation } = usePlayer()
	const { data } = useApiFetch<string[]>("/user/disliked-tracks", { key: "disliked-tracks" })

	const isDisliked = (trackId: string | undefined) => Boolean(trackId && data.value?.includes(trackId))

	const toggleDisliked = async (trackId: string) => {
		const wasDisliked = isDisliked(trackId)
		try {
			await cfetch("/user/disliked-tracks", {
				method: wasDisliked ? "DELETE" : "PUT",
				params: { id: trackId },
			})
		} catch {
			toast.show("Could not update station feedback", "error")
			return
		}
		clearRequestCache()
		const others = (data.value ?? []).filter((id) => id !== trackId)
		data.value = wasDisliked ? others : [...others, trackId]
		toast.show(wasDisliked ? "Can be picked for your station again" : "Won't be picked for your station", "success")
		if (!wasDisliked) await removeFromStation(trackId)
	}

	return { isDisliked, toggleDisliked }
}
