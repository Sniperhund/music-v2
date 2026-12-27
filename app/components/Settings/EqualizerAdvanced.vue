<script setup lang="ts">
import {
	EQ_BAND_TYPES,
	EQ_LIMITS,
	EQ_MAX_BANDS,
	EQ_MAX_PRESETS,
	EQ_MAX_PRESET_NAME,
	DEFAULT_EQ_BANDS,
	eqBandHasGain,
	eqBandHasQ,
	type EqBand,
	type EqBandType,
} from "#shared/utils/equalizer"
import { equalizerResponse } from "~/utils/equalizer"
import { clampToLimit, formatEqualizerFile, parseEqualizerFile } from "~/utils/equalizerFile"

const { settings, updateSettings } = useUserSettings()
const { show } = useToast()

const bands = computed(() => settings.value.equalizerBands)
const presets = computed(() => settings.value.equalizerPresets)
const selected = ref(0)

const typeLabels: Record<EqBandType, string> = {
	peaking: "Peak",
	lowshelf: "Low shelf",
	highshelf: "High shelf",
	lowpass: "Low pass",
	highpass: "High pass",
	notch: "Notch",
}

// Changing the sound turns the equalizer on, so the change can be heard.
const setBands = (equalizerBands: EqBand[]) => updateSettings({ equalizerEnabled: true, equalizerBands })
const copy = (source: EqBand[]) => source.map((band) => ({ ...band }))
const changeBand = (index: number, changes: Partial<EqBand>) =>
	setBands(bands.value.map((band, i) => (i === index ? { ...band, ...changes } : band)))

const addBand = (frequency = 1000, gain = 0) => {
	if (bands.value.length >= EQ_MAX_BANDS) return show(`You can have at most ${EQ_MAX_BANDS} bands.`, "error")
	selected.value = bands.value.length
	setBands([...bands.value, { type: "peaking", frequency, gain, q: 1, enabled: true }])
}

const removeBand = (index: number) => {
	setBands(bands.value.filter((_, i) => i !== index))
	selected.value = Math.max(0, Math.min(selected.value, bands.value.length - 1))
}

const onNumber = (index: number, key: keyof typeof EQ_LIMITS, event: Event) => {
	const input = event.target as HTMLInputElement
	const value = input.value.trim() === "" ? NaN : Number(input.value)
	const next = Number.isFinite(value) ? clampToLimit(value, key) : bands.value[index]![key]
	// Written back directly, since Vue leaves the field alone when the stored value is unchanged.
	input.value = String(next)
	changeBand(index, { [key]: next })
}

const onType = (index: number, event: Event) =>
	changeBand(index, { type: (event.target as HTMLSelectElement).value as EqBandType })

const fileInput = useTemplateRef("file-input")

const importFile = async (event: Event) => {
	const input = event.target as HTMLInputElement
	const file = input.files?.[0]
	// Cleared so the same file can be chosen again.
	input.value = ""
	if (!file) return

	const imported = parseEqualizerFile(await file.text())
	if (!imported.length) return show("No filters were found in that file.", "error")
	selected.value = 0
	setBands(imported)
	show(`Imported ${imported.length} bands from ${file.name}.`, "success")
}

const exportFile = () => {
	const { preamp } = equalizerResponse(bands.value, [])
	const url = URL.createObjectURL(new Blob([formatEqualizerFile(bands.value, preamp)], { type: "text/plain" }))
	const link = document.createElement("a")
	link.href = url
	link.download = "equalizer.txt"
	link.click()
	URL.revokeObjectURL(url)
}

const preampLabel = ref("")
onMounted(() => {
	watchEffect(() => {
		const { preamp } = equalizerResponse(bands.value, [])
		preampLabel.value = preamp > -0.05 ? "0 dB" : `${preamp.toFixed(1)} dB`
	})
})

const presetName = ref("")

const savePreset = () => {
	const name = presetName.value.trim().slice(0, EQ_MAX_PRESET_NAME)
	if (!name) return
	const others = presets.value.filter((preset) => preset.name !== name)
	if (others.length >= EQ_MAX_PRESETS) return show(`You can save at most ${EQ_MAX_PRESETS} presets.`, "error")
	updateSettings({ equalizerPresets: [...others, { name, bands: copy(bands.value) }] })
	presetName.value = ""
}

const loadPreset = (source: EqBand[]) => {
	selected.value = 0
	setBands(copy(source))
}

const deletePreset = (name: string) =>
	updateSettings({ equalizerPresets: presets.value.filter((preset) => preset.name !== name) })

const isActive = (source: EqBand[]) => JSON.stringify(source) === JSON.stringify(bands.value)
</script>

<template>
	<div class="advanced">
		<SettingsEqualizerGraph
			v-model:selected="selected"
			:bands="bands"
			:off="!settings.equalizerEnabled"
			@change="changeBand"
			@add="addBand"
		/>

		<div class="toolbar">
			<Button class="action" icon-name="lucide:plus" @click="addBand()">Add band</Button>
			<Button class="action" icon-name="lucide:upload" @click="fileInput?.click()">Import</Button>
			<Button class="action" icon-name="lucide:download" @click="exportFile">Export</Button>
			<Button class="action" icon-name="lucide:rotate-ccw" @click="loadPreset(DEFAULT_EQ_BANDS)">Reset</Button>
			<input ref="file-input" type="file" accept=".txt,text/plain" hidden @change="importFile" />
			<span class="preamp">Auto preamp: {{ preampLabel }}</span>
		</div>
		<p class="hint">Import reads Equalizer APO and AutoEQ parametric files. Scroll over a point to change its Q.</p>

		<div class="bands">
			<div class="row head" aria-hidden="true">
				<span>On</span>
				<span>Type</span>
				<span>Frequency (Hz)</span>
				<span>Gain (dB)</span>
				<span>Q</span>
				<span />
			</div>
			<div
				v-for="(band, index) in bands"
				:key="index"
				class="row"
				:class="{ selected: index === selected }"
				@focusin="selected = index"
			>
				<Checkbox
					:model-value="band.enabled"
					:name="`equalizer-band-${index}`"
					:label="`${index + 1}`"
					@update:model-value="changeBand(index, { enabled: $event ?? false })"
				/>
				<select :value="band.type" :aria-label="`Band ${index + 1} type`" @change="onType(index, $event)">
					<option v-for="type in EQ_BAND_TYPES" :key="type" :value="type">{{ typeLabels[type] }}</option>
				</select>
				<input
					type="number"
					step="any"
					v-bind="EQ_LIMITS.frequency"
					:value="band.frequency"
					:aria-label="`Band ${index + 1} frequency in hertz`"
					@change="onNumber(index, 'frequency', $event)"
				/>
				<input
					type="number"
					step="any"
					v-bind="EQ_LIMITS.gain"
					:value="band.gain"
					:disabled="!eqBandHasGain(band.type)"
					:aria-label="`Band ${index + 1} gain in decibels`"
					@change="onNumber(index, 'gain', $event)"
				/>
				<input
					type="number"
					step="any"
					v-bind="EQ_LIMITS.q"
					:value="band.q"
					:disabled="!eqBandHasQ(band.type)"
					:aria-label="`Band ${index + 1} Q`"
					@change="onNumber(index, 'q', $event)"
				/>
				<button type="button" class="remove" :aria-label="`Remove band ${index + 1}`" @click="removeBand(index)">
					<Icon name="lucide:x" />
				</button>
			</div>
			<p v-if="!bands.length" class="hint">No bands. Add one, or double-click the graph.</p>
		</div>

		<div class="saved">
			<h3>Saved presets</h3>
			<div v-if="presets.length" class="preset-list">
				<div v-for="preset in presets" :key="preset.name" class="saved-preset" :class="{ active: isActive(preset.bands) }">
					<button type="button" @click="loadPreset(preset.bands)">{{ preset.name }}</button>
					<button type="button" :aria-label="`Delete preset ${preset.name}`" @click="deletePreset(preset.name)">
						<Icon name="lucide:x" />
					</button>
				</div>
			</div>
			<form class="save" @submit.prevent="savePreset">
				<Input v-model:value="presetName" name="equalizer-preset-name" placeholder="Preset name" />
				<Button class="action" type="submit" :disabled="!presetName.trim()">Save current</Button>
			</form>
		</div>
	</div>
</template>

<style lang="scss" scoped>
@use "@/styles/variables" as *;
@use "@/styles/util" as *;

.advanced {
	margin-top: 1.25rem;
}

.toolbar {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 0.5rem;
	margin-top: 0.75rem;
}

.action {
	@include fontSize(14px);
}

.preamp {
	margin-left: auto;
	@include fontSize(13px);
	font-variant-numeric: tabular-nums;
	opacity: 0.7;
}

.hint {
	@include fontSize(13px);
	opacity: 0.6;
	margin-top: 0.5rem;
}

.bands {
	display: grid;
	grid-template-columns: auto minmax(0, 1.6fr) repeat(3, minmax(0, 1fr)) auto;
	column-gap: 0.5rem;
	margin-top: 1rem;
	overflow-x: auto;

	& > * {
		grid-column: 1 / -1;
	}
}

.row {
	display: grid;
	grid-template-columns: subgrid;
	align-items: center;
	padding: 0.35rem 0.5rem;
	border-radius: $border-radius-standard;

	&.selected {
		background: $color-button;
	}
}

.head {
	@include fontSize(12px);
	font-weight: 600;
	opacity: 0.6;
}

select,
input[type="number"] {
	width: 100%;
	padding: 0.4rem 0.6rem;
	border: 1px solid $color-border;
	border-radius: $border-radius-standard;
	background: $color-background;
	color: $color-text;
	color-scheme: dark;
	font: inherit;
	@include fontSize(14px);
	font-variant-numeric: tabular-nums;

	&:focus {
		outline: 2px solid $color-accent;
	}

	&:disabled {
		opacity: 0.35;
	}
}

// No spinner arrows, so that five-digit frequencies fit in narrow columns.
input[type="number"] {
	appearance: textfield;

	&::-webkit-inner-spin-button {
		appearance: none;
	}
}

.remove {
	display: inline-flex;
	padding: 0.35rem;
	border-radius: $border-radius-standard;
	cursor: pointer;

	&:hover {
		background: $color-button-hover;
	}
}

.saved {
	border-top: 1px solid $color-border;
	margin-top: 1.25rem;
	padding-top: 1rem;

	h3 {
		@include fontSize(15px);
		font-weight: 700;
		margin-bottom: 0.6rem;
	}
}

.preset-list {
	display: flex;
	flex-wrap: wrap;
	gap: 0.5rem;
	margin-bottom: 0.75rem;
}

.saved-preset {
	display: flex;
	border-radius: $border-radius-standard;
	background: $color-button;
	overflow: hidden;

	&.active {
		background: $color-accent;
	}

	button {
		display: inline-flex;
		align-items: center;
		padding: 0.5rem 0.75rem;
		@include fontSize(14px);
		font-weight: 600;
		cursor: pointer;

		&:hover {
			background: $color-button-hover;
		}
	}
}

.save {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 0.5rem;
}
</style>
