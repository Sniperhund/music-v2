import { cfetch } from "@/utils/cfetch"
import { clearRequestCache } from "@/utils/requestCache"
import type { DropdownMenuItem } from "~/ui/DropdownMenu.vue"

type Feedback = "liked" | "disliked"

/** "Like" and "Not for me": what the station favours and what it never picks. */
export const useTrackFeedback = () => {
	const toast = useToast()
	const { removeFromStation, refreshStation } = usePlayer()
	const lists = {
		liked: useApiFetch<string[]>("/user/liked-tracks", { key: "liked-tracks" }).data,
		disliked: useApiFetch<string[]>("/user/disliked-tracks", { key: "disliked-tracks" }).data,
	}

	const has = (feedback: Feedback, trackId: string | undefined) =>
		Boolean(trackId && lists[feedback].value?.includes(trackId))

	const set = (feedback: Feedback, trackId: string, marked: boolean) => {
		const others = (lists[feedback].value ?? []).filter((id) => id !== trackId)
		lists[feedback].value = marked ? [...others, trackId] : others
	}

	// `thanks` replaces the usual confirmation.
	const toggle = async (feedback: Feedback, trackId: string, thanks?: string) => {
		const marked = !has(feedback, trackId)
		try {
			await cfetch(`/user/${feedback}-tracks`, {
				method: marked ? "PUT" : "DELETE",
				params: { id: trackId },
			})
		} catch {
			toast.show("Could not update station feedback", "error")
			return
		}
		clearRequestCache()
		set(feedback, trackId, marked)
		// The server takes back the opposite mark.
		if (marked) set(feedback === "liked" ? "disliked" : "liked", trackId, false)

		if (feedback === "liked") {
			toast.show(thanks ?? (marked ? "Liked" : "Like removed"), "success")
			refreshStation()
		} else {
			toast.show(thanks ?? (marked ? "Won't be picked for your station" : "Can be picked for your station again"), "success")
			if (marked) await removeFromStation(trackId)
			else refreshStation()
		}
	}

	const feedbackMenuItems = (trackId: string | undefined): DropdownMenuItem[] => [
		{
			label: has("liked", trackId) ? "Undo like" : "Like",
			icon: has("liked", trackId) ? "lucide:undo-2" : "lucide:thumbs-up",
			onSelect() {
				if (trackId) void toggle("liked", trackId)
			},
		},
		{
			label: has("disliked", trackId) ? "Undo not for me" : "Not for me",
			icon: has("disliked", trackId) ? "lucide:undo-2" : "lucide:thumbs-down",
			onSelect() {
				if (trackId) void toggle("disliked", trackId)
			},
		},
	]

	return { has, toggle, feedbackMenuItems }
}
