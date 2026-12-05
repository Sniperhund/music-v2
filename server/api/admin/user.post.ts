import argon2 from "argon2"
import { readBody, setResponseStatus } from "h3"
import { User } from "../../models/user"
import { defineAuthenticatedEventHandler, requireAuthenticatedUser } from "../../utils/auth"

export default defineAuthenticatedEventHandler(async (event) => {
	await requireAuthenticatedUser(event, true, { allowBearer: true, skipOriginCheck: true })
	const body = await readBody(event)
	const name = typeof body?.name === "string" ? body.name.trim() : ""
	const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : ""
	const password = typeof body?.password === "string" ? body.password : ""
	if (!name) {
		setResponseStatus(event, 400)
		return { message: "Name is required" }
	}
	if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
		setResponseStatus(event, 400)
		return { message: "A valid email is required" }
	}
	if (password.length < 8) {
		setResponseStatus(event, 400)
		return { message: "Password must be at least 8 characters" }
	}
	if (body.role !== "user" && body.role !== "admin") {
		setResponseStatus(event, 400)
		return { message: "Role must be user or admin" }
	}
	if (typeof body.verified !== "boolean") {
		setResponseStatus(event, 400)
		return { message: "Verified must be a boolean" }
	}
	try {
		const user = await User.create({
			name,
			email,
			passwordHash: await argon2.hash(password),
			role: body.role,
			verified: body.verified,
		})
		setResponseStatus(event, 201)
		return {
			_id: user._id,
			name: user.name,
			email: user.email,
			role: user.role,
			verified: user.verified,
			createdAt: user.createdAt,
			updatedAt: user.updatedAt,
		}
	} catch (error) {
		if ((error as { code?: number }).code === 11000) {
			setResponseStatus(event, 409)
			return { message: "That email is already in use" }
		}
		throw error
	}
})
