import { defineAuthenticatedEventHandler, requireAuthenticatedUser } from "#server/utils/auth"
import { getListeningSummary } from "#server/utils/listening-summary"

/** What the current user has been listening to in a period. */
export default defineAuthenticatedEventHandler(async (event) => {
	const { _id: userId } = await requireAuthenticatedUser(event)
	return getListeningSummary(event, userId)
})
