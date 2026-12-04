import { expect, test, type Page } from "@playwright/test"

// The today card on the start screen. Its plan comes from Airtable through the mock, which
// the walks cannot reach, so each page answers the plan from a fixture instead – the shape
// the mock answers, for the seeded leader's unit. The trip is in 2027, so each page also
// pretends the moment with the journey's development key.

/**
 * A day in Riga for unit 1 – the ferry there, a morning and an afternoon, the night – and a
 * delay posted that morning.
 */
const plan = {
  exceptions: [],
  items: [
    {
      end: "2027-07-22T04:00:00.000Z",
      id: "recS1",
      kind: "Travel",
      start: "2027-07-21T19:30:00.000Z",
      title: "Stena Line Nynäshamn–Ventspils",
      units: ["avdelning-1"],
    },
    {
      end: "2027-07-22T09:00:00.000Z",
      id: "recA1",
      kind: "Activity",
      part: "FM",
      place: { city: "Riga", name: "Riga", timeZone: "Europe/Riga" },
      start: "2027-07-22T06:00:00.000Z",
      title: "Kemeri Barfotavandring",
      units: ["avdelning-1"],
    },
    {
      end: "2027-07-22T14:00:00.000Z",
      id: "recA2",
      kind: "Activity",
      part: "EM",
      place: { city: "Riga", name: "Riga", timeZone: "Europe/Riga" },
      start: "2027-07-22T10:00:00.000Z",
      title: "Mosse",
      units: ["avdelning-1"],
    },
    {
      end: "2027-07-23T04:00:00.000Z",
      id: "recN1",
      kind: "Overnight",
      place: { city: "Riga", name: "Riga", timeZone: "Europe/Riga" },
      start: "2027-07-22T18:00:00.000Z",
      title: "Natt i Riga",
      units: ["avdelning-1"],
    },
  ],
  notes: [],
  units: [{ key: "avdelning-1", kind: "avdelning", name: "Avdelning 1 · Björnen", number: 1 }],
  updates: [
    {
      id: "recX1",
      items: [],
      kind: "Delay",
      posted: "2027-07-22T05:00:00.000Z",
      title: "Bussen till Kemeri går en halvtimme senare",
      units: ["avdelning-1"],
    },
  ],
}

/**
 * Opens the curtain, pretends the moment, and answers the plan from the fixture.
 * @param page The page, before it navigates.
 * @param now The moment to pretend, as the development key holds it.
 * @returns How many times the page asked for the plan.
 */
async function prepare(page: Page, now: string): Promise<() => number> {
  await page.addInitScript((moment) => {
    localStorage.setItem("campfire-reveal", JSON.stringify(["units"]))
    localStorage.setItem("campfire-now", moment)
  }, now)
  let asked = 0
  await page.route("**/api/journey/plan", async (route) => {
    asked += 1
    await route.fulfill({ json: plan })
  })
  return () => asked
}

/**
 * Signs in from the sign-in screen by picking a persona in the stand-in's picker.
 * @param page The page standing on the sign-in screen.
 * @param persona The persona to pick, by the name the stand-in lists them under.
 */
async function signInAs(page: Page, persona: string): Promise<void> {
  await page.getByRole("button", { name: "Logga in med ScoutID" }).click()
  await page.getByRole("link", { name: persona }).click()
}

test("shows a leader their unit's day, by its parts, with tonight and the news", async ({
  page,
}) => {
  await prepare(page, "2027-07-22T05:30:00Z")
  await page.goto("/")
  await signInAs(page, "Lars Lindberg")

  const card = page.getByRole("link", { name: "Öppna dagens plan" })
  await expect(card.getByRole("heading", { level: 2, name: "I dag" })).toBeVisible()
  await expect(card.getByText("torsdag 22 juli · Riga")).toBeVisible()
  await expect(card.getByText("Försening")).toBeVisible()
  await expect(card.getByText("Bussen till Kemeri går en halvtimme senare")).toBeVisible()

  // The plan gives parts of the day rather than times, and the card says so.
  const rows = card.getByRole("listitem")
  await expect(rows).toHaveText([
    /Förmiddag\s*Kemeri Barfotavandring/,
    /Eftermiddag\s*Mosse/,
    /I natt\s*Natt i Riga/,
  ])

  // The whole card opens the unit's journey.
  await card.click()
  await expect(page).toHaveURL(/\/journey$/)
})

test("shows the first day ahead in the week before it", async ({ page }) => {
  await prepare(page, "2027-07-17T08:00:00Z")
  await page.goto("/")
  await signInAs(page, "Lars Lindberg")

  const card = page.getByRole("link", { name: "Öppna dagens plan" })
  await expect(card.getByRole("heading", { level: 2, name: "Om 4 dagar" })).toBeVisible()
  await expect(card.getByText("Stena Line Nynäshamn–Ventspils")).toBeVisible()
})

test("asks for no plan and shows no card outside the trip", async ({ page }) => {
  const asked = await prepare(page, "2027-06-01T08:00:00Z")
  await page.goto("/")
  await signInAs(page, "Lars Lindberg")

  await expect(page.getByRole("heading", { level: 2, name: "Resan" })).toBeVisible()
  await expect(page.getByRole("link", { name: "Öppna dagens plan" })).toHaveCount(0)
  expect(asked()).toBe(0)
})

test("keeps the card a leader's alone", async ({ page }) => {
  await prepare(page, "2027-07-22T05:30:00Z")
  await page.goto("/")
  await signInAs(page, "Patrik Ply")

  await expect(page.getByRole("heading", { level: 2, name: "Resan" })).toBeVisible()
  await expect(page.getByRole("link", { name: "Öppna dagens plan" })).toHaveCount(0)
})
