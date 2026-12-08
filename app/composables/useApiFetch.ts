import type { UseFetchOptions } from "#app"
import defu from "defu"
import { cachedRequest } from "@/utils/requestCache"

export function useApiFetch<DataT = any, ErrorT = any>(
	url: string | Request | Ref<string | Request> | (() => string | Request),
	options?: UseFetchOptions<DataT, ErrorT>,
	authorize: boolean = true,
): ReturnType<typeof useFetch<DataT, ErrorT>> {
	const { refreshSession } = useAuth()
	const authenticatedRequest = async (request: string | Request, requestOptions: Record<string, any> = {}) => {
		try {
			return await cachedRequest(request, { ...requestOptions, retry: 0 })
		} catch (error: any) {
			if (!authorize || error?.response?.status !== 401) throw error

			const refreshed = await refreshSession()
			if (!refreshed.ok) throw error

			const retryOptions: Record<string, any> = { ...requestOptions, retry: 0 }
			if (import.meta.server && refreshed.sessionCookie) {
				const headers = new Headers(requestOptions.headers as HeadersInit)
				const cookies = (headers.get("cookie") ?? "")
					.split(";")
					.map((cookie) => cookie.trim())
					.filter((cookie) => cookie && !cookie.startsWith("musicSession="))
				cookies.push(refreshed.sessionCookie)
				headers.set("cookie", cookies.join("; "))
				retryOptions.headers = headers
			}
			return await cachedRequest(request, retryOptions)
		}
	}

	const defaults: UseFetchOptions<DataT, ErrorT> = {
		// The migrated API lives in this Nuxt app under server/api.
		baseURL: "/api",

		retry: import.meta.server ? 1 : 0,
		retryDelay: 0,
		retryStatusCodes: [401],

		headers: {},
		...(import.meta.client ? { $fetch: authenticatedRequest as any } : {}),
		onResponseError: async ({ response, options }) => {
			// During SSR, Nuxt's request-aware fetcher bypasses the custom client
			// fetcher above, so refresh the session before ofetch retries once.
			if (import.meta.server && response.status === 401 && authorize) {
				const refreshed = await refreshSession()
				if (!refreshed.ok || !refreshed.sessionCookie) return

				const headers = new Headers(options.headers as HeadersInit)
				const cookies = (headers.get("cookie") ?? "")
					.split(";")
					.map((cookie) => cookie.trim())
					.filter((cookie) => cookie && !cookie.startsWith("musicSession="))
				cookies.push(refreshed.sessionCookie)
				headers.set("cookie", cookies.join("; "))
				options.headers = headers
			}
		},
	}

	const config: UseFetchOptions<DataT, ErrorT> = defu(options ?? {}, defaults)

	// @ts-ignore
	return useFetch<DataT, ErrorT>(url, config)
}
