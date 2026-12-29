import { randomUUID } from "node:crypto"
import mongoose from "mongoose"

export const uri = process.env.TEST_MONGODB_URI
export const skip = uri ? false : "needs mongod"

/** Connects to an empty database of its own. */
export async function freshDatabase() {
	await mongoose.connect(`${uri}/test-${randomUUID().slice(0, 8)}`)
	await Promise.all(Object.values(mongoose.models).map((model) => model.init()))
}

export async function dropDatabase() {
	await mongoose.connection.dropDatabase()
	await mongoose.disconnect()
}
