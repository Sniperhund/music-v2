export const useIsAdmin = () => {
	const { data: user } = useApiFetch<{ role?: string }>("/user")
	return computed(() => user.value?.role === "admin")
}
