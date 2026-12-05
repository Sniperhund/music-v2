import { defineAuthenticatedEventHandler, requireAuthenticatedUser } from "../../utils/auth"
import { User } from "../../models/user"

export default defineAuthenticatedEventHandler(async (event) => {
	await requireAuthenticatedUser(event, true, { allowBearer: true, skipOriginCheck: true })

	return User.find()
		.select("name email role +verified createdAt updatedAt")
		.sort({ createdAt: -1 })
		.lean()
})
