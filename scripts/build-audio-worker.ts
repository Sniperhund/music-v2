// Bundles the worker into one file beside the app. Dependencies stay external.
import { createRequire } from "node:module"
import path from "node:path"
import { fileURLToPath } from "node:url"

const root = fileURLToPath(new URL("..", import.meta.url))

export async function buildAudioWorker(outfile: string) {
	// esbuild comes with Nuxt, so it is not listed as a dependency of its own.
	const esbuild = createRequire(path.join(root, "package.json"))("esbuild") as typeof import("esbuild")
	await esbuild.build({
		entryPoints: [path.join(root, "server/audio-worker/index.ts")],
		outfile,
		bundle: true,
		platform: "node",
		format: "esm",
		target: "node22",
		packages: "external",
		alias: { "#server": path.join(root, "server"), "#shared": path.join(root, "shared") },
		logLevel: "warning",
	})
}
