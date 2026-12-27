---
category: gotcha
subject: interactive-shell-and-browser-tests
---

The shell aliases cp to interactive mode, so overwriting hangs on a prompt: use `command cp -f` and </dev/null. .env points at a remote MongoDB, so test against a throwaway mongod and a copy of the repo (symlinked node_modules, `bun run build`), not the user's dev server.
