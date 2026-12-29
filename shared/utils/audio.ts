// Audio intelligence: the model's identity and the modes it can run in.

export const AUDIO_MODEL_REPO = "Xenova/larger_clap_music_and_speech"
export const AUDIO_MODEL_REVISION = "e9fd5ac1dbf3280936a7fc3ec8a020453ff184db"
export const AUDIO_SAMPLE_RATE = 48_000
export const AUDIO_WINDOW_SECONDS = 10
export const AUDIO_DIMENSIONS = 512
// Change the last part whenever preprocessing or aggregation changes, so tracks are analysed again.
export const AUDIO_MODEL_VERSION = `clap-music-speech@${AUDIO_MODEL_REVISION.slice(0, 8)}/w${AUDIO_WINDOW_SECONDS}/mean-unit/1`

export const AUDIO_MODES = ["off", "compare", "on"] as const
export type AudioMode = (typeof AUDIO_MODES)[number]
