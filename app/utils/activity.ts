import type { ListenContext, PlaySource } from "#shared/utils/activity"

export const deviceContext = (): ListenContext => ({
	utcOffsetMinutes: -new Date().getTimezoneOffset(),
	device: /Mobi/i.test(navigator.userAgent) ? "phone" : "desktop",
})

/** Records activity in the background; a failure never interrupts the user. */
export const postActivity = (activity: ListenContext & { type: string } & Record<string, unknown>) => {
	return $fetch("/api/user/activity", {
		method: "POST",
		body: { ...deviceContext(), ...activity },
		keepalive: true,
	}).catch(() => {})
}

/** Where playback started from, judged by the page the user was on. */
export const sourceFromPath = (path: string): PlaySource => {
	const [section, first, second] = path.split("/").filter(Boolean)
	if (section === "album" && first) return { type: "album", id: first }
	if (section === "artist" && first) return { type: "artist", id: first }
	if (section === "library" && first === "playlists" && second) return { type: "playlist", id: second }
	if (section === "library") return { type: "library" }
	if (section === "replay" && first) return { type: "replay", id: first }
	if (section === "search") return { type: "search" }
	if (section === "recently-played") return { type: "recently-played" }
	return { type: "other" }
}
