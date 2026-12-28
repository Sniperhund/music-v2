---
type: subsystem
summary: Pages, layouts, shared UI primitives, styles and the client data-fetching/caching layer
entry_points:
  - app/composables/useApiFetch.ts
  - app/layouts/default.vue
  - app/app.vue
covers:
  - app/ui/
  - app/layouts/
  - app/styles/
  - app/pages/
  - app/utils/cfetch.ts
  - app/utils/requestCache.ts
  - app/utils/types.ts
  - app/utils/albumSliderData.ts
  - app/composables/useApiFetch.ts
  - app/app.vue
last_commit: d1b8ea8
edges:
  - to: auth type: depends_on reason: fetch helpers refresh the session on 401
---

- Client GETs through useApiFetch are cached 30s in utils/requestCache; after mutations call clearRequestCache() (and refreshNuxtData) or stale data is shown. useApiFetch and cfetch both refresh the session once on 401; plain $fetch does not. <!-- id:f5f1 -->
- Visual theme (user wants new UI to fit it): monochrome dark, transparent panels with 1px $color-border and $border-radius-standard, $color-button-hover on hover, $color-accent red used sparingly. app/pages/admin/index.vue tiles follow this. <!-- id:2840 -->
- /new data loads through utils/albumSliderData (sessionStorage cache plus shared in-flight promise, not requestCache). layouts/default.vue preloads it at browser idle and on hover/focus of the New button. Cover images are not preloaded. <!-- id:0112 -->
- The sidebar user menu (ui/Sidebar.vue) links to /settings; that page and its data belong to the user-settings node. <!-- id:a0fc -->
- Home section spacing is owned by app/pages/index.vue (`h1 ~ :deep(* + *)` margin-top 2rem). Home section components should not set their own outer vertical margins. <!-- id:5500 -->
- The /search page renders two row types: query results use components/Search/Row.vue, while its "Recently Played" list (tracks in localStorage, separate from the albums on /recently-played) uses components/Track/Row.vue with show-image and show-artist. Changes to how search entries look usually need both. <!-- id:03af -->
- Hover/focus data prefetch goes through prefetchRequest (utils/requestCache): components/Album/Card.vue for album pages, components/Artist/Name.vue for artist links. Artist names prefetch only /artists/:id, not the artist's albums or tracks (user's choice). <!-- id:7207 -->
- pages/artist/[id]/index.vue awaits only the artist; albums and tracks use lazy useApiFetch so client navigation doesn't block on them. Play/Shuffle stay disabled until tracks arrive, because playAlbum([]) would clear the current queue. <!-- id:7b69 -->
- pages/search.vue records search-click and search-miss activity; a query that extends or shortens the previous one counts as the same search. <!-- id:9f8c -->
- ui/Modal.vue without a width prop grows to fit its content, so a modal with long paragraphs spans the whole window (seen with the delete-data confirmation in components/Settings/YourData.vue). Setting a width needs the user's approval. <!-- id:3019 -->
- The main content scrolls inside ui/Sidebar.vue's own overflow-y container, not the window, so an IntersectionObserver needs scrollMargin (rootMargin does not reach into it); see pages/replay/[period].vue. <!-- id:d5bf -->
- Track.lyrics in app/utils/types.ts is {synced} or null; the text type is Lyrics, loaded through app/utils/lyrics.ts. <!-- id:4ba7 -->
- Admin-only UI is gated with composables/useIsAdmin.ts (reads the cached GET /user), for example the album verification icon on pages/album/[id].vue. <!-- id:a629 -->
- The user wants app/ui components (Button etc.) used instead of custom ones; AGENTS.md says so. <!-- id:f5a0 -->
- The app has no mobile layout (the sidebar keeps its width), and TrackRow's fixed grid columns hide the song title when its container is about 200px or less (seen at a 600px window). <!-- id:de8b -->
- Pages scroll inside main, so an absolutely positioned element (such as a visually hidden label) with no positioned ancestor escapes it and gives the whole window a second scrollbar. Seen with the listening chart, which now uses aria-label instead. <!-- id:7597 -->
- ui/Tooltip.vue is a positioned label (x and y in percent of the nearest positioned ancestor); the caller owns the hover state. The listening chart uses it, and draws its hover dot as a zero-length round-capped stroke so the stretched SVG keeps it circular. <!-- id:2008 -->
- ui/Tooltip.vue glides between positions by itself; wrap it in a <Transition> with opacity-0 from/to classes to fade it. The user wants such hover indicators animated, not popping. <!-- id:a323 -->
- A page that needs a child route moves to a folder (pages/admin/users/index.vue beside [id].vue), so it is not treated as a parent that requires NuxtPage. <!-- id:cf0d -->
- ui/LineChart.vue (formerly components/Listening/Chart.vue) is the shared line graph with hover tooltip, used by the listening page and the admin dashboard. Its height is --line-chart-height (default 8rem). <!-- id:ae38 -->
- useApiFetch data is shallow by default: pass deep: true if the page edits it in place, or nothing redraws. A page that derives state (e.g. a resume position) from the data during setup should also pass server: false, otherwise server and client render differently and hydration leaves attributes like a disabled button stuck. <!-- id:c06a -->
