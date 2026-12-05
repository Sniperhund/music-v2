export const usePlayerTimeDisplay = () => {
	const showRemaining = useState("player-time-show-remaining", () => false)

	const toggle = () => {
		showRemaining.value = !showRemaining.value
	}

	const format = (seconds: number) => {
		const absoluteSeconds = Math.floor(Math.abs(seconds))
		const minutes = Math.floor(absoluteSeconds / 60)
		const remainingSeconds = String(absoluteSeconds % 60).padStart(2, "0")
		const sign = seconds < 0 ? "-" : ""

		return `${sign}${minutes}:${remainingSeconds}`
	}

	return { showRemaining, toggle, format }
}
