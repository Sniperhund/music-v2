---
category: workflow
subject: screenshot-authed-pages
---

To screenshot signed-in pages without credentials: headless google-chrome-stable over CDP, mock /api/auth/session, /api/user and page APIs with Fetch.enable (only fulfil pathnames starting with "/api/": Vite module URLs can contain /api/ too; let /api/_nuxt_icon through or icons vanish), load /auth/signin (skips auth middleware; /auth/register no longer exists), then client-side $router.push to the page. Data shown is fake.
