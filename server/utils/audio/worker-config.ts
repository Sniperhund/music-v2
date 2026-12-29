// Read from the environment, as the worker runs outside Nitro. NUXT_* names win over the older ones.
import os from "node:os"
import path from "node:path"

const env = (...names: string[]) => names.map((name) => process.env[name]).find(Boolean) ?? ""
const integer = (name: string, fallback: number, minimum: number, maximum: number) => {
	const value = Number.parseInt(process.env[name] ?? "", 10)
	return Number.isFinite(value) ? Math.min(maximum, Math.max(minimum, value)) : fallback
}

/** Whether the app should run the worker itself: on in production unless turned off. */
export function isAudioWorkerEnabled(production: boolean) {
	const value = (process.env.NUXT_AUDIO_WORKER ?? "").toLowerCase()
	if (["off", "false", "0"].includes(value)) return false
	if (["on", "true", "1"].includes(value)) return true
	return production
}

export function readWorkerConfig() {
	const endpoint = env("NUXT_S3_ENDPOINT", "S3_ENDPOINT")
	const bucket = env("NUXT_S3_BUCKET", "S3_BUCKET")
	const accessKeyId = env("NUXT_S3_ACCESS_KEY_ID", "S3_ACCESS_KEY_ID")
	const secretAccessKey = env("NUXT_S3_SECRET_ACCESS_KEY", "S3_SECRET_ACCESS_KEY")
	return {
		mongodbUri: env("NUXT_MONGODB_URI", "MONGODB_URI"),
		mediaBaseUrl: env("NUXT_PUBLIC_MEDIA_BASE_URL"),
		s3: endpoint && bucket && accessKeyId && secretAccessKey
			? { endpoint, bucket, region: env("NUXT_S3_REGION", "S3_REGION") || "us-east-1", credentials: { accessKeyId, secretAccessKey } }
			: null,
		modelDir: path.resolve(env("NUXT_AUDIO_MODEL_DIR") || ".data/audio-models"),
		threads: integer("NUXT_AUDIO_THREADS", Math.min(4, Math.max(1, Math.floor(os.availableParallelism() / 4))), 1, 64),
		concurrency: integer("NUXT_AUDIO_CONCURRENCY", 1, 1, 4),
		idleMs: integer("NUXT_AUDIO_IDLE_SECONDS", 300, 0, 86_400) * 1000,
	}
}
