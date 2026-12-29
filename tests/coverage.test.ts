import assert from "node:assert/strict"
import { test } from "node:test"
import { addInterval, coveredSeconds, createMeter, measure, parseIntervals, type Meter } from "#shared/utils/coverage"

// Plays from `from` to `to`, reporting every `every` seconds of real time.
function play(meter: Meter, from: number, to: number, every = 0.25, clock = { now: 0 }) {
	meter.anchor = null
	measure(meter, from, clock.now)
	for (let position = from; position < to;) {
		const next = Math.min(to, position + every)
		clock.now += (next - position) * 1000
		measure(meter, next, clock.now)
		position = next
	}
}

test("hearing the same 30% three times is 90% of the time but 30% of the song", () => {
	const meter = createMeter()
	for (let i = 0; i < 3; i++) play(meter, 0, 60)
	assert.ok(Math.abs(meter.seconds - 180) < 0.01)
	assert.ok(Math.abs(coveredSeconds(meter.heard) - 60) < 0.01)
})

test("a background tab reporting rarely loses nothing", () => {
	for (const every of [1, 5, 60]) {
		const meter = createMeter()
		play(meter, 0, 180, every)
		assert.equal(meter.seconds, 180, `every ${every}s`)
		assert.equal(coveredSeconds(meter.heard), 180)
	}
})

test("jumping ahead is not listening", () => {
	const meter = createMeter()
	measure(meter, 0, 0)
	measure(meter, 1, 1000)
	measure(meter, 190, 1250)
	assert.equal(meter.seconds, 1)
	// A seek reported by the player drops the anchor, however long ago it was.
	meter.anchor = null
	measure(meter, 100, 600_000)
	measure(meter, 101, 601_000)
	assert.equal(meter.seconds, 2)
	assert.deepEqual(meter.heard, [[0, 1], [100, 101]])
})

test("going back is not negative time, and faster playback counts song seconds", () => {
	const meter = createMeter()
	measure(meter, 50, 0, 2)
	measure(meter, 40, 1000, 2)
	measure(meter, 44, 3000, 2)
	assert.equal(meter.seconds, 4)
})

test("parts are merged and resumed on another device", () => {
	const heard = addInterval(addInterval([[0, 10]], 20, 30), 9, 21)
	assert.deepEqual(heard, [[0, 30]])
	assert.deepEqual(parseIntervals([[5, 8], [0, 6], ["a", 2], [3, 1], [-1, 4], null]), [[0, 8]])
	assert.deepEqual(parseIntervals("nothing"), [])
	const meter = createMeter(30, parseIntervals(heard))
	play(meter, 25, 45)
	assert.equal(meter.seconds, 50)
	assert.equal(coveredSeconds(meter.heard), 45)
})
