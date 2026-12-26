import { cfetch } from "@/utils/cfetch"
import { clearRequestCache } from "@/utils/requestCache"
import { DEFAULT_USER_SETTINGS, type UserSettings } from "#shared/utils/settings"

export function useUserSettings() {
	const { data, status, error, refresh } = useApiFetch<UserSettings>("/user/settings")
	const settings = computed<UserSettings>(() => ({ ...DEFAULT_USER_SETTINGS, ...data.value }))

	const updateSettings = async (changes: Partial<UserSettings>) => {
		const saved = await cfetch<UserSettings>("/user/settings", { method: "PATCH", data: changes })
		clearRequestCache()
		data.value = saved
	}

	return { settings, status, error, refresh, updateSettings }
}
