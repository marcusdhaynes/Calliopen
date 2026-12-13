# Somniel Login

Canonical source: https://github.com/marcusdhaynes/Somniel/tree/main/public/somniel-login
Runtime panel: https://marcusdhaynes.github.io/Somniel/somniel-login/v1/panel.mjs
Runtime identity: https://marcusdhaynes.github.io/Somniel/somniel-login/v1/identity.mjs

Calliopen loads the canonical hosted Somniel Login panel + identity modules at
runtime (always latest, `?load=Date.now()`, no copied implementation, no
version pinning) from `src/somniel/SomnielLogin.tsx`, so future Somniel Login
changes propagate automatically. Google + Telegram are the enabled
providers; the panel grays out the rest.

Additive / Zero Disruption: The existing Firebase/Google sign-in (which provides the Google Drive access token used for book sync) and all local/Drive data are untouched; Somniel Login is the account sign-in surface alongside it.

OAuth round trip: provider buttons navigate to the Somniel portal callback
with a `#calliopen_oauth=1&origin=...&nonce=...&provider=...&challenge=...`
relay request (Seneternal/Marmalade pattern); the portal relay must return
the code to this app as `?calliopen_oauth=<nonce>&code=...`, which
`initSomnielLogin()` (called from the app entry point) exchanges via PKCE.
The portal-side relay entry for Calliopen lives in the Somniel repo
(`public/somniel-login/account/`) and is required for the round trip to
complete; session restore and the account view work without it once a
session exists. Per-app session key: `calliopen.somniel.session.v1`.
