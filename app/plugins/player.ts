import { Howl, Howler } from "howler"
import { shapeBeatPulse } from "~/utils/beat"
import { applyEqualizer } from "~/utils/equalizer"
import { activeEqBands } from "#shared/utils/settings"
import { HEARD_FULLY_SHARE, type ListenContext, type PlaySource } from "#shared/utils/activity"
import { coveredSeconds, createMeter, MAX_INTERVALS, MAX_REPEATS, measure, type Interval, type Meter } from "#shared/utils/coverage"
import { deviceContext, postActivity, postRecommendationEvent, sourceFromPath } from "~/utils/activity"

export default defineNuxtPlugin((nuxtApp) => {
	const mediaBaseUrl = useRuntimeConfig().public.mediaBaseUrl
	const { fullscreen, open: openFullscreen, close: closeFullscreen } = useFullscreen()
	const { data: user } = useApiFetch<{ role?: string }>("/user")
	const trackVerificationEnabled = useState<boolean>("player:track-verification-enabled", () => true)
	const TRACK_VERIFICATION_STORAGE_KEY = "music-v2-track-verification-enabled"
	if (import.meta.client) {
		trackVerificationEnabled.value = window.localStorage.getItem(TRACK_VERIFICATION_STORAGE_KEY) !== "false"
		watch(trackVerificationEnabled, (enabled) => {
			window.localStorage.setItem(TRACK_VERIFICATION_STORAGE_KEY, String(enabled))
		})
	}
	const fullscreenLyricsReviewTrack = useState<Track | null>("player:fullscreen-lyrics-review-track", () => null)
	const verificationQueueTrackIds = useState<string[]>("player:verification-queue-track-ids", () => [])
	const clearFullscreenLyricsReview = () => {
		fullscreenLyricsReviewTrack.value = null
	}
	let repeatEndedTrackAfterLyricsReview = false
	if (import.meta.client) {
		const howlerInternal = Howler as unknown as {
			_obtainHtml5Audio: () => HTMLAudioElement
			_musicV2CorsEnabled?: boolean
		}
		if (!howlerInternal._musicV2CorsEnabled) {
			const obtainHtml5Audio = howlerInternal._obtainHtml5Audio
			howlerInternal._obtainHtml5Audio = function () {
				const audio = obtainHtml5Audio.call(Howler)
				audio.crossOrigin = "anonymous"
				return audio
			}
			howlerInternal._musicV2CorsEnabled = true
		}
	}
	const VOLUME_STORAGE_KEY = "music-v2-player-volume"
	const HANDOFF_SYNC_INTERVAL_MS = 15_000
	const HANDOFF_ENABLED = !import.meta.dev
	// How long choosing the next station song waits for the last listen to be saved.
	const STATION_REPORT_TIMEOUT_MS = 3000
	const STATION_HISTORY_LIMIT = 100
	const DEFAULT_VOLUME = 0.5
	const DEBUG_BEAT_ANALYSIS = false
	const BASS_DRUM_PULSE_MULTIPLIER = 0.9
	const DRUM_PULSE_MULTIPLIER = 0.7
	const BEAT_ANALYSIS_FRAME_INTERVAL = 1000 / 30

	const sound = ref<Howl | null>(null)

	const { settings: userSettings, loaded: userSettingsLoaded, refresh: refreshUserSettings } = useUserSettings()
	const updateEqualizer = () => {
		if (!import.meta.client) return
		const mediaElement = (sound.value as HowlWithMediaNode | null)?._sounds?.[0]?._node
		applyEqualizer(mediaElement, userSettings.value.equalizerEnabled, activeEqBands(userSettings.value))
	}
	watch(userSettings, updateEqualizer)
	const queue = ref<Track[]>([])
	const prevQueue = ref<Track[]>([])
	const currentQueue = ref<Track[]>([])
	const currentSong = ref<Track | null>(null)
	const repeat = ref(false)
	const repeatOnce = ref(false)
	const stationActive = ref(false)
	// Bumped whenever the queue is replaced, so late station responses are dropped.
	let stationGeneration = 0
	let stationRequest: Promise<void> | null = null
	// New data arrived while the next song was already being chosen.
	let stationOutdated = false
	// The upcoming song the station chose, as opposed to ones the user queued.
	const stationPick = shallowRef<Track | null>(null)
	let stationStarting = false
	const isPlaying = ref(false)
	const beatEnergy = ref(0)
	const storedVolume = ref(DEFAULT_VOLUME)
	type HowlWithMediaNode = Howl & {
		_sounds?: Array<{ _node?: HTMLMediaElement }>
	}
	let analysisContext: AudioContext | null = null
	let analysisSource: MediaStreamAudioSourceNode | null = null
	let analysisNode: AnalyserNode | null = null
	let analysisFrame = 0
	let isAnalyzing = false

	const clampVolume = (value: number) => Math.min(1, Math.max(0, value))

	const readStoredVolume = () => {
		if (!import.meta.client) return DEFAULT_VOLUME

		const rawVolume = window.localStorage.getItem(VOLUME_STORAGE_KEY)
		if (rawVolume === null) return DEFAULT_VOLUME

		const parsedVolume = Number(rawVolume)
		if (Number.isNaN(parsedVolume)) return DEFAULT_VOLUME

		return clampVolume(parsedVolume)
	}

	if (import.meta.client) {
		storedVolume.value = readStoredVolume()

		watch(storedVolume, (value) => {
			window.localStorage.setItem(VOLUME_STORAGE_KEY, String(value))
		})
	}

	const tick = ref(0)

	const secondsPlayed = computed<number>({
		get() {
			tick.value
			return (sound.value?.seek() as number) || 0
		},
		set(value: number) {
			sound.value?.seek(value)
		},
	})
	const refreshPosition = () => {
		tick.value++
	}
	const volume = computed<number>({
		get() {
			tick.value
			return storedVolume.value
		},
		set(value) {
			const nextVolume = clampVolume(value)
			storedVolume.value = nextVolume
			sound.value?.volume(nextVolume)
		},
	})
	const duration = ref(0)
	let lastPositionUpdate = 0
	let trackingTimer: number | null = null
	let recentlyPlayedSound: Howl | null = null
	// One play of one Howl, reported as a counted play or, if too short, as a skip.
	interface Listen {
		sound: Howl
		track: Track
		sessionId: string
		// Set when this listen is of a station pick.
		recommendationId?: string
		context: ListenContext
		startedAt: Date | null
		// Time heard and which parts of the song.
		meter: Meter
		completed: boolean
		ended: boolean
		saved: boolean
		ratingChecked: boolean
		sending: boolean
		lastAttemptAt: number
		// Sends are chained, so a later state is never overtaken by an earlier one.
		requests: Promise<unknown>
	}
	let listen: Listen | null = null
	type HandedOverListen = Pick<ListenContext, "source" | "intent"> & {
		sessionId: string
		trackId: string
		seconds: number
		heard?: Interval[]
		startedAt: string
		recommendationId?: string
	}
	// A listen begun on another device, waiting for its Howl.
	let handedOverListen: HandedOverListen | null = null
	// How the next Howl to be created was started.
	let pendingIntent: ListenContext["intent"] = "direct"
	// Settles once the last listen that ended has been saved.
	let reported: Promise<unknown> = Promise.resolve()
	let shuffled = false
	const trackSources = new WeakMap<Track, PlaySource>()
	const router = useRouter()
	// Station picks not yet played. A song's entry goes once its listen begins, so replays are ordinary plays.
	const recommendations = new WeakMap<Track, string>()
	let mediaSessionSongId: string | null = null
	let handoffSyncTimer: number | null = null
	let handoffSaveInFlight = false
	let handoffSavePending = false
	let handoffLastSavedAt = 0
	let handoffRestorePending = false
	let handoffRestoreAttempted = false

	const consumePlaybackHandoff = async () => {
		if (!HANDOFF_ENABLED) return
		try {
			await $fetch("/api/user/playback-handoff", { method: "DELETE" })
			handoffRestorePending = false
		} catch {
			// Keep the restored state marked as pending if the consume request fails.
		}
	}

	const savePlaybackHandoff = async () => {
		if (!HANDOFF_ENABLED || !import.meta.client || handoffRestorePending || !currentSong.value || !useAuth().authenticated.value) return
		if (handoffSaveInFlight) {
			handoffSavePending = true
			return
		}
		handoffSaveInFlight = true
		try {
			await $fetch("/api/user/playback-handoff", {
				method: "PUT",
				body: {
					currentTrackId: currentSong.value._id,
					position: secondsPlayed.value,
					queueTrackIds: currentQueue.value.map((track) => track._id),
					remainingTrackIds: queue.value.map((track) => track._id),
					historyTrackIds: prevQueue.value.map((track) => track._id),
					repeat: repeat.value,
					repeatOnce: repeatOnce.value,
					wasPlaying: isPlaying.value,
					station: stationActive.value,
					listen: listen?.startedAt && !listen.ended && listen.track._id === currentSong.value._id
						? {
								...listen.context,
								sessionId: listen.sessionId,
								trackId: listen.track._id,
								seconds: listen.meter.seconds,
								heard: listen.meter.heard.slice(0, MAX_INTERVALS),
								startedAt: listen.startedAt.toISOString(),
								recommendationId: listen.recommendationId,
							}
						: undefined,
					pick: stationPick.value && recommendations.has(toRaw(stationPick.value))
						? { trackId: stationPick.value._id, recommendationId: recommendations.get(toRaw(stationPick.value)) }
						: undefined,
				},
			})
			handoffLastSavedAt = Date.now()
		} catch {
			// Playback continues if the handoff endpoint is temporarily unavailable.
		} finally {
			handoffSaveInFlight = false
			if (handoffSavePending) {
				handoffSavePending = false
				void savePlaybackHandoff()
			}
		}
	}

	const stopBeatAnalysis = (reason = "stopped") => {
		if (isAnalyzing && DEBUG_BEAT_ANALYSIS)
			console.info(`[beat analyzer] stopped: ${reason}`)
		isAnalyzing = false
		if (analysisFrame) cancelAnimationFrame(analysisFrame)
		analysisFrame = 0
		analysisSource?.disconnect()
		analysisSource = null
		analysisNode = null
		beatEnergy.value = 0
	}

	const startBeatAnalysis = (howl: Howl) => {
		stopBeatAnalysis("restarted")
		const mediaElement = (howl as HowlWithMediaNode)._sounds?.[0]?._node
		if (!mediaElement) {
			if (DEBUG_BEAT_ANALYSIS)
				console.warn(
					"[beat analyzer] failed: Howler media element unavailable",
				)
			return
		}

		const elementWithCapture = mediaElement as HTMLMediaElement & {
			captureStream?: () => MediaStream
			mozCaptureStream?: () => MediaStream
			webkitCaptureStream?: () => MediaStream
		}
		const capture =
			elementWithCapture.captureStream ??
			elementWithCapture.mozCaptureStream ??
			elementWithCapture.webkitCaptureStream
		if (!capture) {
			if (DEBUG_BEAT_ANALYSIS)
				console.warn(
					"[beat analyzer] failed: media capture unsupported",
				)
			return
		}

		try {
			const stream = capture.call(mediaElement)
			if (stream.getAudioTracks().length === 0) {
				if (DEBUG_BEAT_ANALYSIS)
					console.warn(
						"[beat analyzer] failed: capture has no audio tracks",
					)
				return
			}
			analysisContext ??= new AudioContext()
			if (analysisContext.state === "suspended")
				void analysisContext.resume().catch(() => {})
			analysisNode = analysisContext.createAnalyser()
			analysisNode.fftSize = 2048
			analysisNode.smoothingTimeConstant = 0.05
			analysisSource = analysisContext.createMediaStreamSource(stream)
			analysisSource.connect(analysisNode)

			const samples = new Uint8Array(analysisNode.frequencyBinCount)
			let previousBass: number | null = null
			let previousBassDrum: number | null = null
			let previousDrumBody: number | null = null
			let previousCymbals: number | null = null
			let bassRiseAverage = 0.01
			let bassRiseVariance = 0.0004
			let bassDrumRiseAverage = 0.002
			let bassDrumRiseVariance = 0.0001
			let drumRiseAverage = 0.01
			let drumRiseVariance = 0.0004
			let pulse = 0
			let pulseTarget = 0
			let lastPulseUpdateAt: number | null = null
			let lastAnalysisAt: number | null = null
			let lastBassHitAt = 0
			let lastDrumHitAt = 0
			let lastBassDrumHitAt = 0
			let bassCooldown = 80
			let drumCooldown = 240
			let bassDrumCooldown = 240
			let lastPulseLogAt = 0
			let lastLevelLogAt = 0
			const sample = (frameTime: number) => {
				if (!analysisNode) return
				if (
					lastAnalysisAt !== null &&
					frameTime - lastAnalysisAt < BEAT_ANALYSIS_FRAME_INTERVAL
				) {
					analysisFrame = requestAnimationFrame(sample)
					return
				}
				lastAnalysisAt = frameTime
				analysisNode.getByteFrequencyData(samples)
				const sampleRate = analysisContext!.sampleRate
				const bandEnergy = (lowHz: number, highHz: number) => {
					const firstBin = Math.max(
						1,
						Math.floor((lowHz * 2048) / sampleRate),
					)
					const lastBin = Math.min(
						samples.length - 1,
						Math.ceil((highHz * 2048) / sampleRate),
					)
					let energy = 0
					for (let bin = firstBin; bin <= lastBin; bin++)
						energy += samples[bin] ?? 0
					return energy / Math.max(1, lastBin - firstBin + 1) / 255
				}
				const bass = bandEnergy(45, 130)
				const bassDrum = bandEnergy(35, 250)
				const drumBody = bandEnergy(130, 1200)
				const cymbals = bandEnergy(2500, 8000)
				if (previousBass === null) previousBass = bass
				if (previousBassDrum === null) previousBassDrum = bassDrum
				if (previousDrumBody === null) previousDrumBody = drumBody
				if (previousCymbals === null) previousCymbals = cymbals
				const bassRise = Math.max(0, bass - previousBass)
				const bassDrumRise = Math.max(0, bassDrum - previousBassDrum)
				const bodyRise = Math.max(0, drumBody - previousDrumBody)
				const cymbalRise = Math.max(0, cymbals - previousCymbals)
				const drumRise = Math.max(0, Math.max(bodyRise, cymbalRise))
				previousBass = previousBass * 0.985 + bass * 0.015
				previousBassDrum = previousBassDrum * 0.85 + bassDrum * 0.15
				previousDrumBody = previousDrumBody * 0.9 + drumBody * 0.1
				previousCymbals = previousCymbals * 0.9 + cymbals * 0.1
				const bassRiseDeviation = Math.sqrt(bassRiseVariance)
				const bassDrumRiseDeviation = Math.sqrt(bassDrumRiseVariance)
				const drumRiseDeviation = Math.sqrt(drumRiseVariance)
				const bassThreshold = Math.min(
					0.16,
					Math.max(0.065, bassRiseAverage + bassRiseDeviation * 3),
				)
				const drumThreshold = Math.min(
					0.07,
					Math.max(0.009, drumRiseAverage + drumRiseDeviation * 1.25),
				)
				const bassDrumThreshold = Math.min(
					0.04,
					Math.max(
						0.003,
						bassDrumRiseAverage + bassDrumRiseDeviation * 0.8,
					),
				)
				const bassAttack = Math.max(0, bassRise - bassThreshold)
				const bassDrumAttack = Math.max(
					0,
					bassDrumRise - bassDrumThreshold,
				)
				const drumAttack = Math.max(0, drumRise - drumThreshold)
				const now = performance.now()
				const isBassHit =
					bassRise >= bassThreshold &&
					now - lastBassHitAt > bassCooldown
				const isBassDrumHit =
					bassDrumRise >= bassDrumThreshold &&
					now - lastBassDrumHitAt > bassDrumCooldown &&
					now - lastBassHitAt > bassCooldown
				const isOtherDrumHit =
					Math.max(bodyRise, cymbalRise) >= drumThreshold &&
					now - lastDrumHitAt > drumCooldown &&
					now - lastBassHitAt > bassCooldown
				const isDrumHit = isBassDrumHit || isOtherDrumHit
				const bassDelta = bassRise - bassRiseAverage
				bassRiseAverage += bassDelta * 0.01
				bassRiseVariance +=
					(bassDelta * bassDelta - bassRiseVariance) * 0.01
				const bassDrumDelta = bassDrumRise - bassDrumRiseAverage
				bassDrumRiseAverage += bassDrumDelta * 0.01
				bassDrumRiseVariance +=
					(bassDrumDelta * bassDrumDelta - bassDrumRiseVariance) *
					0.01
				const drumDelta = drumRise - drumRiseAverage
				drumRiseAverage += drumDelta * 0.01
				drumRiseVariance +=
					(drumDelta * drumDelta - drumRiseVariance) * 0.01
				if (isBassHit || isDrumHit) {
					const bassStrength = isBassHit
						? Math.min(0.38, (0.1 + bassAttack * 2.5) * 1.1)
						: 0
					const bassDrumStrength = isBassDrumHit
						? Math.min(0.4, 0.16 + bassDrumAttack * 5) *
							BASS_DRUM_PULSE_MULTIPLIER
						: 0
					const otherDrumStrength = isOtherDrumHit
						? Math.min(0.4, 0.13 + drumAttack * 4) *
							DRUM_PULSE_MULTIPLIER
						: 0
					const drumStrength = Math.max(
						bassDrumStrength,
						otherDrumStrength,
					)
					const hitStrength = Math.min(
						0.4,
						bassStrength + drumStrength * 0.65,
					)
					pulseTarget = Math.max(pulseTarget, hitStrength)
					if (isBassHit) {
						const bassCooldownScale = Math.min(
							1,
							bassStrength / 0.38,
						)
						const combinedCooldownScale = Math.min(
							1,
							Math.max(bassStrength, drumStrength) / 0.38,
						)
						bassCooldown = 80 + bassCooldownScale * 160
						drumCooldown = 240 + combinedCooldownScale * 160
						bassDrumCooldown = 240 + bassCooldownScale * 160
					} else {
						if (isBassDrumHit) {
							const bassDrumCooldownScale = Math.min(
								1,
								bassDrumStrength / 0.36,
							)
							bassDrumCooldown = 240 + bassDrumCooldownScale * 160
							lastBassDrumHitAt = now
						}
						if (isDrumHit) {
							const drumCooldownScale = Math.min(
								1,
								Math.max(bassDrumStrength, otherDrumStrength) /
									0.36,
							)
							drumCooldown = 240 + drumCooldownScale * 160
							lastDrumHitAt = now
						}
					}
					if (DEBUG_BEAT_ANALYSIS && now - lastPulseLogAt > 1000) {
						lastPulseLogAt = now
						console.log(
							"[fullscreen pulse]",
							`bass=${bassStrength.toFixed(2)}`,
							`bass_drums=${bassDrumStrength.toFixed(2)}`,
							`drums=${otherDrumStrength.toFixed(2)}`,
							`visual=${shapeBeatPulse(hitStrength).toFixed(2)}`,
						)
					}
				}
				const pulseDelta =
					lastPulseUpdateAt === null
						? 1000 / 60
						: Math.min(100, now - lastPulseUpdateAt)
				lastPulseUpdateAt = now
				pulseTarget *= Math.exp(-pulseDelta / 260)
				const pulseSmoothing =
					1 - Math.exp(-pulseDelta / (pulseTarget > pulse ? 90 : 150))
				pulse += (pulseTarget - pulse) * pulseSmoothing
				const nextBeatEnergy =
					Math.round(Math.min(1, pulse) * 100) / 100
				if (nextBeatEnergy !== beatEnergy.value)
					beatEnergy.value = nextBeatEnergy
				if (DEBUG_BEAT_ANALYSIS && now - lastLevelLogAt > 5000) {
					lastLevelLogAt = now
					console.info(
						"[pulse levels]",
						`bass=${bass.toFixed(3)}`,
						`bass_drums=${bassDrum.toFixed(3)}`,
						`drums=${Math.max(drumBody, cymbals).toFixed(3)}`,
						`bassRise=${bassRise.toFixed(3)}`,
						`bassDrumRise=${bassDrumRise.toFixed(3)}`,
						`drumRise=${drumRise.toFixed(3)}`,
						`pulse=${beatEnergy.value.toFixed(2)}`,
					)
				}
				if (isBassHit) {
					lastBassHitAt = now
					lastDrumHitAt = now
					lastBassDrumHitAt = now
				}
				analysisFrame = requestAnimationFrame(sample)
			}
			analysisFrame = requestAnimationFrame(sample)
			isAnalyzing = true
			if (DEBUG_BEAT_ANALYSIS)
				console.info("[beat analyzer] analysis started")
		} catch (error) {
			stopBeatAnalysis()
			if (DEBUG_BEAT_ANALYSIS)
				console.warn(
					"[beat analyzer] failed while setting up audio capture",
					error,
				)
		}
	}

	const syncBeatAnalysis = () => {
		if (fullscreen.value && isPlaying.value && sound.value)
			startBeatAnalysis(sound.value)
		else stopBeatAnalysis("fullscreen inactive or playback stopped")
	}
	watch([fullscreen, isPlaying, sound], syncBeatAnalysis)

	// Helpers
	const updateMediaSession = () => {
		if (!import.meta.client) return
		const mediaSession = navigator.mediaSession
		if (!mediaSession) return

		if (!currentSong.value) {
			mediaSession.metadata = null
			mediaSession.playbackState = "none"
			mediaSessionSongId = null
			return
		}

		if (mediaSessionSongId !== currentSong.value._id) {
			mediaSession.metadata = new MediaMetadata({
				title: currentSong.value.name,
				artist: currentSong.value.artists[0]?.name,
				album: currentSong.value.album.name,
				artwork: [
					{
						src: GET_FILE(
							currentSong.value.album.file,
							mediaBaseUrl,
						),
						sizes: "512x512",
					},
				],
			})
			mediaSessionSongId = currentSong.value._id
		}

		if (duration.value > 0) {
			try {
				mediaSession.setPositionState({
					duration: duration.value,
					position: Math.min(secondsPlayed.value, duration.value),
				})
			} catch {
				// Position state can be unavailable while media metadata is loading.
			}
		}
	}

	const registerMediaSessionActions = () => {
		if (!import.meta.client || !navigator.mediaSession) return

		const actions: MediaSessionAction[] = [
			"play",
			"pause",
			"nexttrack",
			"previoustrack",
			"seekto",
			"seekbackward",
			"seekforward",
		]

		for (const action of actions) {
			try {
				navigator.mediaSession.setActionHandler(action, (event) => {
					switch (action) {
						case "play":
							void play()
							break
						case "pause":
							pause()
							break
						case "nexttrack":
							void next()
							break
						case "previoustrack":
							void prev()
							break
						case "seekto":
							if (event.seekTime !== undefined)
								secondsPlayed.value = event.seekTime
							updateMediaSession()
							break
						case "seekbackward":
							secondsPlayed.value = Math.max(
								0,
								secondsPlayed.value - (event.seekOffset ?? 10),
							)
							updateMediaSession()
							break
						case "seekforward":
							secondsPlayed.value = Math.min(
								duration.value,
								secondsPlayed.value + (event.seekOffset ?? 10),
							)
							updateMediaSession()
					}
				})
			} catch {
				// Browsers may support Media Session without supporting every action.
			}
		}
	}

	const saveRecentlyPlayedAlbum = () => {
		const currentSound = sound.value
		const currentTrack = currentSong.value
		if (
			!currentSound ||
			!currentTrack ||
			!useAuth().authenticated.value ||
			recentlyPlayedSound === currentSound
		) return

		const trackDuration = currentSound.duration()
		const position = currentSound.seek() as number
		if (!trackDuration || position / trackDuration <= 0.3) return

		recentlyPlayedSound = currentSound
		void $fetch("/api/user/recently-played", {
			method: "POST",
			body: { albumId: currentTrack.album._id },
		}).catch(() => {
			if (recentlyPlayedSound === currentSound) recentlyPlayedSound = null
		})
	}

	const setSource = (track: Track, source: PlaySource) => {
		trackSources.set(toRaw(track), source)
	}
	const routeSource = () => sourceFromPath(router.currentRoute.value.path)

	const beginListen = (howl: Howl, track: Track) => {
		if (!import.meta.client) return
		const resumed = handedOverListen?.trackId === track._id ? handedOverListen : null
		handedOverListen = null
		const recommendationId = resumed?.recommendationId ?? recommendations.get(toRaw(track))
		recommendations.delete(toRaw(track))
		listen = {
			sound: howl,
			track,
			sessionId: resumed?.sessionId ?? crypto.randomUUID(),
			recommendationId,
			context: {
				...deviceContext(),
				source: resumed?.source ?? trackSources.get(toRaw(track)),
				intent: resumed ? resumed.intent : pendingIntent,
			},
			startedAt: resumed ? new Date(resumed.startedAt) : null,
			meter: createMeter(resumed?.seconds, resumed?.heard),
			completed: false,
			ended: false,
			saved: false,
			ratingChecked: false,
			sending: false,
			lastAttemptAt: 0,
			requests: Promise.resolve(),
		}
	}

	const mediaNode = (howl: Howl) => (howl as HowlWithMediaNode)._sounds?.[0]?._node as HTMLMediaElement | undefined

	const accumulateListen = (current: Listen) => {
		const node = mediaNode(current.sound)
		// Mid-seek the position is already the new one.
		if (node?.seeking) return
		measure(current.meter, node ? node.currentTime : current.sound.seek() as number, performance.now(), node?.playbackRate)
	}

	// The audio element reports its own progress even when a hidden tab's timers are slowed down.
	// Howler reuses elements, so each is wired once and speaks for whichever listen owns it.
	const watchedNodes = new WeakSet<HTMLMediaElement>()
	const watchPlayback = (howl: Howl) => {
		const node = mediaNode(howl)
		if (!node || watchedNodes.has(node)) return
		watchedNodes.add(node)
		const owned = () => (listen && mediaNode(listen.sound) === node ? listen : null)
		node.addEventListener("timeupdate", () => {
			if (owned()) trackListeningProgress()
		})
		// Nothing between here and where playback resumes was heard.
		node.addEventListener("seeking", () => {
			const current = owned()
			if (current) current.meter.anchor = null
		})
		node.addEventListener("seeked", () => {
			const current = owned()
			if (current?.startedAt) accumulateListen(current)
		})
	}

	// Goes up as each song is first counted, so open summaries can refresh.
	const countedPlays = ref(0)

	const listenDuration = (current: Listen) => current.sound.duration() || current.track.durationInSeconds

	const countsAsPlay = (current: Listen) => {
		if (current.saved) return true
		if (current.completed) return current.meter.seconds > 0
		return current.meter.seconds >= Math.min(30, listenDuration(current) * 0.3) + 1
	}

	const sendListen = (current: Listen, endReason?: ListenContext["endReason"], immediately = false) => {
		if (!useAuth().authenticated.value || !current.startedAt) return
		const body = {
			...current.context,
			sessionId: current.sessionId,
			trackId: current.track._id,
			recommendationId: current.recommendationId,
			startedAt: current.startedAt.toISOString(),
			listenedSeconds: Math.min(current.meter.seconds, listenDuration(current) * MAX_REPEATS),
			coveredSeconds: Math.min(coveredSeconds(current.meter.heard), listenDuration(current)),
			completed: current.completed,
			endReason,
			shuffle: shuffled,
			repeat: repeat.value || repeatOnce.value,
		}
		const post = () => {
			current.sending = true
			current.lastAttemptAt = Date.now()
			return $fetch("/api/user/playback-events", { method: "POST", body, keepalive: true })
				.then(() => {
					if (!current.saved) countedPlays.value++
					current.saved = true
				})
				.catch(() => {
					// Listening continues if the analytics endpoint is temporarily unavailable.
				})
				.finally(() => {
					current.sending = false
				})
		}
		current.requests = immediately ? post() : current.requests.then(post)
	}

	// The song the user is being asked about: the previous one, while the next plays.
	const ratingPrompt = shallowRef<Track | null>(null)
	let endedListens = 0
	// The server decides whether it is time to ask.
	const maybeAskAbout = async (current: Listen) => {
		if (current.ratingChecked || !useAuth().authenticated.value) return
		if (coveredSeconds(current.meter.heard) < listenDuration(current) * HEARD_FULLY_SHARE) return
		current.ratingChecked = true
		const endedWhenAsked = endedListens
		try {
			const { ask } = await $fetch<{ ask: boolean }>("/api/user/rating-prompt", {
				method: "POST",
				params: { id: current.track._id, sessionId: current.sessionId },
			})
			// Too late once another song has been left behind.
			if (ask && endedListens === endedWhenAsked) ratingPrompt.value = current.track
		} catch {
			// Not being asked is no loss.
		}
	}

	const trackListeningProgress = () => {
		const current = listen
		if (!current || current.sound !== toRaw(sound.value) || !current.sound.playing()) return
		if (!current.startedAt) {
			current.startedAt = new Date()
			current.meter.anchor = null
			accumulateListen(current)
			if (current.recommendationId) postRecommendationEvent(current.recommendationId, "started", current.sessionId)
			return
		}
		// Repeat once replays the same Howl after it ended.
		current.ended = false
		accumulateListen(current)
		if (current.saved || current.sending || Date.now() - current.lastAttemptAt < 5000) return
		if (countsAsPlay(current)) sendListen(current)
	}

	const flushListen = () => {
		if (!listen || listen.ended || listen.sound !== toRaw(sound.value)) return
		accumulateListen(listen)
		if (countsAsPlay(listen)) sendListen(listen)
	}

	// Call before stopping the Howl, which resets its position.
	const endListen = (reason: NonNullable<ListenContext["endReason"]>, immediately = false) => {
		const current = listen
		if (!current || current.ended || current.sound !== toRaw(sound.value)) return
		current.ended = true
		// An unanswered question lasts for one song.
		endedListens++
		ratingPrompt.value = null
		if (current.startedAt) accumulateListen(current)
		// Seeking to the end is not hearing a song.
		if (reason === "finished" && coveredSeconds(current.meter.heard) >= listenDuration(current) * HEARD_FULLY_SHARE) current.completed = true
		// A repeat cut short does not undo that the track was heard to the end.
		const endReason = current.completed ? "finished" : reason
		if (reason === "finished") void maybeAskAbout(current)
		if (countsAsPlay(current)) {
			sendListen(current, endReason, immediately)
			reported = current.requests
			return
		}
		// Loaded but never played, e.g. a restored queue that was replaced.
		if (!current.startedAt && reason !== "skipped") {
			if (current.recommendationId) postRecommendationEvent(current.recommendationId, "discarded")
			return
		}
		// Reaching the end is never a skip, however little was heard.
		if (current.completed || reason === "finished" || !useAuth().authenticated.value) return
		reported = postActivity({
			...current.context,
			type: "skip",
			trackId: current.track._id,
			recommendationId: current.recommendationId,
			sessionId: current.sessionId,
			listenedSeconds: current.meter.seconds,
			endReason,
			shuffle: shuffled,
			repeat: repeat.value || repeatOnce.value,
		})
	}

	if (import.meta.client) {
		window.addEventListener("pagehide", () => {
			const current = listen
			if (!current?.startedAt) return
			endListen("unfinished", true)
			// The page can be restored from the back/forward cache and keep playing.
			current.ended = false
		})
	}

	const startTracking = () => {
		if (trackingTimer !== null) window.clearTimeout(trackingTimer)
		const update = () => {
			tick.value++
			saveRecentlyPlayedAlbum()
			trackListeningProgress()
			const now = Date.now()
			if (now - lastPositionUpdate >= 1000) {
				lastPositionUpdate = now
				updateMediaSession()
			}
			trackingTimer = window.setTimeout(update, 100)
		}

		update()
	}

	const stopTracking = () => {
		if (trackingTimer !== null) window.clearTimeout(trackingTimer)
		trackingTimer = null
	}

	if (import.meta.client && HANDOFF_ENABLED) {
		watch([currentSong, queue, currentQueue, prevQueue, repeat, repeatOnce, isPlaying, stationActive], () => {
			if (!handoffRestorePending) void savePlaybackHandoff()
		}, { deep: true })
			handoffSyncTimer = window.setInterval(() => {
				if (isPlaying.value && Date.now() - handoffLastSavedAt >= HANDOFF_SYNC_INTERVAL_MS)
					void savePlaybackHandoff()
			}, HANDOFF_SYNC_INTERVAL_MS)
	}

	const createHowl = async (song: Track) => {
		if (!import.meta.client) return
		if (!song) throw new Error("Song not provided")

		const newSound = new Howl({
			src: [GET_AUDIO_FILE(song.fileDir, mediaBaseUrl)],
			html5: true,
			autoplay: false,
			volume: storedVolume.value,
			onload: () => {
				duration.value = sound.value?.duration() || 0
				sound.value?.volume(storedVolume.value)
				updateMediaSession()
			},
			onend: () => {
				if (currentSong.value?._id !== song._id) return
				const endedTrack = song
				const isAdminVerificationQueueTrack = verificationQueueTrackIds.value.includes(song._id)
				const hasLyrics = song.verification?.lyrics !== "instrumental" && Boolean(song.lyrics)
				const isFullyReviewed = song.verification?.song === "approved" &&
					(!hasLyrics || song.verification?.lyrics === "approved")
				const shouldReviewLyrics = !isFullyReviewed && (isAdminVerificationQueueTrack || Boolean(
					trackVerificationEnabled.value && user.value?.role === "admin",
				))
				if (shouldReviewLyrics) {
					fullscreenLyricsReviewTrack.value = endedTrack
				}
				endListen("finished")
				stopBeatAnalysis("track ended")
				if (
					queue.value.length === 0 &&
					!repeat.value &&
					!repeatOnce.value &&
					!stationActive.value &&
					!shouldReviewLyrics
				)
					void closeFullscreen()
				if (shouldReviewLyrics) {
					repeatEndedTrackAfterLyricsReview = repeatOnce.value
					isPlaying.value = false
					stopTracking()
					updateMediaSession()
					return
				}
				if (repeatOnce.value && sound.value === newSound) {
					repeatOnce.value = false
					newSound.seek(0)
					newSound.play()
				} else {
					void next(true, "autoplay")
				}
				stopTracking()
			},
			onstop: () => {
				stopBeatAnalysis("playback stopped")
				isPlaying.value = false
				stopTracking()
				if (navigator.mediaSession)
					navigator.mediaSession.playbackState = "none"
			},
			onplay: () => {
				watchPlayback(newSound)
				isPlaying.value = true
				// The settings request made before sign-in fails, so retry here.
				if (!userSettingsLoaded.value) void refreshUserSettings()
				updateEqualizer()
				startTracking()
				if (navigator.mediaSession)
					navigator.mediaSession.playbackState = "playing"
				if (handoffRestorePending) void consumePlaybackHandoff()
			},
			onpause: () => {
				flushListen()
				stopBeatAnalysis("paused")
				isPlaying.value = false
				stopTracking()
				if (navigator.mediaSession)
					navigator.mediaSession.playbackState = "paused"
			},
			onseek: () => {
				if (listen?.sound !== newSound) return
				// Start measuring again from here.
				listen.meter.anchor = null
				accumulateListen(listen)
			},
		})

		sound.value = newSound
		beginListen(newSound, song)
		return newSound
	}

	// Core actions
	const play = async () => {
		if (!currentSong.value) await next(true, "direct")

		if (!sound.value && currentSong.value) {
			await createHowl(currentSong.value)
		}

		if (sound.value && !sound.value.playing()) {
			sound.value.play()
			isPlaying.value = true
		}

		updateMediaSession()
	}

	const syncPartySnapshot = async (snapshot: {
		currentTrack: Track | null
		queue: Track[]
		position: number
		playing: boolean
		repeat: boolean
		repeatOnce: boolean
		updatedAt: string
	}) => {
		endStation()
		discardPicks(queue.value)
		queue.value = snapshot.queue
		currentQueue.value = snapshot.currentTrack ? [snapshot.currentTrack, ...snapshot.queue] : [...snapshot.queue]
		repeat.value = snapshot.repeat
		repeatOnce.value = snapshot.repeatOnce
		if (currentSong.value?._id !== snapshot.currentTrack?._id) {
			endListen("replaced")
			sound.value?.stop()
			sound.value = null
			currentSong.value = snapshot.currentTrack
			if (!snapshot.currentTrack) {
				isPlaying.value = false
				duration.value = 0
				refreshPosition()
				return
			}
			setSource(snapshot.currentTrack, { type: "party" })
			pendingIntent = "autoplay"
			const syncedSound = await createHowl(snapshot.currentTrack)
			if (!syncedSound) return
			if (syncedSound.state() !== "loaded") {
				await new Promise<void>((resolve, reject) => {
					syncedSound.once("load", () => resolve())
					syncedSound.once("loaderror", (_id, error) => reject(error))
				})
			}
		}
		const syncedSound = sound.value
		if (!syncedSound) return
		const elapsed = snapshot.playing ? Math.max(0, (Date.now() - new Date(snapshot.updatedAt).getTime()) / 1000) : 0
		const targetPosition = Math.min(snapshot.position + elapsed, syncedSound.duration())
		if (Math.abs((syncedSound.seek() as number) - targetPosition) > 1.25) syncedSound.seek(targetPosition)
		refreshPosition()
		if (snapshot.playing && !syncedSound.playing()) syncedSound.play()
		else if (!snapshot.playing && syncedSound.playing()) syncedSound.pause()
		isPlaying.value = snapshot.playing
		updateMediaSession()
	}

	const syncPartyProgress = (progress: {
		position: number
		playing: boolean
		repeat: boolean
		repeatOnce: boolean
		updatedAt: string
	}) => {
		repeat.value = progress.repeat
		repeatOnce.value = progress.repeatOnce
		const syncedSound = sound.value
		if (!syncedSound || syncedSound.state() !== "loaded") return
		const elapsed = progress.playing ? Math.max(0, (Date.now() - new Date(progress.updatedAt).getTime()) / 1000) : 0
		const targetPosition = Math.min(progress.position + elapsed, syncedSound.duration())
		if (Math.abs((syncedSound.seek() as number) - targetPosition) > 0.8) syncedSound.seek(targetPosition)
		refreshPosition()
		if (progress.playing && !syncedSound.playing()) syncedSound.play()
		else if (!progress.playing && syncedSound.playing()) syncedSound.pause()
		isPlaying.value = progress.playing
		updateMediaSession()
	}

	const restorePlaybackHandoff = async () => {
		if (!HANDOFF_ENABLED || handoffRestoreAttempted || !useAuth().authenticated.value || currentSong.value) return
		handoffRestoreAttempted = true
		try {
			const handoff = await $fetch<{
				currentTrackId: string
				position: number
				queueTrackIds: string[]
				remainingTrackIds: string[]
				historyTrackIds: string[]
				repeat: boolean
				repeatOnce: boolean
				wasPlaying: boolean
				station?: boolean
				listen?: HandedOverListen | null
				pick?: { trackId: string; recommendationId: string } | null
			} | null>("/api/user/playback-handoff")
			if (!handoff || currentSong.value) return

			const allIds = [...new Set([
				handoff.currentTrackId,
				...handoff.queueTrackIds,
				...handoff.remainingTrackIds,
				...handoff.historyTrackIds,
			])]
			const tracks = await $fetch<Track[]>("/api/tracks", {
				params: { ids: allIds },
			})
			const tracksById = new Map(tracks.map((track) => [track._id, track]))
			const currentTrack = tracksById.get(handoff.currentTrackId)
			if (!currentTrack) return
			const restoreTracks = (ids: string[]) => ids.flatMap((id) => {
				const track = tracksById.get(id)
				return track ? [track] : []
			})

			handoffRestorePending = true
			currentSong.value = currentTrack
			currentQueue.value = restoreTracks(handoff.queueTrackIds)
			queue.value = restoreTracks(handoff.remainingTrackIds)
			prevQueue.value = restoreTracks(handoff.historyTrackIds)
			repeat.value = handoff.repeat
			repeatOnce.value = handoff.repeatOnce
			stationActive.value = handoff.station === true
			for (const track of tracks) setSource(track, { type: stationActive.value ? "station" : "handoff" })
			setSource(currentTrack, { type: "handoff" })
			if (stationActive.value) stationPick.value = queue.value.at(-1) ?? null
			const pick = stationPick.value
			if (pick && pick._id === handoff.pick?.trackId) recommendations.set(toRaw(pick), handoff.pick.recommendationId)
			handedOverListen = handoff.listen ?? null
			pendingIntent = "autoplay"
			const restoredSound = await createHowl(currentTrack)
			if (!restoredSound) return
			if (restoredSound.state() !== "loaded") {
				await new Promise<void>((resolve, reject) => {
					restoredSound.once("load", () => resolve())
					restoredSound.once("loaderror", (_id, error) => reject(error))
				})
			}
			restoredSound.seek(Math.min(handoff.position, restoredSound.duration()))
			refreshPosition()
			updateMediaSession()

			if (handoff.wasPlaying) {
				restoredSound.play()
			} else {
				await consumePlaybackHandoff()
			}
		} catch {
			// Leave the server handoff available if restoring it fails.
			handoffRestorePending = false
		}
	}

	if (import.meta.client && HANDOFF_ENABLED) {
		watch(useAuth().authenticated, (authenticated) => {
			if (authenticated) void restorePlaybackHandoff()
		}, { immediate: true })
	}

	const pause = () => {
		sound.value?.pause()
		isPlaying.value = false
		updateMediaSession()
		void savePlaybackHandoff()
	}

	const cycleRepeat = () => {
		if (repeatOnce.value) {
			repeatOnce.value = false
			repeat.value = true
		} else if (repeat.value) {
			repeat.value = false
		} else {
			repeatOnce.value = true
		}
	}

	const next = async (autoplay: boolean = true, intent: "direct" | "next" | "autoplay" = "next") => {
		// Skipping faster than the station refills must not run the queue dry.
		if (stationActive.value && !queue.value.length) {
			const generation = stationGeneration
			await updateStationPick()
			if (generation !== stationGeneration) return
		}
		endListen(intent === "next" ? "skipped" : intent === "autoplay" ? "finished" : "replaced")
		pendingIntent = intent
		if (currentSong.value) {
			prevQueue.value.unshift(currentSong.value)
		}
		if (stationActive.value) trimStationHistory()

		currentSong.value = queue.value.shift() || null

		sound.value?.stop()
		sound.value = null

		if (!currentSong.value && repeat.value) {
			queue.value = [...currentQueue.value]
			currentSong.value = queue.value.shift() || null
		}

		if (currentSong.value && autoplay) await play()

		updateMediaSession()
	}

	const continueAfterFullscreenLyricsReview = async () => {
		const reviewedTrackId = fullscreenLyricsReviewTrack.value?._id
		clearFullscreenLyricsReview()
		if (reviewedTrackId) {
			verificationQueueTrackIds.value = verificationQueueTrackIds.value.filter((id) => id !== reviewedTrackId)
		}
		if (repeatEndedTrackAfterLyricsReview && sound.value) {
			repeatEndedTrackAfterLyricsReview = false
			repeatOnce.value = false
			sound.value.seek(0)
			sound.value.play()
			return
		}
		repeatEndedTrackAfterLyricsReview = false
		await next(true, "autoplay")
		if (!currentSong.value) void closeFullscreen()
	}

	const prev = async () => {
		if (sound.value && sound.value.seek() > 5) {
			sound.value.seek(0)
			return
		}

		const prevSong = prevQueue.value.shift()
		if (!prevSong) return
		endListen("previous")
		pendingIntent = "previous"

		if (currentSong.value) queue.value.unshift(currentSong.value)

		currentSong.value = prevSong
		sound.value?.stop()
		sound.value = null

		if (currentSong.value) await play()

		updateMediaSession()
	}

	// Queue
	const enqueue = (song: Track) => {
		queue.value.push(song)
		currentQueue.value.push(song)
	}

	const recordQueued = (song: Track, type: "queue-next" | "queue-add") => {
		const source = routeSource()
		setSource(song, source)
		if (useAuth().authenticated.value) void postActivity({ type, trackId: song._id, source }).then(refreshStation)
	}

	const addToQueue = (song: Track) => {
		recordQueued(song, "queue-add")
		enqueue(song)
	}

	const addToFrontOfQueue = (song: Track) => {
		recordQueued(song, "queue-next")
		queue.value.unshift(song)
		currentQueue.value.unshift(song)
	}

	// `kept` are queued again straight away, so their picks are still coming up.
	const clear = (kept: Track[] = []) => {
		discardPicks(queue.value.filter((track) => !kept.includes(track)))
		handedOverListen = null
		endListen("replaced")
		endStation()
		shuffled = false
		verificationQueueTrackIds.value = []
		queue.value = []
		currentQueue.value = []
		currentSong.value = null
		sound.value?.stop()
		sound.value = null
		updateMediaSession()
		if (HANDOFF_ENABLED && import.meta.client && useAuth().authenticated.value)
			void $fetch("/api/user/playback-handoff", { method: "DELETE" }).catch(() => {})
	}

	// Stops playback without reporting it, for when the user deletes their data.
	const discardPlayback = async () => {
		const pending = listen?.requests
		listen = null
		// Their records are about to be deleted.
		for (const track of queue.value) recommendations.delete(toRaw(track))
		clear()
		prevQueue.value = []
		await pending
	}

	const updateQueuedAlbumVerification = (albumId: string, status: "undecided" | "approved" | "denied") => {
		for (const track of [...queue.value, ...currentQueue.value]) {
			if (track.album._id === albumId) track.album.verification = status
		}
		if (currentSong.value?.album._id === albumId) currentSong.value.album.verification = status
	}

	if (import.meta.client) {
		registerMediaSessionActions()

		window.addEventListener("keydown", (event) => {
			if (
				event.defaultPrevented ||
				event.repeat ||
				event.ctrlKey ||
				event.metaKey ||
				event.altKey
			)
				return

			const target = event.target
			if (
				target instanceof HTMLElement &&
				target.closest(
					"input, textarea, select, button, [contenteditable='true'], [role='slider']",
				)
			)
				return

			switch (event.code) {
				case "KeyF":
					event.preventDefault()
					void openFullscreen()
					break
				case "Space":
					event.preventDefault()
					if (isPlaying.value) pause()
					else void play()
					break
				case "ArrowRight":
					event.preventDefault()
					void next()
					break
				case "ArrowLeft":
					event.preventDefault()
					void prev()
			}
		})
	}

	const shuffle = () => {
		shuffled = true
		for (let i = queue.value.length - 1; i > 0; i--) {
			const j = Math.floor(Math.random() * (i + 1))
			const current = queue.value[i]!
			queue.value[i] = queue.value[j]!
			queue.value[j] = current
		}
	}

	// Station
	const endStation = () => {
		stationActive.value = false
		stationGeneration++
		stationRequest = null
	}

	const trimStationHistory = () => {
		prevQueue.value.splice(STATION_HISTORY_LIMIT)
		currentQueue.value.splice(0, Math.max(0, currentQueue.value.length - STATION_HISTORY_LIMIT))
	}

	const fetchStationTracks = async (exclude: string[]) => {
		const tracks = await $fetch<(Track & { recommendationId?: string })[]>("/api/user/station", { params: { exclude } })
		// Kept beside the track, so the ID never travels on with it, e.g. to a listening party.
		return tracks.map(({ recommendationId, ...track }): Track => {
			if (recommendationId) recommendations.set(track, recommendationId)
			return track
		})
	}

	// Picks that will not be played after all.
	const discardPicks = (tracks: Track[]) => {
		for (const track of tracks) {
			const id = recommendations.get(toRaw(track))
			if (!id) continue
			recommendations.delete(toRaw(track))
			postRecommendationEvent(id, "discarded")
		}
	}

	const queuedPick = (track: Track) => {
		const id = recommendations.get(toRaw(track))
		if (id) postRecommendationEvent(id, "queued")
	}

	const isStationPick = (track: Track) => toRaw(track) === toRaw(stationPick.value)

	// Puts the new pick where the old one was, leaving songs the user queued in place.
	const setStationPick = (track: Track) => {
		setSource(track, { type: "station" })
		// A pick that has already started playing stays in the current queue.
		const upcoming = queue.value.some(isStationPick)
		if (upcoming && stationPick.value) discardPicks([stationPick.value])
		for (const list of [queue, currentQueue]) {
			const index = upcoming ? list.value.findIndex(isStationPick) : -1
			if (index < 0) list.value.push(track)
			else list.value.splice(index, 1, track)
		}
		stationPick.value = track
		queuedPick(track)
		trimStationHistory()
	}

	// Chooses the upcoming song, again if there already is one.
	const updateStationPick = (): Promise<void> => {
		if (stationRequest) {
			stationOutdated = true
			return stationRequest
		}
		stationOutdated = false
		const generation = stationGeneration
		let requestedSong: string | undefined
		const timeout = new Promise((resolve) => setTimeout(resolve, STATION_REPORT_TIMEOUT_MS))
		const request = Promise.race([reported, timeout])
			.then(() => {
				requestedSong = currentSong.value?._id
				// The current song goes last, so the server neither repeats it nor its artist.
				return fetchStationTracks([
					...prevQueue.value.slice(0, STATION_HISTORY_LIMIT).reverse(),
					...(currentSong.value ? [currentSong.value] : []),
				].map((track) => track._id))
			})
			.then(([track]) => {
				if (!track) return
				if (generation !== stationGeneration) return discardPicks([track])
				// The listener moved on while this was being chosen.
				if (currentSong.value?._id !== requestedSong) stationOutdated = true
				if (currentSong.value?._id !== track._id) setStationPick(track)
				else discardPicks([track])
			})
			.catch(() => {
				// The next song change retries.
			})
			.finally(() => {
				if (stationRequest !== request) return
				stationRequest = null
				if (stationOutdated) void updateStationPick()
			})
		stationRequest = request
		return request
	}

	const refreshStation = () => {
		if (stationActive.value) void updateStationPick()
	}

	if (import.meta.client) {
		const hasStationPick = computed(() => queue.value.some(isStationPick))
		watch([stationActive, hasStationPick, currentSong], ([active, hasPick]) => {
			if (active && !hasPick) void updateStationPick()
		})
	}

	const playStation = async () => {
		if (stationStarting) return
		stationStarting = true
		const generation = stationGeneration
		try {
			const tracks = await fetchStationTracks([])
			// Something else was started while the station was loading.
			if (generation !== stationGeneration) return discardPicks(tracks)
			if (!tracks.length) throw new Error("No tracks available for your station")
			clear()
			for (const track of tracks) {
				setSource(track, { type: "station" })
				enqueue(track)
				queuedPick(track)
			}
			stationPick.value = null
			stationActive.value = true
			await next(true, "direct")
		} finally {
			stationStarting = false
		}
	}

	// Takes a track marked "not for me" out of a playing station.
	const removeFromStation = async (trackId: string) => {
		if (!stationActive.value) return
		discardPicks(queue.value.filter((track) => track._id === trackId))
		queue.value = queue.value.filter((track) => track._id !== trackId)
		currentQueue.value = currentQueue.value.filter((track) => track._id !== trackId)
		if (currentSong.value?._id === trackId) await next()
		else refreshStation()
	}

	// Album
	const replaceQueue = (songs: Track[], source: PlaySource | null = routeSource()) => {
		clear(songs)
		for (const song of songs) {
			if (source) setSource(song, source)
			enqueue(song)
		}
	}

	const playAlbum = async (songs: Track[]) => {
		replaceQueue(songs)

		await next(true, "direct")
	}

	const playShuffledAlbum = async (songs: Track[]) => {
		replaceQueue(songs)
		shuffle()

		await next(true, "direct")
	}

	// keepStation marks a jump within the queue, so the tracks also keep their sources.
	const playAlbumAtIndex = async (songs: Track[], index: number, { keepStation = false } = {}) => {
		const resumeStation = keepStation && stationActive.value
		replaceQueue(songs, keepStation ? null : routeSource())

		for (let i = 0; i < index + 1; i++) {
			await next(false, "direct")
		}
		if (resumeStation) stationActive.value = true

		await play()
	}

	const playAdminVerificationTracks = async (songs: Track[], trackId: string) => {
		const startIndex = songs.findIndex((track) => track._id === trackId)
		if (startIndex < 0) return
		const reviewTracks = songs.slice(startIndex)
		replaceQueue(reviewTracks)
		verificationQueueTrackIds.value = reviewTracks.map((track) => track._id)
		await next(false, "direct")
		await play()
	}

	// Info
	const getDuration = () =>
		new Promise<number>((resolve) => {
			if (!sound.value) return resolve(0)
			if (sound.value.state() === "loaded") {
				resolve(sound.value.duration())
			} else {
				sound.value.once("load", () => resolve(sound.value!.duration()))
			}
		})

	return {
		provide: {
			player: {
				isPlaying,
				beatEnergy,
				currentSong,
				repeat,
				repeatOnce,
				cycleRepeat,
				play,
				syncPartySnapshot,
				syncPartyProgress,
				pause,
				next,
				prev,
				addToQueue,
				addToFrontOfQueue,
				clear,
				shuffle,
				playAlbum,
				playShuffledAlbum,
				playAlbumAtIndex,
				playStation,
				removeFromStation,
				refreshStation,
				discardPlayback,
				ratingPrompt,
				countedPlays,
				playAdminVerificationTracks,
				updateQueuedAlbumVerification,
				getDuration,
				secondsPlayed,
				refreshPosition,
				duration,
				volume,
				queue,
				trackVerificationEnabled,
				fullscreenLyricsReviewTrack,
				clearFullscreenLyricsReview,
				continueAfterFullscreenLyricsReview,
			},
		},
	}
})
