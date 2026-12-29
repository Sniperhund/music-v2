// Plain vector maths for audio embeddings.

/** The average of the unit vectors, so a loud window counts no more than a quiet one. */
export function meanOfUnit(vectors: Float32Array[]) {
	if (!vectors.length) throw new Error("No vectors to average")
	const mean = new Float32Array(vectors[0]!.length)
	for (const vector of vectors) {
		const length = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0))
		if (!Number.isFinite(length) || length === 0) throw new Error("Model returned an empty or invalid vector")
		for (let i = 0; i < mean.length; i++) mean[i] = mean[i]! + vector[i]! / length / vectors.length
	}
	return mean
}

/** Little-endian 32-bit floats. */
export function packVector(vector: Float32Array) {
	const buffer = Buffer.alloc(vector.length * 4)
	for (let i = 0; i < vector.length; i++) buffer.writeFloatLE(vector[i]!, i * 4)
	return buffer
}

export function unpackVector(data: Uint8Array) {
	const buffer = Buffer.from(data.buffer, data.byteOffset, data.byteLength)
	const vector = new Float32Array(buffer.length / 4)
	for (let i = 0; i < vector.length; i++) vector[i] = buffer.readFloatLE(i * 4)
	return vector
}

export function dot(a: Float32Array, b: Float32Array) {
	let sum = 0
	for (let i = 0; i < a.length; i++) sum += a[i]! * b[i]!
	return sum
}

/**
 * Subtracts the catalogue's average vector, then scales to unit length, so a dot product is a cosine
 * over what sets songs apart. This is how the listening test compared them.
 */
export function centreAndNormalize(vectors: Float32Array[]) {
	const dimensions = vectors[0]?.length ?? 0
	const mean = new Float64Array(dimensions)
	for (const vector of vectors) for (let i = 0; i < dimensions; i++) mean[i] = mean[i]! + vector[i]! / vectors.length
	return vectors.map((vector) => {
		const centred = Float32Array.from(vector, (value, i) => value - mean[i]!)
		const length = Math.sqrt(dot(centred, centred))
		if (length > 0) for (let i = 0; i < dimensions; i++) centred[i] = centred[i]! / length
		return centred
	})
}
