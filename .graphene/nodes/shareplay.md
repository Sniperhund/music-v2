---
type: subsystem
summary: Listening parties: join codes, host-authoritative WebSocket state sync and party UI
entry_points:
  - server/api/parties/[code]/socket.get.ts
  - app/components/Player/Party.vue
covers:
  - server/api/parties/
  - server/utils/parties.ts
  - server/models/party.ts
  - app/components/Player/Party.vue
last_commit: e994907be652093f9dc8fddbdff2c54f7cbe638d
edges:
  - to: player type: depends_on reason: uses syncPartySnapshot and syncPartyProgress
  - to: auth type: depends_on reason: socket upgrade reads the session cookie
---

- Room snapshots and peers live in process memory, so parties work on a single server instance only. Only the host's messages are applied; the host sends state every 250ms, and the server sends a full 'state' when current track or queue changes, otherwise a light 'progress'. <!-- id:08b1 -->
- Party.vue is mounted floating from app.vue when nothing is playing and elsewhere with the player; the party code is kept in useState so a remount reconnects. The socket upgrade reads only the musicSession cookie and does not refresh an expired session. <!-- id:18dd -->
- app/components/Player/Party.vue wraps its Teleport-to-body markup in ClientOnly, so the party UI is not server-rendered. <!-- id:d469 -->
