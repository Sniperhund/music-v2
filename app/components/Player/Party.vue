<script setup lang="ts">
const { authenticated } = useAuth()
const props = withDefaults(defineProps<{ floating?: boolean }>(), { floating: false })
const { currentSong, queue, isPlaying, repeat, repeatOnce, secondsPlayed, syncPartySnapshot, syncPartyProgress } = usePlayer()
const partyCode = useState("player:party-code", () => "")
const joinCode = ref("")
const isHost = ref(false)
const connected = ref(false)
const memberCount = ref(0)
const errorMessage = ref("")
const connection = shallowRef<WebSocket | null>(null)
const sourceId = crypto.randomUUID()
let stateTimer: number | null = null

const sendState = () => {
	if (!isHost.value || connection.value?.readyState !== WebSocket.OPEN) return
	connection.value.send(JSON.stringify({
		type: "state",
		sourceId,
		currentTrackId: currentSong.value?._id ?? null,
		queueTrackIds: queue.value.map((track) => track._id),
		position: secondsPlayed.value,
		playing: isPlaying.value,
		repeat: repeat.value,
		repeatOnce: repeatOnce.value,
	}))
}

const connect = (code: string) => {
	connection.value?.close()
	partyCode.value = code
	const protocol = location.protocol === "https:" ? "wss:" : "ws:"
	const socket = new WebSocket(`${protocol}//${location.host}/api/parties/${code}/socket`)
	connection.value = socket
	socket.onopen = () => { connected.value = true }
	socket.onclose = () => {
		connected.value = false
		isHost.value = false
		if (stateTimer !== null) window.clearInterval(stateTimer)
		stateTimer = null
	}
	socket.onerror = () => { errorMessage.value = "Party connection lost." }
	socket.onmessage = (event) => {
		try {
			const message = JSON.parse(String(event.data))
			if (message.type === "ready") {
				isHost.value = message.isHost
				memberCount.value = message.members
				if (isHost.value) {
					sendState()
					stateTimer = window.setInterval(sendState, 250)
				}
			} else if (message.type === "members") {
				memberCount.value = message.members
			} else if (message.type === "state" && message.sourceId !== sourceId) {
				void syncPartySnapshot(message.state).catch(() => {
					errorMessage.value = "Could not sync the current track."
				})
			} else if (message.type === "progress" && message.sourceId !== sourceId) {
				void syncPartyProgress(message.progress)
			}
		} catch {
			errorMessage.value = "Could not read party update."
		}
	}
}

const createParty = async () => {
	errorMessage.value = ""
	try {
		const result = await $fetch<{ code: string }>("/api/parties", { method: "POST" })
		connect(result.code)
	} catch (error: any) {
		errorMessage.value = error?.data?.message || "Could not start a party."
	}
}

const joinParty = async () => {
	errorMessage.value = ""
	const code = joinCode.value.trim().toUpperCase()
	try {
		await $fetch(`/api/parties/${code}/join`, { method: "POST" })
		connect(code)
	} catch (error: any) {
		errorMessage.value = error?.data?.message || "Could not join that party."
	}
}

const leaveParty = async () => {
	const code = partyCode.value
	connection.value?.close()
	connection.value = null
	partyCode.value = ""
	if (code) await $fetch(`/api/parties/${code}`, { method: "DELETE" }).catch(() => {})
}

const copyCode = async () => {
	try {
		await navigator.clipboard.writeText(partyCode.value)
	} catch {
		errorMessage.value = "Could not copy the party code."
	}
}

onBeforeUnmount(() => {
	if (stateTimer !== null) window.clearInterval(stateTimer)
	connection.value?.close()
})

onMounted(() => {
	if (partyCode.value) connect(partyCode.value)
})
</script>

<template>
	<ClientOnly>
		<Teleport to="body" :disabled="!props.floating">
			<details v-if="authenticated" class="party" :class="{ floating: props.floating }">
				<summary aria-label="SharePlay"><Icon name="lucide:users-round" aria-hidden="true" /></summary>
				<div class="party-content">
					<template v-if="partyCode">
						<p>{{ connected ? `${memberCount} connected` : "Connecting…" }}</p>
						<p class="code">{{ partyCode }}</p>
						<div class="actions">
							<button type="button" @click="copyCode">Copy code</button>
							<button type="button" @click="leaveParty">Leave party</button>
						</div>
					</template>
					<template v-else>
						<button type="button" @click="createParty">Start a party</button>
						<form @submit.prevent="joinParty">
							<Input v-model:value="joinCode" name="party-code" placeholder="Party code" autocomplete="off" />
							<button type="submit" :disabled="joinCode.trim().length !== 6">Join</button>
						</form>
					</template>
					<p v-if="errorMessage" class="error">{{ errorMessage }}</p>
				</div>
			</details>
		</Teleport>
	</ClientOnly>
</template>

<style lang="scss" scoped>
@use "@/styles/variables" as *;

.party {
	position: relative;
	font-size: 0.9rem;
}

.party.floating {
	position: fixed;
	right: 1.5rem;
	bottom: 1.5rem;
	z-index: 300;
	padding: 0.5rem;
	border: 1px solid $color-border;
	border-radius: $border-radius-standard;
	background: $color-background;
}

summary {
	display: flex;
	align-items: center;
	gap: 0.4rem;
	cursor: pointer;
	list-style: none;

	:deep(span) {
		font-size: 24px;
	}
}

.party-content {
	position: absolute;
	right: 0;
	bottom: calc(100% + 0.75rem);
	z-index: 40;
	display: grid;
	gap: 0.6rem;
	width: 16rem;
	padding: 1rem;
	border: 1px solid $color-border;
	border-radius: $border-radius-standard;
	background: $color-background;
	box-shadow: 0 0.5rem 1.5rem rgb(0 0 0 / 25%);

	p { margin: 0; }
	button {
		color: inherit;
		font: inherit;
		padding: 0.35rem 0.55rem;
		white-space: nowrap;
		cursor: pointer;
	}
	form {
		display: flex;
		flex-direction: column;
		align-items: stretch;
		gap: 0.4rem;
	}
	.actions { display: flex; gap: 0.4rem; }
	.error { color: #ff8e8e; }
}

.code {
	font-size: 1.35rem;
	font-weight: 700;
	letter-spacing: 0.16em;
}
</style>
