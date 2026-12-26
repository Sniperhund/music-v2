import { cfetch } from "@/utils/cfetch"
import { clearRequestCache } from "@/utils/requestCache"
import { DEFAULT_USER_SETTINGS, type UserSettings } from "#shared/utils/settings"

const SAVE_DELAY_MS = 400
let pendingChanges: Partial<UserSettings> = {}
let saveTimer: ReturnType<typeof setTimeout> | undefined

export function useUserSettings() {
	const { data, status, error, refresh } = useApiFetch<UserSettings>("/user/settings")
	const settings = computed<UserSettings>(() => ({ ...DEFAULT_USER_SETTINGS, ...data.value }))
	const loaded = computed(() => Boolean(data.value))
	const { show } = useToast()

	const save = async () => {
		const changes = pendingChanges
		pendingChanges = {}
		try {
			await cfetch<UserSettings>("/user/settings", { method: "PATCH", data: changes })
			clearRequestCache()
		} catch {
			show("Your settings could not be saved.", "error")
			clearRequestCache()
			await refresh()
		}
	}

	// Applies changes immediately and saves them once they stop arriving, e.g. while dragging a slider.
	const updateSettings = (changes: Partial<UserSettings>) => {
		data.value = { ...settings.value, ...changes }
		pendingChanges = { ...pendingChanges, ...changes }
		clearTimeout(saveTimer)
		saveTimer = setTimeout(save, SAVE_DELAY_MS)
	}

	return { settings, loaded, status, error, refresh, updateSettings }
}
