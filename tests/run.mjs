// Runs tests/*.test.ts. Database tests get a throwaway mongod; the worker test needs the model,
// found in TEST_AUDIO_MODEL_DIR (or downloaded there on first use).
import { spawn, spawnSync } from "node:child_process"
import { mkdtempSync, readdirSync, rmSync } from "node:fs"
import { createRequire } from "node:module"
import { createServer } from "node:net"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"

const root = fileURLToPath(new URL("..", import.meta.url))
const esbuild = createRequire(path.join(root, "package.json"))("esbuild")
// Inside the repository, so bundled tests find its node_modules.
const output = path.join(root, "tests/.build")
rmSync(output, { recursive: true, force: true })

const files = readdirSync(path.join(root, "tests")).filter((name) => name.endsWith(".test.ts") && name.includes(process.argv[2] ?? ""))
const options = {
	bundle: true,
	platform: "node",
	format: "esm",
	packages: "external",
	alias: { "#server": path.join(root, "server"), "#shared": path.join(root, "shared") },
	logLevel: "warning",
}
await esbuild.build({ ...options, entryPoints: files.map((name) => path.join(root, "tests", name)), outdir: output, outExtension: { ".js": ".mjs" } })
await esbuild.build({ ...options, entryPoints: [path.join(root, "server/audio-worker/index.ts")], outfile: path.join(output, "audio-worker.mjs") })

const freePort = () => new Promise((resolve) => {
	const server = createServer()
	server.listen(0, "127.0.0.1", () => {
		const { port } = server.address()
		server.close(() => resolve(port))
	})
})

// Never the configured database: the tests drop what they use.
let mongod, data, uri = ""
if (spawnSync("mongod", ["--version"]).status === 0) {
	const port = await freePort()
	data = mkdtempSync(path.join(os.tmpdir(), "music-v2-test-db-"))
	mongod = spawn("mongod", ["--dbpath", data, "--port", String(port), "--bind_ip", "127.0.0.1"], { stdio: "ignore" })
	uri = `mongodb://127.0.0.1:${port}`
} else console.warn("mongod not found: database tests are skipped")

const run = spawn(process.execPath, ["--test", "--test-concurrency=1", ...files.map((name) => path.join(output, name.replace(/\.ts$/, ".mjs")))], {
	stdio: "inherit",
	env: { ...process.env, TEST_MONGODB_URI: uri, TEST_WORKER: path.join(output, "audio-worker.mjs") },
})
run.on("exit", (code) => {
	mongod?.on("exit", () => {
		rmSync(data, { recursive: true, force: true })
		process.exit(code ?? 1)
	})
	if (mongod) mongod.kill()
	else process.exit(code ?? 1)
})
