<script setup lang="ts">
import { EQ_FREQUENCIES, EQ_MAX_GAIN, type EqMode } from "#shared/utils/equalizer"

const { settings, loaded, error, refresh, updateSettings } = useUserSettings()

const presets = [
	{ name: "Flat", gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
	{ name: "Bass boost", gains: [6, 5, 4, 2, 0, 0, 0, 0, 0, 0] },
	{ name: "Treble boost", gains: [0, 0, 0, 0, 0, 1, 2, 4, 5, 6] },
	{ name: "Vocal", gains: [-2, -2, -1, 1, 3, 4, 3, 2, 0, -1] },
	{ name: "Rock", gains: [4, 3, 2, 0, -1, -1, 1, 3, 4, 4] },
	{ name: "Electronic", gains: [5, 4, 2, 0, -2, 0, 1, 2, 4, 5] },
	{ name: "Acoustic", gains: [3, 3, 2, 1, 1, 1, 2, 3, 2, 1] },
	{ name: "Loudness", gains: [5, 4, 2, 0, -1, -1, 0, 2, 4, 3] },
]

const activePreset = computed(
	() => presets.find((preset) => preset.gains.every((gain, i) => gain === settings.value.equalizerGains[i]))?.name,
)

const enabled = computed({
	get: () => settings.value.equalizerEnabled,
	set: (equalizerEnabled) => updateSettings({ equalizerEnabled }),
})

// Changing the sound turns the equalizer on, so the change can be heard.
const setGains = (equalizerGains: number[]) => updateSettings({ equalizerEnabled: true, equalizerGains })
const setGain = (index: number, gain: number) =>
	setGains(settings.value.equalizerGains.map((current, i) => (i === index ? gain : current)))

const modes: { value: EqMode; label: string }[] = [
	{ value: "simple", label: "Simple" },
	{ value: "advanced", label: "Advanced" },
]

const formatFrequency = (frequency: number) => (frequency < 1000 ? `${frequency}` : `${frequency / 1000}k`)
const formatGain = (gain: number) => (gain > 0 ? `+${gain}` : `${gain}`)
</script>

<template>
	<section class="equalizer">
		<div class="header">
			<div>
				<h2>Equalizer</h2>
				<p v-if="settings.equalizerMode === 'advanced'">
					Drag the points or type exact values. Double-click the graph to add a band.
				</p>
				<p v-else>Shape the sound on all your devices. Double-click a slider to reset it.</p>
			</div>
			<div v-if="loaded" class="controls">
				<div class="modes" role="group" aria-label="Equalizer mode">
					<Button
						v-for="mode in modes"
						:key="mode.value"
						class="preset"
						:class="{ active: mode.value === settings.equalizerMode }"
						:aria-pressed="mode.value === settings.equalizerMode"
						@click="updateSettings({ equalizerMode: mode.value })"
					>
						{{ mode.label }}
					</Button>
				</div>
				<Checkbox v-model="enabled" name="equalizer-enabled" label="Enabled" />
			</div>
		</div>

		<div v-if="error && !loaded" class="message" role="alert">
			<p>Your equalizer settings could not be loaded.</p>
			<Button variant="ghost" @click="refresh()">Try again</Button>
		</div>
		<p v-else-if="!loaded" class="message" role="status">Loading equalizer…</p>
		<SettingsEqualizerAdvanced v-else-if="settings.equalizerMode === 'advanced'" />
		<template v-else>
			<div class="presets" role="group" aria-label="Equalizer presets">
				<Button
					v-for="preset in presets"
					:key="preset.name"
					class="preset"
					:class="{ active: preset.name === activePreset }"
					:aria-pressed="preset.name === activePreset"
					@click="setGains([...preset.gains])"
				>
					{{ preset.name }}
				</Button>
			</div>

			<div class="bands" :class="{ off: !enabled }">
				<div v-for="(frequency, index) in EQ_FREQUENCIES" :key="frequency" class="band">
					<span class="gain">{{ formatGain(settings.equalizerGains[index] ?? 0) }}</span>
					<VerticalSlider
						:model-value="settings.equalizerGains[index] ?? 0"
						:min="-EQ_MAX_GAIN"
						:max="EQ_MAX_GAIN"
						:label="`${frequency} Hz gain in decibels`"
						@update:model-value="setGain(index, $event ?? 0)"
						@dblclick="setGain(index, 0)"
					/>
					<span class="frequency">{{ formatFrequency(frequency) }}</span>
				</div>
			</div>
		</template>
	</section>
</template>

<style lang="scss" scoped>
@use "@/styles/variables" as *;
@use "@/styles/util" as *;

.equalizer {
	border: 1px solid $color-border;
	border-radius: $border-radius-standard;
	padding: 1.5rem;
}

.header {
	display: flex;
	flex-wrap: wrap;
	align-items: flex-start;
	justify-content: space-between;
	gap: 1rem;

	h2 {
		@include fontSize(20px);
		font-weight: 700;
	}

	p {
		@include fontSize(14px);
		opacity: 0.7;
	}
}

.controls,
.modes {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 0.5rem;
}

.controls {
	gap: 1.25rem;
}

.presets {
	display: flex;
	flex-wrap: wrap;
	gap: 0.5rem;
	margin: 1.25rem 0 1.5rem;
}

.preset {
	@include fontSize(14px);

	&.active {
		background-color: $color-accent;
	}
}

.bands {
	display: flex;
	gap: 0.5rem;
	overflow-x: auto;
	transition: opacity 0.2s;

	&.off {
		opacity: 0.45;
	}
}

.band {
	flex: 1;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 0.75rem;
	padding: 0.25rem 0;
}

.gain,
.frequency {
	@include fontSize(13px);
	font-variant-numeric: tabular-nums;
}

.gain {
	font-weight: 600;
}

.frequency,
.message {
	opacity: 0.7;
}

.message {
	@include fontSize(14px);
	margin-top: 1rem;
}
</style>
