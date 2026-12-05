import { getQuery, readBody, setResponseStatus } from "h3"
import { User } from "../../models/user"
import { defineAuthenticatedEventHandler, getSessionTtl, requireAuthenticatedUser } from "../../utils/auth"
import { getSessionModel } from "../../models/session"
import { parseMongoId } from "../../utils/api-validation"

export default defineAuthenticatedEventHandler(async (event) => {
	const admin = await requireAuthenticatedUser(event, true, { allowBearer: true, skipOriginCheck: true })
	const parsedId = parseMongoId(getQuery(event).id)
	if ("error" in parsedId) {
		setResponseStatus(event, 400)
		return { message: parsedId.error }
	}

	const body = await readBody(event)
	if (!body || typeof body !== "object") {
		setResponseStatus(event, 400)
		return { message: "Invalid user details" }
	}
	const updates: Record<string, unknown> = {}
	if (typeof body.name === "string" && body.name.trim()) updates.name = body.name.trim()
	else if (body.name !== undefined) {
		setResponseStatus(event, 400)
		return { message: "Name is required" }
	}
	if (typeof body.email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim())) {
		updates.email = body.email.trim().toLowerCase()
	} else if (body.email !== undefined) {
		setResponseStatus(event, 400)
		return { message: "A valid email is required" }
	}
	if (body.role === "user" || body.role === "admin") updates.role = body.role
	else if (body.role !== undefined) {
		setResponseStatus(event, 400)
		return { message: "Role must be user or admin" }
	}
	if (typeof body.verified === "boolean") updates.verified = body.verified
	else if (body.verified !== undefined) {
		setResponseStatus(event, 400)
		return { message: "Verified must be a boolean" }
	}
	if (!Object.keys(updates).length) {
		setResponseStatus(event, 400)
		return { message: "No user details supplied" }
	}

	const target = await User.findById(parsedId.value).select("+verified")
	if (!target) {
		setResponseStatus(event, 404)
		return { message: "User not found" }
	}
	const isSelf = String(target._id) === String(admin._id)
	if (isSelf && (updates.role === "user" || updates.verified === false)) {
		setResponseStatus(event, 400)
		return { message: "You cannot remove your own admin access or verification" }
	}
	if (target.role === "admin" && updates.role === "user") {
		const adminCount = await User.countDocuments({ role: "admin" })
		if (adminCount <= 1) {
			setResponseStatus(event, 409)
			return { message: "The last admin cannot be demoted" }
		}
	}

	try {
		Object.assign(target, updates)
		await target.save()
	} catch (error) {
		if ((error as { code?: number }).code === 11000) {
			setResponseStatus(event, 409)
			return { message: "That email is already in use" }
		}
		throw error
	}
	if (updates.role === "user" || updates.verified === false) {
		await getSessionModel(getSessionTtl(event)).deleteMany({ userId: target._id })
	}
	return { _id: target._id, name: target.name, email: target.email, role: target.role, verified: target.verified, createdAt: target.createdAt, updatedAt: target.updatedAt }
})
