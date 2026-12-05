import { getRouterParam } from "h3"
import { Party } from "#server/models/party"
import { defineAuthenticatedEventHandler, requireAuthenticatedUser } from "#server/utils/auth"
import { getPartyForMember } from "#server/utils/parties"

export default defineAuthenticatedEventHandler(async (event) => {
	const user = await requireAuthenticatedUser(event)
	const party = await getPartyForMember(getRouterParam(event, "code") || "", user._id)
	if (String(party.hostId) === String(user._id)) await Party.deleteOne({ _id: party._id })
	else {
		party.memberIds = party.memberIds.filter((id: unknown) => String(id) !== String(user._id))
		await party.save()
	}
	return { left: true }
})
