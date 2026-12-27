<script setup lang="ts">
definePageMeta({ layout: "admin", middleware: "admin" })
useHead({ title: "Admin" })

type VerificationCategory = "awaiting" | "verified" | "minor-changes" | "declined"

const { data: stats, error } = useApiFetch<{
	tracks: number
	albums: number
	artists: number
	verification: Record<VerificationCategory, number>
	growth: Record<"tracks" | "albums" | "artists", Array<{ key: string; value: number }>>
}>("/admin/stats")

const totals = computed(() =>
	(
		[
			{ key: "tracks", label: "Tracks", icon: "lucide:music", to: "/admin/songs" },
			{ key: "albums", label: "Albums", icon: "lucide:gallery-vertical-end", to: "/admin/albums" },
			{ key: "artists", label: "Artists", icon: "lucide:mic-vocal", to: "/admin/artists" },
		] as const
	).map((total) => ({
		...total,
		value: stats.value?.[total.key],
		points: stats.value?.growth[total.key] ?? [],
	})),
)
const formatCount = (value: number) => value.toLocaleString("en-US")

const verificationLinks: {
	key: VerificationCategory
	title: string
	description: string
	icon: string
	to: string
}[] = [
	{
		key: "awaiting",
		title: "Awaiting Verification",
		description: "Tracks waiting for approval",
		icon: "lucide:badge-alert",
		to: "/admin/awaiting-verification",
	},
	{
		key: "verified",
		title: "Verified Tracks",
		description: "Browse approved tracks",
		icon: "lucide:badge-check",
		to: "/admin/verified",
	},
	{
		key: "minor-changes",
		title: "Lyrics: Minor Changes Required",
		description: "Lyrics that need small fixes",
		icon: "lucide:pencil-line",
		to: "/admin/minor-changes",
	},
	{
		key: "declined",
		title: "Declined Verification",
		description: "Revisit declined tracks",
		icon: "lucide:badge-x",
		to: "/admin/declined",
	},
]
</script>

<template>
	<section class="admin-home">
		<h1 class="title">Admin Dashboard</h1>

		<p
			v-if="error"
			class="error"
		>
			Failed to load library statistics.
		</p>
		<div class="totals">
			<NuxtLink
				v-for="total in totals"
				:key="total.label"
				:to="total.to"
				class="tile total"
			>
				<span class="total-label">
					<Icon :name="total.icon" />
					{{ total.label }}
				</span>
				<span class="total-value">{{ total.value?.toLocaleString("en-US") ?? "–" }}</span>
				<LineChart
					:points="total.points"
					:label="`${total.label} over time`"
					:format="formatCount"
				/>
			</NuxtLink>
		</div>

		<h2>Track Verification</h2>
		<div class="verification-links">
			<NuxtLink
				v-for="link in verificationLinks"
				:key="link.to"
				:to="link.to"
				class="tile verification-link"
			>
				<Icon
					:name="link.icon"
					class="link-icon"
				/>
				<span class="link-text">
					<span class="link-title">{{ link.title }}</span>
					<span class="link-description">{{ link.description }}</span>
				</span>
				<span class="link-count">
					{{ stats?.verification[link.key].toLocaleString("en-US") ?? "–" }}
				</span>
				<Icon
					name="lucide:chevron-right"
					class="chevron"
				/>
			</NuxtLink>
		</div>
	</section>
</template>

<style lang="scss" scoped>
@use "@/styles/util" as *;
@use "@/styles/variables" as *;

.title {
	@include fontSize(32px);
	font-weight: 700;
}

.link-description,
.total-label {
	color: $color-placeholder-text;
}

.title,
.totals {
	margin-bottom: 2rem;
}

.error {
	color: $color-attention;
	margin-bottom: 0.75rem;
}

h2 {
	@include fontSize(20px);
	font-weight: 600;
	margin-bottom: 0.75rem;
}

.totals,
.verification-links {
	display: flex;
	flex-wrap: wrap;
	gap: 0.75rem;
}

.verification-links {
	flex-direction: column;
}

.tile {
	border: 1px solid $color-border;
	border-radius: $border-radius-standard;
	transition: background-color 0.2s ease-in-out;

	&:hover {
		background-color: $color-button-hover;
	}
}

.total {
	--line-chart-height: 4rem;
	min-width: 0;
	flex: 1;
	display: flex;
	flex-direction: column;
	gap: 0.5rem;
	padding: 1.25rem 1.5rem;
}

.total-label {
	display: flex;
	align-items: center;
	gap: 0.5rem;
	font-weight: 600;
}

.total-value {
	@include fontSize(40px);
	font-weight: 700;
	font-variant-numeric: tabular-nums;
}

.verification-link {
	display: flex;
	align-items: center;
	gap: 1rem;
	padding: 1rem;
}

.total-label .iconify,
.link-icon {
	color: $color-accent;
}

.link-icon {
	font-size: 24px;
}

.link-text {
	flex: 1;
	display: flex;
	flex-direction: column;
}

.link-title {
	font-weight: 600;
}

.link-description {
	@include fontSize(14px);
}

.link-count {
	@include fontSize(22px);
	font-weight: 700;
	font-variant-numeric: tabular-nums;
}

.chevron {
	color: $color-placeholder-text;
}
</style>
