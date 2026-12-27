<script setup lang="ts">
import type { Field } from "~/components/Admin/ModalForm.vue"
import type { Row } from "~/ui/Table.vue"

type ManagedUser = {
	_id: string
	name: string
	email: string
	role: "user" | "admin"
	verified: boolean
	createdAt: string
}
type UserForm = Omit<ManagedUser, "role"> & { adminAccess: boolean; password?: string }

const { data, refresh } = useApiFetch<ManagedUser[]>("/admin/users")
const toast = useToast()
const showModal = ref(false)
const item = ref<UserForm | undefined>()
const tableRows: Row[] = [
	{ name: "_id", displayName: "ID" },
	{ name: "name", displayName: "Name" },
	{ name: "email", displayName: "Email" },
	{ name: "role", displayName: "Role" },
	{ name: "verified", displayName: "Verified" },
	{ name: "createdAt", displayName: "Joined" },
	{ name: "action" },
]
const modalFields: Field[] = [
	{ key: "name", label: "Name" },
	{ key: "email", label: "Email", type: "text" },
	{ key: "adminAccess", label: "Admin access", type: "checkbox" },
	{ key: "verified", label: "Verified", type: "checkbox" },
	{
		key: "password",
		label: "Password (at least 8 characters)",
		type: "password",
		visibleWhen: (value) => !value._id,
	},
]

const edit = (user: ManagedUser) => {
	item.value = { ...user, adminAccess: user.role === "admin" }
	showModal.value = true
}

const add = () => {
	item.value = undefined
	showModal.value = true
}

const save = async (value: Partial<UserForm>) => {
	try {
		const payload = {
				name: value.name,
				email: value.email,
				role: value.adminAccess ? "admin" : "user",
				verified: value.verified,
				password: value.password,
		}
		if (value._id) {
			await cfetch("/admin/user", {
				method: "PATCH",
				params: { id: value._id },
				data: payload,
			})
			toast.show("User updated successfully", "success")
		} else {
			await cfetch("/admin/user", { method: "POST", data: payload })
			toast.show("User added successfully", "success")
		}
		await refresh()
		return true
	} catch (error: any) {
		toast.show(error?.data?.message || "Failed to update user", "error")
		return false
	}
}

const remove = async (user: ManagedUser) => {
	if (!window.confirm(`Delete user “${user.name}” (${user.email})?`)) return
	try {
		await cfetch("/admin/user", { method: "DELETE", params: { id: user._id } })
		toast.show("User deleted successfully", "success")
		await refresh()
	} catch (error: any) {
		toast.show(error?.data?.message || "Failed to delete user", "error")
	}
}

useHead({ title: "Admin - Users" })
definePageMeta({ layout: "admin", middleware: "admin" })
</script>

<template>
	<h1 class="title">Manage users</h1>
	<p class="description">Update account details, access level, and verification status.</p>
	<Button class="add-button" @click="add">Add a user</Button>
	<Table :rows="tableRows" :data="data" search pagination class="table">
		<template #verified="{ item: user }">
			<p>{{ user.verified ? "Yes" : "No" }}</p>
		</template>
		<template #createdAt="{ item: user }">
			<p>{{ new Date(user.createdAt).toLocaleDateString() }}</p>
		</template>
		<template #action="{ item: user }">
			<div class="action">
				<Button type="link" :to="`/admin/users/${user._id}`">Listening</Button>
				<Button @click="edit(user)">Edit</Button>
				<Button @click="remove(user)">Delete</Button>
			</div>
		</template>
	</Table>
	<AdminModalForm
		v-model:open="showModal"
		@save="save"
		:fields="modalFields"
		:item="item"
		title="Edit user"
	/>
</template>

<style lang="scss" scoped>
@use "@/styles/util" as *;

.title {
	@include fontSize(24px);
	margin-bottom: 0.4rem;
}

.description {
	margin-bottom: 0.8rem;
}

.add-button {
	margin-bottom: 0.8rem;
}

.action {
	display: flex;
	flex-wrap: wrap;
	gap: 0.2rem;
}
</style>
