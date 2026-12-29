import assert from "node:assert/strict"
import { test } from "node:test"
import { windows } from "#server/audio/model"
import { centreAndNormalize, meanOfUnit, packVector, unpackVector } from "#server/audio/vectors"
import { buildAudioIndex } from "#server/utils/audio/index-cache"
import { createAudioScorer } from "#server/utils/audio/scoring"
import { AUDIO_DEFAULTS } from "#shared/utils/audio"

// Repeatable numbers.
let seed = 7
const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647

// Three styles of 30 songs each, plus a near copy of the first.
const styles = [0, 1, 2].map(() => Array.from({ length: 16 }, () => random() - 0.5))
const entries = styles.flatMap((style, s) =>
	Array.from({ length: 30 }, (_, i) => ({ id: `${"abc"[s]}${i}`, vector: Float32Array.from(style, (value) => value * 2 + random() - 0.5) })))
entries.push({ id: "a0-copy", vector: Float32Array.from(entries[0]!.vector, (value) => value + 0.0001) })
const index = buildAudioIndex(entries)
const ids = entries.map((entry) => entry.id)

const scorer = (changes: Partial<Parameters<typeof createAudioScorer>[0]> = {}) => createAudioScorer({
	index,
	settings: AUDIO_DEFAULTS,
	tasteScores: new Map([["a1", 4], ["a2", 3], ["a3", 2]]),
	dislikedIds: new Set(),
	skipCounts: new Map(),
	candidateIds: ids,
	recentIds: new Set(),
	...changes,
})
const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length
const styleMultiplier = (s: ReturnType<typeof scorer>, style: string) =>
	average(ids.filter((id) => id.startsWith(style) && !id.includes("copy")).slice(5).map((id) => s.explain(id).multiplier))

test("songs like the favourites gain, others lose, within the limits", () => {
	const s = scorer()
	assert.ok(styleMultiplier(s, "a") > 1.3)
	assert.ok(styleMultiplier(s, "b") < 1)
	for (const id of ids) {
		const { multiplier } = s.explain(id)
		assert.ok(multiplier >= 0.5 - 1e-9 && multiplier <= 2 + 1e-9, `${id} ${multiplier}`)
	}
})

test("several tastes are each matched, not averaged away", () => {
	const s = scorer({ tasteScores: new Map([["a1", 4], ["a2", 4], ["a3", 4], ["b1", 4], ["b2", 4], ["b3", 4]]) })
	assert.ok(styleMultiplier(s, "a") > styleMultiplier(s, "c") + 0.3)
	assert.ok(styleMultiplier(s, "b") > styleMultiplier(s, "c") + 0.3)
})

test("stronger favourites count for more", () => {
	const towards = (a: number, b: number) =>
		scorer({ tasteScores: new Map([["a1", a], ["a2", a], ["a3", a], ["b1", b], ["b2", b], ["b3", b]]) })
	assert.ok(styleMultiplier(towards(4, 0.2), "a") > styleMultiplier(towards(4, 0.2), "b"))
	assert.ok(styleMultiplier(towards(0.2, 4), "b") > styleMultiplier(towards(0.2, 4), "a"))
})

test("too little to go on leaves every chance alone", () => {
	const few = scorer({ tasteScores: new Map([["a1", 4], ["a2", 3]]) })
	assert.deepEqual(few.explain("a5"), { available: false, fallback: "not-enough-favourites", multiplier: 1 })
	const small = scorer({ index: buildAudioIndex(entries.slice(0, 5)) })
	assert.equal(small.explain("a1").fallback, "not-enough-analysed")
	assert.equal(scorer().explain("unknown").fallback, "track-not-analysed")
})

test("copies of one recording stand for one favourite", () => {
	const s = scorer({ tasteScores: new Map([["a0", 4], ["a0-copy", 4], ["a1", 4]]) })
	assert.equal(s.referenceCount, 2)
})

test("one skip means nothing, repeated skips and dislikes hold similar songs back", () => {
	const base = scorer()
	const once = scorer({ skipCounts: new Map([["b1", 1]]) })
	assert.equal(once.explain("b2").multiplier, base.explain("b2").multiplier)
	for (const changes of [{ skipCounts: new Map([["b1", 2]]) }, { dislikedIds: new Set(["b1"]) }]) {
		const s = scorer(changes)
		const held = ids.filter((id) => id.startsWith("b") && s.explain(id).negative)
		assert.ok(held.length > 0)
		for (const id of held) {
			assert.ok(s.explain(id).multiplier <= base.explain(id).multiplier)
			assert.ok(s.explain(id).multiplier >= 0.5 - 1e-9)
		}
		// Never against songs closer to a favourite.
		assert.equal(ids.filter((id) => id.startsWith("a") && s.explain(id).negative).length, 0)
	}
	// A skipped song the listener likes is no evidence.
	const liked = scorer({ skipCounts: new Map([["a1", 5]]) })
	assert.equal(liked.explain("a7").negative, undefined)
})

test("nearly the same as a recent song is held back, and influence 1 changes nothing", () => {
	const s = scorer({ recentIds: new Set(["a0"]) })
	const plain = scorer().explain("a0-copy").multiplier
	assert.equal(s.explain("a0-copy").repetition?.trackId, "a0")
	assert.ok(Math.abs(s.explain("a0-copy").multiplier - plain * AUDIO_DEFAULTS.repetitionFactor) < 1e-9)
	const none = scorer({ recentIds: new Set(["a0"]), settings: { ...AUDIO_DEFAULTS, influence: 1 } })
	for (const id of ids) assert.equal(none.explain(id).multiplier, 1)
})

test("calibration places a similarity among the catalogue's pairs", () => {
	assert.equal(index.percentile(-2), 0)
	assert.equal(index.percentile(2), 1)
	const values = ids.slice(1).map((id) => index.percentile(index.similarity("a0", id)!))
	assert.ok(values.every((value) => value >= 0 && value <= 1))
	assert.ok(Math.abs(index.similarity("a0", "a0")! - 1) < 1e-5)
	assert.equal(index.nearest("a0", 1)[0]!.id, "a0-copy")
})

test("windows cover the track and vectors survive storage", () => {
	const lengths = (seconds: number) => windows(new Float32Array(seconds * 100), 1000).map((part) => part.length)
	assert.deepEqual(lengths(4), [400])
	assert.deepEqual(lengths(10), [1000])
	assert.deepEqual(lengths(24), [1000, 1000])
	assert.deepEqual(lengths(26), [1000, 1000, 1000])
	const mean = meanOfUnit([Float32Array.of(2, 0), Float32Array.of(0, 10)])
	assert.deepEqual([...mean], [0.5, 0.5])
	assert.throws(() => meanOfUnit([Float32Array.of(0, 0)]))
	const vector = Float32Array.of(0.5, -1.25, 3)
	assert.deepEqual(unpackVector(packVector(vector)), vector)
	assert.ok(Math.abs(Math.hypot(...centreAndNormalize([Float32Array.of(1, 0), Float32Array.of(0, 1)])[0]!) - 1) < 1e-6)
})
