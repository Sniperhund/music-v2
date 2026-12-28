import { RATING_KINDS, SKIPPED_RATING, type ListeningRatings, type ListeningTestDefinition, type RatingKind } from "#shared/utils/listening-test"

interface Rated {
	seed: number
	genre: string
	seedId: string
	candidateId: string
	sources: string[]
	percentiles: Record<string, number>
	sharesArtist: boolean
	sameGenre: boolean
	ratings: ListeningRatings
}

const BOOTSTRAPS = 2000
// Candidates with a recommendation rating each model needs before results open: enough to show
// only clear differences, well over a point, so that it does not take long.
export const MIN_RATED_PER_MODEL = 7
const MIN_SEEDS = 5

const mean = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null)

const score = (entry: Rated, kind: RatingKind) => {
	const value = entry.ratings[kind]
	return value === undefined || value === SKIPPED_RATING ? null : value
}

// The same numbers on every load, so intervals do not move between visits.
const seededRandom = (seed: number) => () => (seed = (seed * 48271) % 2147483647) / 2147483647

/** Each seed counts once, however many candidates a model has for it. */
function seedMeans(entries: Rated[], kind: RatingKind) {
	const bySeed = new Map<number, number[]>()
	for (const entry of entries) {
		const value = score(entry, kind)
		if (value === null) continue
		const values = bySeed.get(entry.seed) ?? []
		values.push(value)
		bySeed.set(entry.seed, values)
	}
	return new Map([...bySeed].map(([seed, values]) => [seed, mean(values)!]))
}

const interval = (samples: number[]) => {
	samples.sort((a, b) => a - b)
	return { low: samples[Math.floor(samples.length * 0.025)]!, high: samples[Math.floor(samples.length * 0.975)]! }
}

/** The 95% bootstrap interval of the average over seeds. */
function spread(values: number[]) {
	if (values.length < MIN_SEEDS) return null
	const random = seededRandom(1)
	return interval(Array.from({ length: BOOTSTRAPS }, () => mean(values.map(() => values[Math.floor(random() * values.length)]!))!))
}

/**
 * The model's average minus the baseline's, with a 95% interval. Seeds are resampled together, so a
 * seed both have still counts as a pair, and ones only one of them has are not thrown away.
 */
function compare(model: Map<number, number>, baseline: Map<number, number>) {
	if (model.size < MIN_SEEDS || baseline.size < MIN_SEEDS) return null
	const seeds = [...new Set([...model.keys(), ...baseline.keys()])]
	const random = seededRandom(1)
	const samples: number[] = []
	for (let i = 0; i < BOOTSTRAPS; i++) {
		const drawn = seeds.map(() => seeds[Math.floor(random() * seeds.length)]!)
		const own = mean(drawn.flatMap((seed) => model.get(seed) ?? []))
		const other = mean(drawn.flatMap((seed) => baseline.get(seed) ?? []))
		if (own !== null && other !== null) samples.push(own - other)
	}
	return { difference: mean([...model.values()])! - mean([...baseline.values()])!, ...interval(samples) }
}

const ranks = (values: number[]) => {
	const order = values.map((value, index) => ({ value, index })).sort((a, b) => a.value - b.value)
	const result = new Array<number>(values.length)
	for (let start = 0; start < order.length;) {
		let end = start
		while (end + 1 < order.length && order[end + 1]!.value === order[start]!.value) end++
		for (let i = start; i <= end; i++) result[order[i]!.index] = (start + end) / 2
		start = end + 1
	}
	return result
}

/**
 * How well a model's ordering matches the listener's, over every rated pair and not only its own picks:
 * a rank correlation within each seed, averaged over seeds.
 */
function agreement(entries: Rated[], model: string, kind: RatingKind) {
	const seeds = Map.groupBy(entries, (entry) => entry.seed)
	const correlations: number[] = []
	for (const group of seeds.values()) {
		const usable = group.filter((entry) => score(entry, kind) !== null && entry.percentiles[model] !== undefined)
		// A lower percentile is closer, so it is negated to line up with a higher rating.
		const a = ranks(usable.map((entry) => -entry.percentiles[model]!))
		const b = ranks(usable.map((entry) => score(entry, kind)!))
		const [ma, mb] = [mean(a)!, mean(b)!]
		const covariance = a.reduce((sum, value, i) => sum + (value - ma) * (b[i]! - mb), 0)
		const spread = Math.sqrt(a.reduce((sum, value) => sum + (value - ma) ** 2, 0) * b.reduce((sum, value) => sum + (value - mb) ** 2, 0))
		if (usable.length >= 3 && spread > 0) correlations.push(covariance / spread)
	}
	return mean(correlations)
}

export function summarizeListeningTest(definition: ListeningTestDefinition, rated: Rated[]) {
	const keys = Object.keys(definition.models)
	const picks = new Map(keys.map((key) => [key, rated.filter((entry) => entry.sources.includes(key))]))
	const baseline = picks.get(definition.baseline) ?? []
	const genres = [...new Set(rated.map((entry) => entry.genre))].sort()

	const summarize = (kind: RatingKind, entries: Rated[], baselineEntries: Rated[]) => {
		const own = seedMeans(entries, kind)
		const values = entries.flatMap((entry) => score(entry, kind) ?? [])
		return {
			mean: mean([...own.values()]),
			range: spread([...own.values()]),
			distribution: [1, 2, 3, 4, 5].map((rating) => values.filter((value) => value === rating).length),
			skipped: entries.filter((entry) => entry.ratings[kind] === SKIPPED_RATING).length,
			unrelatedArtist: mean([...seedMeans(entries.filter((entry) => !entry.sharesArtist), kind).values()]),
			otherGenre: mean([...seedMeans(entries.filter((entry) => !entry.sameGenre), kind).values()]),
			byGenre: genres.map((genre) => mean([...seedMeans(entries.filter((entry) => entry.genre === genre), kind).values()])),
			// Candidates no other model found.
			onlyOwn: mean(entries.filter((entry) => entry.sources.length === 1).flatMap((entry) => score(entry, kind) ?? [])),
			versusBaseline: compare(own, seedMeans(baselineEntries, kind)),
		}
	}

	return {
		genres,
		models: keys.map((key) => {
			const entries = picks.get(key)!
			const ordered = entries.filter((entry) => score(entry, "recommendation") !== null)
				.sort((a, b) => score(b, "recommendation")! - score(a, "recommendation")! || (score(b, "similarity") ?? 0) - (score(a, "similarity") ?? 0))
			const example = (entry: Rated) => ({ seedId: entry.seedId, candidateId: entry.candidateId, ratings: entry.ratings })
			return {
				key,
				...definition.models[key]!,
				candidates: entries.length,
				ratings: Object.fromEntries(RATING_KINDS.map((kind) => [kind, {
					...summarize(kind, entries, key === definition.baseline ? [] : baseline),
					agreement: agreement(rated, key, kind),
				}])) as Record<RatingKind, ReturnType<typeof summarize> & { agreement: number | null }>,
				best: ordered.slice(0, 3).map(example),
				worst: ordered.slice(-3).reverse().map(example),
			}
		}),
		// Share of the two models' candidates that they have in common.
		overlap: keys.map((a) => keys.map((b) => {
			const first = new Set(picks.get(a)!.map((entry) => `${entry.seedId}:${entry.candidateId}`))
			const second = new Set(picks.get(b)!.map((entry) => `${entry.seedId}:${entry.candidateId}`))
			const shared = [...first].filter((id) => second.has(id)).length
			const total = new Set([...first, ...second]).size
			return total ? shared / total : 0
		})),
	}
}

/**
 * Whether there is enough to show, and if not, how many more songs that takes going through them in
 * order. `pairs` must be in the order the test presents them.
 */
export function listeningTestProgress(models: string[], pairs: Rated[]) {
	const counts = new Map(models.map((key) => [key, 0]))
	const count = (entry: Rated) => {
		for (const key of entry.sources) counts.set(key, (counts.get(key) ?? 0) + 1)
	}
	const answered = (entry: Rated) => RATING_KINDS.every((kind) => entry.ratings[kind] !== undefined)
	for (const entry of pairs) if (answered(entry) && score(entry, "recommendation") !== null) count(entry)
	const enough = () => [...counts.values()].every((value) => value >= MIN_RATED_PER_MODEL)
	const songs = new Set<number>()
	for (const entry of pairs) {
		if (enough()) break
		if (answered(entry)) continue
		songs.add(entry.seed)
		count(entry)
	}
	const rated = pairs.filter(answered)
	// With nothing left to rate there is nothing to wait for, however many were skipped.
	return { ready: songs.size === 0 || rated.length === pairs.length, songsLeft: songs.size, rated }
}
