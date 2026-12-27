<script setup lang="ts">
import { postActivity } from "@/utils/activity"

const { ratingPrompt } = usePlayer()
const { has, toggle } = useTrackFeedback()
const toast = useToast()
const THANKS = "Thanks for your feedback!"

// Marking the song from a menu answers the question.
watch(
	() => [ratingPrompt.value?._id, has("liked", ratingPrompt.value?._id), has("disliked", ratingPrompt.value?._id)] as const,
	([id, liked, disliked], [previousId, wasLiked, wasDisliked]) => {
		if (id === previousId && ((liked && !wasLiked) || (disliked && !wasDisliked))) ratingPrompt.value = null
	},
)

const answer = (choice: "liked" | "okay" | "disliked") => {
	const track = ratingPrompt.value
	if (!track) return
	ratingPrompt.value = null
	if (choice === "okay") void postActivity({ type: "rating-okay", trackId: track._id })
	// Never toggles an existing mark off. Toggling thanks only once the answer is saved.
	else if (!has(choice, track._id)) return void toggle(choice, track._id, THANKS)
	toast.show(THANKS, "success")
}
</script>

<template>
	<Transition name="prompt">
		<aside v-if="ratingPrompt" class="rating-prompt" aria-labelledby="rating-prompt-title">
			<header>
				<p id="rating-prompt-title">How did you like <strong>{{ ratingPrompt.name }}</strong>?</p>
				<Button variant="ghost" icon-name="lucide:x" aria-label="Dismiss" @click="ratingPrompt = null" />
			</header>
			<div class="answers">
				<Button @click="answer('liked')">Loved it</Button>
				<Button @click="answer('okay')">It's okay</Button>
				<Button @click="answer('disliked')">Not for me</Button>
			</div>
		</aside>
	</Transition>
</template>

<style lang="scss" scoped>
@use "@/styles/variables" as *;
@use "@/styles/util" as *;

// Sits on the player, so their right edges line up. No backdrop: it can be ignored.
.rating-prompt {
	position: absolute;
	// Over the player's 1px border, to meet its outer edge.
	right: -1px;
	bottom: calc(100% + 1rem);

	display: flex;
	flex-direction: column;
	gap: 0.5rem;
	padding: 0.65rem 0.85rem;

	border: 1px solid $color-border;
	border-radius: $border-radius-standard;
	background: $color-background;
	@include fontSize(14px);

	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
	}

	strong {
		font-weight: 700;
	}

	// The library buttons, only tighter.
	:deep(.button) {
		padding: 0.45rem 0.8rem;
	}

	header :deep(.button) {
		padding: 0.25rem;
	}

	header :deep(.icon-wrapper) {
		font-size: 19px;
	}
}

.answers {
	display: flex;
	gap: 0.4rem;
}

.prompt-enter-active,
.prompt-leave-active {
	transition: opacity 0.2s ease, transform 0.2s ease;
}

.prompt-enter-from,
.prompt-leave-to {
	opacity: 0;
	transform: translateY(0.5rem);
}
</style>
