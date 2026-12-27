import mongoose from "mongoose"
import { defineWebSocketHandler } from "h3"
import type { Peer } from "crossws"
import { Party } from "#server/models/party"
import { getSessionModel } from "#server/models/session"
import { Track } from "#server/models/track"
import { getSessionTtl } from "#server/utils/auth"
import { withoutVerification } from "#server/utils/verification-visibility"

type PartySnapshot = {
	currentTrack: unknown
	queue: unknown[]
	signature: string
	position: number
	playing: boolean
	repeat: boolean
	repeatOnce: boolean
	updatedAt: string
}

const snapshots = new Map<string, PartySnapshot>()
const roomPeers = new Map<string, Set<Peer>>()
const pendingSnapshots = new Map<string, { signature: string; latest: Record<string, any> }>()

const sendState = (peer: Peer, message: object) =>
	peer.send(JSON.stringify(peer.context.isAdmin ? message : withoutVerification(message)))

const getRoomCode = (url: string) =>
	new URL(url).pathname.match(/\/api\/parties\/([A-F0-9]{6})\/socket$/i)?.[1]?.toUpperCase()

export default defineWebSocketHandler({
	async upgrade(request) {
		const code = getRoomCode(request.url)
		const origin = request.headers.get("origin")
		const requestUrl = new URL(request.url)
		let suppliedOrigin: URL | undefined
		try { suppliedOrigin = origin ? new URL(origin) : undefined } catch {}
		if (!code || !suppliedOrigin || suppliedOrigin.host !== requestUrl.host || !["http:", "https:"].includes(suppliedOrigin.protocol))
			return new Response("Invalid party connection", { status: 403 })

		const token = request.headers.get("cookie")?.match(/(?:^|;\s*)musicSession=([^;]+)/)?.[1]
		if (!token) return new Response("Unauthorized", { status: 401 })
		const Session = getSessionModel(getSessionTtl(undefined)) as mongoose.Model<any>
		const session = await Session.findOne({ token: decodeURIComponent(token) }).populate("userId", "+verified").exec()
		const user = session?.userId as { _id: unknown; verified?: boolean; role?: string } | undefined
		if (!session || !user?.verified) return new Response("Unauthorized", { status: 401 })
		const party = await Party.findOne({ code, memberIds: user._id, lastActiveAt: { $gt: new Date(Date.now() - 24 * 60 * 60 * 1000) } } as any).exec()
		if (!party) return new Response("Party not found", { status: 404 })
		const requestContext = (request as typeof request & { context: Record<string, unknown> }).context
		requestContext.code = code
		requestContext.userId = String(user._id)
		requestContext.isAdmin = user.role === "admin"
		requestContext.isHost = String(party.hostId) === String(user._id)
	},
	open(peer) {
		const code = String(peer.context.code)
		peer.subscribe(code)
		const peers = roomPeers.get(code) ?? new Set<Peer>()
		peers.add(peer)
		roomPeers.set(code, peers)
		peer.send(JSON.stringify({ type: "ready", isHost: Boolean(peer.context.isHost), members: peers.size }))
		const snapshot = snapshots.get(code)
		if (snapshot) sendState(peer, { type: "state", state: snapshot })
		peer.publish(code, JSON.stringify({ type: "members", members: peers.size }))
	},
	async message(peer, message) {
		if (!peer.context.isHost) return
		const code = String(peer.context.code || "")
		try {
			const payload = message.json<{ type?: string; sourceId?: string; currentTrackId?: unknown; queueTrackIds?: unknown; position?: unknown; playing?: unknown; repeat?: unknown; repeatOnce?: unknown }>()
			if (payload.type !== "state" || (payload.currentTrackId !== null && !mongoose.isValidObjectId(payload.currentTrackId)) || !Array.isArray(payload.queueTrackIds) || payload.queueTrackIds.length > 500 || payload.queueTrackIds.some((id) => !mongoose.isValidObjectId(id)) || !Number.isFinite(payload.position) || Number(payload.position) < 0 || typeof payload.playing !== "boolean" || typeof payload.repeat !== "boolean" || typeof payload.repeatOnce !== "boolean") return
			const ids = [...new Set([...(payload.currentTrackId ? [String(payload.currentTrackId)] : []), ...payload.queueTrackIds.map(String)])]
			const signature = `${payload.currentTrackId ?? ""}:${payload.queueTrackIds.map(String).join(",")}`
			const updatedAt = new Date().toISOString()
			const current = snapshots.get(code)
			if (current?.signature === signature) {
				current.position = Number(payload.position)
				current.playing = payload.playing
				current.repeat = payload.repeat
				current.repeatOnce = payload.repeatOnce
				current.updatedAt = updatedAt
				peer.publish(code, JSON.stringify({
					type: "progress",
					sourceId: typeof payload.sourceId === "string" ? payload.sourceId.slice(0, 64) : "",
					progress: {
						position: current.position,
						playing: current.playing,
						repeat: current.repeat,
						repeatOnce: current.repeatOnce,
						updatedAt,
					},
				}))
				return
			}
			const existingPending = pendingSnapshots.get(code)
			if (existingPending?.signature === signature) {
				existingPending.latest = payload as Record<string, any>
				return
			}
			const pending = { signature, latest: payload as Record<string, any> }
			pendingSnapshots.set(code, pending)
			const tracks = await Track.find({ _id: { $in: ids } })
				.populate({ path: "album", select: "-artists", populate: { path: "genre" } })
				.populate("artists")
				.exec()
			if (pendingSnapshots.get(code) !== pending) return
			pendingSnapshots.delete(code)
			if (tracks.length !== ids.length) return
			const byId = new Map(tracks.map((track: any) => [String(track._id), track]))
			const latest = pending.latest
			const snapshot: PartySnapshot = {
				currentTrack: latest.currentTrackId ? byId.get(String(latest.currentTrackId)) ?? null : null,
				queue: latest.queueTrackIds.map((id: unknown) => byId.get(String(id))).filter(Boolean),
				signature,
				position: Number(latest.position),
				playing: latest.playing,
				repeat: latest.repeat,
				repeatOnce: latest.repeatOnce,
				updatedAt: new Date().toISOString(),
			}
			snapshots.set(code, snapshot)
			const update = { type: "state", sourceId: typeof payload.sourceId === "string" ? payload.sourceId.slice(0, 64) : "", state: snapshot }
			// Sent per peer, not published, because what each may see depends on their role.
			for (const member of roomPeers.get(code) ?? []) {
				if (member !== peer) sendState(member, update)
			}
		} catch {
			peer.close(1008, "Invalid party message")
		}
	},
	close(peer) {
		const code = String(peer.context.code || "")
		const peers = roomPeers.get(code)
		peers?.delete(peer)
		if (peers?.size) peer.publish(code, JSON.stringify({ type: "members", members: peers.size }))
		else {
			roomPeers.delete(code)
			snapshots.delete(code)
			pendingSnapshots.delete(code)
		}
	},
})
