import type { ListenContext, PlaySource, RECOMMENDATION_EVENTS } from "#shared/utils/activity"

// Smart TVs and streaming sticks name themselves in the user agent.
const TV_USER_AGENT = /\bTV\b|SmartTV|GoogleTV|AppleTV|HbbTV|Tizen|Web0S|NetCast|VIDAA|BRAVIA|CrKey|\bAFT[A-Z]/i

const deviceType = (userAgent: string): ListenContext["device"] => {
	// Checked first, as some TV browsers also call themselves mobile.
	if (TV_USER_AGENT.test(userAgent)) return "tv"
	return /Mobi/i.test(userAgent) ? "phone" : "desktop"
}

export const deviceContext = (): ListenContext => ({
	utcOffsetMinutes: -new Date().getTimezoneOffset(),
	device: deviceType(navigator.userAgent),
})

/** Records activity in the background; a failure never interrupts the user. */
export const postActivity = (activity: ListenContext & { type: string } & Record<string, unknown>) => {
	return $fetch("/api/user/activity", {
		method: "POST",
		body: { ...deviceContext(), ...activity },
		keepalive: true,
	}).catch(() => {})
}

type RecommendationEvent = (typeof RECOMMENDATION_EVENTS)[number]

export const postRecommendationEvent = (id: string, event: RecommendationEvent, sessionId?: string) => {
	void $fetch(`/api/user/recommendations/${id}`, { method: "POST", body: { event, sessionId }, keepalive: true })
		.catch(() => {})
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
