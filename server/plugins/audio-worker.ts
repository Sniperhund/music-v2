import { audioWorkerEnabled, stopAudioWorker, superviseAudioWorker } from "#server/utils/audio/supervisor"

const CHECK_MS = 60_000
// Lets the server start serving before any analysis begins.
const START_DELAY_MS = 20_000

export default defineNitroPlugin((nitroApp) => {
	if (!audioWorkerEnabled()) return
	const check = () => void superviseAudioWorker().catch((error) => console.error("Audio worker check failed", error))
	const first = setTimeout(check, START_DELAY_MS)
	const timer = setInterval(check, CHECK_MS)
	first.unref()
	timer.unref()
	nitroApp.hooks.hook("close", () => {
		clearTimeout(first)
		clearInterval(timer)
		stopAudioWorker()
	})
})
