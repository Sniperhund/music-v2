---
category: gotcha
subject: new-component-stale-dev-server
---

After adding a component while `bun run dev` is running, the client build of a page can keep resolveComponent("Name") (SSR renders it, then it vanishes on hydration with "Failed to resolve component"). Touch the file that uses it to recompile, or restart the dev server.
