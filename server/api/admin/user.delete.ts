import { getQuery, setResponseStatus } from "h3"
import { User } from "../../models/user"
import { defineAuthenticatedEventHandler, requireAuthenticatedUser, getSessionTtl } from "../../utils/auth"
import { getSessionModel } from "../../models/session"
import { parseMongoId } from "../../utils/api-validation"
import { deleteUserData } from "../../utils/user-data"

export default defineAuthenticatedEventHandler(async (event) => {
	const admin = await requireAuthenticatedUser(event, true, { allowBearer: true, skipOriginCheck: true })
	const parsedId = parseMongoId(getQuery(event).id)
	if ("error" in parsedId) {
		setResponseStatus(event, 400)
		return { message: parsedId.error }
	}
	if (String(parsedId.value) === String(admin._id)) {
		setResponseStatus(event, 400)
		return { message: "You cannot delete your own account" }
	}
	const target = await User.findById(parsedId.value)
	if (!target) {
		setResponseStatus(event, 404)
		return { message: "User not found" }
	}
	if (target.role === "admin" && (await User.countDocuments({ role: "admin" })) <= 1) {
		setResponseStatus(event, 409)
		return { message: "The last admin cannot be deleted" }
	}
	// The account goes last, so a failure part way can be retried.
	await deleteUserData(target._id)
	await getSessionModel(getSessionTtl(event)).deleteMany({ userId: target._id })
	await User.deleteOne({ _id: target._id })
	return {}
})
