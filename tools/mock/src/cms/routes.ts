import { readFileSync } from "node:fs"

import { Hono } from "hono"

import handbook from "../../seed/handbook.json" with { type: "json" }
import { origin } from "../settings.ts"

// The origin the seed's own addresses are written on, as the CMS writes its files'
// addresses on the origin it is deployed at.
const seedOrigin = "http://localhost:8000"

/**
 * The CMS's uploaded files the seed names, by file name, read once at start.
 */
const media: ReadonlyMap<string, { readonly body: Uint8Array; readonly type: string }> = new Map([
  [
    "image4-756x373.webp",
    {
      body: readFileSync(new URL("../../static/cms/image4-756x373.webp", import.meta.url)),
      type: "image/webp",
    },
  ],
])

/**
 * The moment the seed's pages were saved as of. Their change notes are written days
 * before it – one for each stretch a change fades through, from today to past news – and
 * answered as that many days before now, so the handbook always has news of every age,
 * whatever day it is read.
 */
const seededAt = Date.parse("2026-09-25T12:00:00.000Z")

const dayMs = 24 * 60 * 60 * 1000

/**
 * Moves every address the seed wrote on its own origin to another, so a picture loads from the
 * address the page did. An address elsewhere – a link out of the handbook – is left alone.
 * @param value Any part of the seed.
 * @param at The origin to move the addresses to.
 * @returns The same shape, with each `url` on the seed's origin rewritten.
 */
function moved(value: unknown, at: string): unknown {
  if (Array.isArray(value)) {
    return value.map((item: unknown) => moved(item, at))
  }
  if (typeof value !== "object" || value === null) {
    return value
  }
  return Object.fromEntries(
    Object.entries(value).map(([key, inner]: [string, unknown]) => [
      key,
      key === "url" && typeof inner === "string" && inner.startsWith(`${seedOrigin}/`)
        ? `${at}${inner.slice(seedOrigin.length)}`
        : moved(inner, at),
    ]),
  )
}

/**
 * The seeded handbook as the CMS would answer it now: every page's change note and last
 * save moved forward by the whole days since the seed's moment, so two reads the same
 * day answer the same moments, and every file's address on the origin the mock answers at.
 * @param now The clock's moment, in milliseconds.
 * @param at The origin a browser reaches the mock at.
 * @returns The listing.
 */
function handbookAt(now: number, at: string): typeof handbook {
  const shift = Math.floor((now - seededAt) / dayMs) * dayMs
  const later = (moment: string): string => new Date(Date.parse(moment) + shift).toISOString()
  const pages = at === seedOrigin ? handbook : (moved(handbook, at) as typeof handbook)
  return {
    ...pages,
    docs: pages.docs.map((page) => ({
      ...page,
      changeNoteAt: later(page.changeNoteAt),
      updatedAt: later(page.updatedAt),
    })),
  }
}

/**
 * Builds `/services/cms`: the two reads Campfire makes of the CMS. The page listing with
 * its chapters populated answers with the seeded handbook, dated from now, and the CMS
 * publishes it openly, so it takes no session. Its query – depth, limit, and sort – is
 * not read, because the seed is always the whole handbook in one page, and the reader
 * orders the pages itself. An uploaded file answers by its name, as openly, and a name
 * the seed does not carry is not found.
 * @param now The clock, in milliseconds.
 * @param at The origin a browser reaches the mock at, this mock's own unless given.
 * @returns The routes, ready to be mounted at `/services/cms`.
 */
export function cmsRoutes(now: () => number, at: string = origin): Hono {
  const router = new Hono()
  router.get("/api/info-page", (context) => context.json(handbookAt(now(), at)))
  router.get("/api/media/file/:name", (context) => {
    const file = media.get(context.req.param("name"))
    if (file === undefined) {
      return context.json({ errors: [{ message: "Not Found" }] }, 404)
    }
    return context.body(new Uint8Array(file.body), 200, { "Content-Type": file.type })
  })
  return router
}
