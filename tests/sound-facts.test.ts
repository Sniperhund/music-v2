import assert from "node:assert/strict"
import test from "node:test"
import { soundFacts } from "#server/utils/audio/facts"
import { buildAudioIndex } from "#server/utils/audio/index-cache"

// Unit vectors at an angle in one plane, so which songs sound alike is known.
const at = (degrees: number) => {
	const vector = new Float32Array(42)
	vector[0] = Math.cos((degrees * Math.PI) / 180)
	vector[1] = Math.sin((degrees * Math.PI) / 180)
	return vector
}
// Each on an axis of its own, so they are like nothing else.
const filler = (i: number) => new Float32Array(42).fill(1, i + 2, i + 3)
// Unrelated songs, plus the ones the facts are about.
const entries = [
	...Array.from({ length: 40 }, (_, i) => ({ id: `filler${i}`, vector: filler(i) })),
	{ id: "centre", vector: at(0) },
	{ id: "left", vector: at(-30) },
	{ id: "right", vector: at(30) },
	{ id: "far", vector: at(120) },
	{ id: "twin", vector: at(-52) },
	{ id: "new", vector: at(-78) },
	{ id: "sameArtist", vector: at(19) },
	{ id: "copy", vector: at(1) },
]
const index = buildAudioIndex(entries)
const artists = new Map(entries.map((entry) => [entry.id, [entry.id === "sameArtist" ? "centre" : entry.id]]))
const played = ["centre", "left", "right", "far", "twin"].map((trackId) => ({ trackId, playCount: 2 }))

test("picks the typical song, the odd one, a sound-alike pair and an unheard match", () => {
	const facts = soundFacts({ index, played, artists, unheardIds: new Set(["new", "sameArtist", "copy", "filler0"]) })!
	assert.equal(facts.songCount, 5)
	assert.equal(facts.signatureId, "centre")
	assert.equal(facts.oddOneId, "far")
	assert.deepEqual([...facts.twins!.trackIds].sort(), ["left", "twin"])
	// Not the signature song's own artist, and not another recording of it.
	assert.equal(facts.discovery!.trackId, "new")
	assert.ok(facts.sameness > 0 && facts.sameness < 1)
})

test("says nothing with too few analysed songs", () => {
	const few = [...played.slice(0, 4), { trackId: "gone", playCount: 9 }]
	assert.equal(soundFacts({ index, played: few, artists, unheardIds: new Set() }), null)
})
