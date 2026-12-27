export const plural = (count: number, word: string) => `${count.toLocaleString("en")} ${word}${count === 1 ? "" : "s"}`

/** A listening time such as "6 h 20 min". */
export const formatDuration = (seconds: number) => {
	const minutes = Math.round(seconds / 60)
	if (minutes < 60) return `${minutes} min`
	const hours = `${Math.floor(minutes / 60).toLocaleString("en")} h`
	return minutes % 60 ? `${hours} ${minutes % 60} min` : hours
}
