/**
 * The configuration wsj27-auth-api runs with.
 */
export interface Settings {
  readonly accessTokenTtlSeconds: number
  readonly allowedRedirectDomains: readonly string[]
  readonly audience: string
  readonly insecureCookies: boolean
  readonly oidcClientId: string
  readonly publicUrl: string
}

// The main checkout's origin, which only the tests fall back to, because the mock
// refuses to start without being told its own.
const mainOrigin = "http://localhost:8000"

/**
 * The origin a browser reaches the mock at, without a trailing slash – the checkout's own, told by
 * whatever started the mock, since each checkout on a machine answers at an address of its own.
 */
export const origin = (process.env["CAMPFIRE_ORIGIN"] ?? mainOrigin).replace(/\/$/, "")

/**
 * Builds the configuration wsj27-auth-api runs with in the dev environment,
 * `config/environments/dev/compose.yaml` – the environment the local one stands in for, so a
 * redirect check, a cookie attribute, or a token lifetime here is the one a developer meets on
 * `pnpm start:dev`. Each comment names the service's own setting. Those that name an address
 * follow the checkout, as they do there – though here a worktree signs in at its own name, where
 * the dev environment sends it by way of the main checkout's origin, because the stand-in has no
 * registered return address to hold it to.
 * @param at The origin a browser reaches the mock at, without a trailing slash.
 * @returns The settings.
 */
export function settingsAt(at: string): Settings {
  return {
    // ACCESS_TOKEN_TTL_SECONDS, left at the service's default.
    accessTokenTtlSeconds: 300,
    // ALLOWED_REDIRECT_DOMAINS, the hosts login and logout may send a browser back to.
    allowedRedirectDomains: [new URL(at).host],
    // AUDIENCE, left at the service's default.
    audience: "wsj27",
    // INSECURE_COOKIES, set because the stack is plain http, so no cookie is marked Secure.
    insecureCookies: true,
    // OIDC_CLIENT_ID, the client the service is registered as at ScoutID.
    oidcClientId: "wsj27-auth",
    // PUBLIC_URL, with the one trailing slash the service normalizes it to.
    publicUrl: `${at}/api/auth/`,
  }
}

/**
 * The settings this mock runs with, at the origin it was started for.
 */
export const settings: Settings = settingsAt(origin)
