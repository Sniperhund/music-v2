// Per-user settings, stored in the database so they follow the user across clients.
// Add a setting by giving it a default here; the API only accepts keys listed here,
// with a value of the same primitive type as the default.
export const DEFAULT_USER_SETTINGS = {} satisfies Record<string, boolean | number | string>

export type UserSettings = typeof DEFAULT_USER_SETTINGS
