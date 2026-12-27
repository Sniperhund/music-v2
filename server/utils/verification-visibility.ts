// Review data is for admins only.
const adminOnlyKeys = new Set([
	"verification",
	"approvedTrackCount",
	"partiallyApprovedTrackCount",
	"unapprovedTrackCount",
	"deniedTrackCount",
	"unverifiedTrackCount",
])

/** Returns a plain JSON copy of a response without any verification data. */
export function withoutVerification<T>(value: T): T {
	if (!value || typeof value !== "object" || value instanceof Uint8Array) return value
	return JSON.parse(JSON.stringify(value, (key, entry) => (adminOnlyKeys.has(key) ? undefined : entry)))
}
