import { getQuery, setResponseStatus } from "h3"
import { User } from "#server/models/user"
import { parseMongoId } from "#server/utils/api-validation"
import { defineAuthenticatedEventHandler, requireAuthenticatedUser } from "#server/utils/auth"
import { getListeningSummary } from "#server/utils/listening-summary"

/** What any user has been listening to in a period, for admins. */
export default defineAuthenticatedEventHandler(async (event) => {
	await requireAuthenticatedUser(event, true, { allowBearer: true, skipOriginCheck: true })
	const parsedId = parseMongoId(getQuery(event).id)
	if ("error" in parsedId) {
		setResponseStatus(event, 400)
		return { message: parsedId.error }
	}
	const target = await User.findById(parsedId.value).select("name").lean<{ name: string }>()
	if (!target) {
		setResponseStatus(event, 404)
		return { message: "User not found" }
	}
	const summary = await getListeningSummary(event, parsedId.value)
	return { ...summary, name: target.name }
})
