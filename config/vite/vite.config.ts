import react from "@vitejs/plugin-react"
import { fileURLToPath } from "node:url"
import { defineConfig, type Plugin } from "vite"
import { VitePWA } from "vite-plugin-pwa"

import { headCommit, readBuildVersion } from "../../scripts/release/history.ts"
import { isBuildVersion } from "../../scripts/release/version.ts"
import { checkout } from "../../scripts/worktree/checkout.ts"

// The repository root, resolved from this file's location, because Vite runs from
// whichever app was started.
const root = fileURLToPath(new URL("../..", import.meta.url))

/**
 * Reads one fact about the build from the environment, or from git when none is given.
 * An empty value counts as none, since a CI variable that was never set arrives as "".
 * Where git cannot answer – the image build and the dev container have no repository –
 * the fact is `unknown`, because a build that cannot say what it is still has to build.
 * @param fact - Where the fact comes from.
 * @param fact.name - The environment variable that hands the fact in, for the error.
 * @param fact.given - That variable's value.
 * @param fact.isValid - Tells whether a given value is well formed.
 * @param fact.example - A well-formed value, for the error.
 * @param fact.fromGit - Asks git for the fact, throwing when it cannot answer.
 * @returns The given value, git's answer, or `unknown`.
 * @throws {Error} When the environment gives a malformed value, so a mistake fails the
 *   dev server and the build alike before either does any work.
 */
function buildFact(fact: {
  readonly example: string
  readonly fromGit: () => string
  readonly given: string | undefined
  readonly isValid: (value: string) => boolean
  readonly name: string
}): string {
  const { example, fromGit, given, isValid, name } = fact
  if (given !== undefined && given !== "") {
    if (!isValid(given)) {
      throw new Error(`${name} must look like ${example} – got "${given}".`)
    }
    return given
  }
  try {
    return fromGit()
  } catch {
    return "unknown"
  }
}

// What this build is: a release's version, or the release it builds on and how many of
// the web's commits follow it, by the same rule the release scripts apply.
const version = buildFact({
  example: "2026.22.0 or 2026.22.0+3",
  fromGit: () => readBuildVersion("web", process.cwd()),
  given: process.env["CAMPFIRE_VERSION"],
  isValid: isBuildVersion,
  name: "CAMPFIRE_VERSION",
})
// The full SHA, so the commit is unambiguous wherever it is read; anything shown on
// screen shortens it.
const commit = buildFact({
  example: "a full 40-character commit SHA",
  fromGit: () => headCommit(process.cwd()),
  given: process.env["CAMPFIRE_COMMIT"],
  isValid: (value) => /^[0-9a-f]{40}$/.test(value),
  name: "CAMPFIRE_COMMIT",
})

/**
 * Writes the build's version and commit into the page head as `campfire-version` and
 * `campfire-commit` meta tags.
 * @returns The plugin that adds the tags to `index.html`.
 */
function campfireBuild(): Plugin {
  return {
    name: "campfire-build",
    // Meta tags rather than globals, so the bundle stays the same whatever the build is
    // called, and a person in the browser's console or a Playwright walk can read which
    // build is running without the application's help.
    transformIndexHtml: () => [
      { tag: "meta", attrs: { name: "campfire-version", content: version }, injectTo: "head" },
      { tag: "meta", attrs: { name: "campfire-commit", content: commit }, injectTo: "head" },
    ],
  }
}

// Vite's configuration, kept in config/ with every other tool's rather than in the app
// that uses it (ADR 006). Vite resolves `root` from the working directory rather than
// from this file's location, so `index.html`, `src/`, and `build.outDir` below all stay
// relative to whichever app was started – which is what lets one file serve them all.
export default defineConfig(({ command }) => ({
  // Vite's default is "public" – named "assets" here instead, so a favicon or an
  // icon that never passes through the bundler still reads as project vocabulary
  // rather than a framework convention.
  publicDir: "assets",

  plugins: [
    react(),
    campfireBuild(),

    // The PWA: a manifest so Campfire installs from the browser, and a generated
    // service worker that precaches the built shell. The cache is what makes a
    // back-forward navigation that misses the bfcache reload instantly instead of
    // refetching, and what keeps the app opening with no network at all.
    VitePWA({
      // A new deploy replaces the cached shell on the next visit, with no prompt.
      registerType: "autoUpdate",

      // Registered by an injected script rather than a virtual module import, so tsc
      // never has to resolve a module that only Vite knows about.
      injectRegister: "script-defer",

      workbox: {
        // Stated because the plugin does not derive them from `registerType` here. Without
        // them the generated worker skips waiting only on a SKIP_WAITING message nothing
        // sends, and a deploy waits until every tab is closed. With them a new worker takes
        // over as soon as it installs, which fires the `controllerchange` the application's
        // own update wiring answers with one reload.
        clientsClaim: true,
        skipWaiting: true,

        // The `otf` is the display face as a document reads it, kept so a PDF can be made
        // with no network, as the rest of the application works.
        globPatterns: ["**/*.{js,css,html,svg,png,ico,woff2,otf}"],
        // The worker answers every navigation with the precached shell, which is right
        // for a screen and wrong for anything else the ingress serves on this origin –
        // sign-in and sign-out are full-page navigations to /api/auth, and the CMS lives
        // under /services/cms. A shell served in their place means they work only until
        // the worker is installed – on a browser's very first visit, and never again.
        navigateFallbackDenylist: [/^\/_services\//, /^\/api\//, /^\/services\//],
      },

      manifest: {
        name: "Campfire",
        short_name: "Campfire",
        description:
          "Digitalt hem för ledarna och kontingentledningen i Sveriges kontingent till WSJ27 i Polen.",
        lang: "sv",
        // The identity, the entry, and the boundary, stated rather than inferred. An
        // absent `id` defaults to `start_url`, so moving the entry later would read as
        // a different app and leave a second install behind; an absent `scope` defaults
        // to the entry's directory, which is right here and says nothing.
        id: "/",
        start_url: "/",
        scope: "/",
        display: "standalone",
        theme_color: "#215262",
        // The design system's paper, so the splash an installed PWA shows before first
        // paint continues the page.
        background_color: "#f4f2ec",
        icons: [
          { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
        ],
      },
    }),
  ],

  build: {
    // Inside the app rather than at the repository root, so the app's own `clean` script
    // can remove its output without reaching upward.
    outDir: ".build",
    emptyOutDir: true,
    // Two chunks are far past Vite's default, each split off so only who asks for it
    // loads it: the map library, its worker, and the postorter, for a unit's card, and
    // what sets the handbook as a PDF, for a reader who downloads one. Raised just past
    // the larger rather than silenced, so any other chunk that grows toward their size
    // still warns.
    chunkSizeWarningLimit: 1250,
  },

  server: {
    // Every interface, IPv4 included, so every host can reach the server – a browser
    // via 127.0.0.1, the Android emulator via 10.0.2.2 (an alias for the host's IPv4
    // loopback), and a real phone via the machine's LAN address. The cost is that the
    // server is visible on the local network while it runs.
    host: true,

    // The checkout's own port for the web, from config/ports/ports.txt. It is read only
    // where a dev server is about to listen, so a build still runs in a worktree that
    // has no ports yet – and never under Vitest, which calls itself a server and starts
    // none.
    ...(command === "serve" &&
      process.env["VITEST"] === undefined && { port: checkout(root).ports.web }),

    // The checkout's front door proxies here, and a port that quietly shifted would read
    // as the whole app being down. Caddy routes the back-end paths, with no proxy here,
    // so this server serves the application and nothing else.
    strictPort: true,
  },

  resolve: {
    // A workspace library is a symlink, so React resolved from inside one can be a
    // different copy from React resolved by the app. Two copies of React is the class of
    // bug that shows up as hooks failing for no visible reason.
    dedupe: ["react", "react-dom"],
  },
}))
