import { fileURLToPath } from "node:url"
import path from "node:path"
import { buildAudioWorker } from "./scripts/build-audio-worker"

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
	compatibilityDate: "2025-07-15",
	nitro: {
		preset: "node-server",
		experimental: { websocket: true },
		externals: {
			inline: ["vue"],
			// Used only by the analysis worker, which Nitro does not trace.
			traceInclude: [
				"node_modules/@huggingface/transformers/dist/transformers.node.mjs",
				"node_modules/onnxruntime-node/dist/index.js",
				"node_modules/onnxruntime-node/bin/napi-v6/linux/x64/onnxruntime_binding.node",
				"node_modules/onnxruntime-node/bin/napi-v6/linux/x64/libonnxruntime.so.1",
			],
		},
		hooks: {
			compiled: async (nitro) => {
				if (!nitro.options.dev) await buildAudioWorker(path.join(nitro.options.output.serverDir, "audio-worker.mjs"))
			},
		},
	},
	hooks: {
		// Development has no compiled server to put the worker beside.
		ready: async (nuxt) => {
			if (nuxt.options.dev) await buildAudioWorker(path.join(nuxt.options.rootDir, ".data/audio-worker.mjs"))
		},
	},
	devtools: { enabled: true },
	runtimeConfig: {
		// Private server configuration. Matching NUXT_* variables override these
		// defaults at runtime in the built Nitro server. Legacy variable names
		// are resolved by server utilities at runtime, never during this build.
		mongodbUri: "",
		tokenExpire: "",
		s3Endpoint: "",
		s3Bucket: "",
		s3Region: "us-east-1",
		s3AccessKeyId: "",
		s3SecretAccessKey: "",
		public: {
			mediaBaseUrl: "",
		},
	},
	modules: ["@nuxt/fonts", "@nuxt/icon", "@nuxt/image"],
	components: [
		{
			path: "~/ui",
			pathPrefix: false,
		},
		{
			path: "~/components",
			pathPrefix: true,
		},
	],
	experimental: {
		defaults: {
			nuxtLink: {
				prefetch: true,
				prefetchOn: { interaction: true, visibility: false },
			},
		},
	},
})
