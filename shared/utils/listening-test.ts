// The temporary blind listening test for choosing an audio model.

export const RATING_KINDS = ["similarity", "recommendation"] as const
export type RatingKind = (typeof RATING_KINDS)[number]
// Stored in place of a 1-5 rating when no meaningful judgement could be made.
export const SKIPPED_RATING = 0

export interface ListeningTestModel {
	label: string
	// How its candidates were chosen, and what running it would take.
	notes: string
}

export interface ListeningTestCandidate {
	trackId: string
	// Models that chose this candidate. Never sent to the page while rating.
	sources: string[]
	// Where each model ranks it among all songs for this seed: 1 is the closest.
	percentiles: Record<string, number>
	sharesArtist: boolean
	sameGenre: boolean
}

export interface ListeningTestDefinition {
	id: string
	baseline: string
	models: Record<string, ListeningTestModel>
	seeds: { trackId: string; genre: string; candidates: ListeningTestCandidate[] }[]
}

export type ListeningRatings = Partial<Record<RatingKind, number>> & { comment?: string }

/** What the page sends: null clears a rating. */
export type ListeningRatingChanges = Partial<Record<RatingKind, number | null>> & { comment?: string }

export interface ListeningTestTrack {
	_id: string
	name: string
	artists: string[]
	fileDir: string
}

export interface ListeningTestView {
	id: string
	seeds: { track: ListeningTestTrack; candidates: (ListeningTestTrack & { ratings: ListeningRatings })[] }[]
}
