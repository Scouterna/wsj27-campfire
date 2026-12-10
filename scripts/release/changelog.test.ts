import { describe, expect, it } from "vitest"

import { changelog } from "./changelog.ts"

const sha = (digit: string): string => digit.repeat(40)

describe("a release's notes", () => {
  it("groups every commit by what it earned, keeping the order within each group", () => {
    const notes = changelog([
      { sha: sha("1"), subject: "docs: explain the list" },
      { sha: sha("2"), subject: "fix: mend the list" },
      { sha: sha("3"), subject: "feat: add a report" },
      { sha: sha("4"), subject: "revert: undo the chart" },
      { sha: sha("5"), subject: "refactor!: rename the module" },
      { sha: sha("6"), subject: "Merge branch 'main'" },
    ])

    expect(notes).toBe(
      [
        "## Features",
        "",
        "- feat: add a report (3333333)",
        "- **Breaking:** refactor!: rename the module (5555555)",
        "",
        "## Fixes",
        "",
        "- fix: mend the list (2222222)",
        "- revert: undo the chart (4444444)",
        "",
        "## Other",
        "",
        "- docs: explain the list (1111111)",
        "- Merge branch 'main' (6666666)",
        "",
      ].join("\n"),
    )
  })

  it("shows a subject as written, escaping what Markdown would read as markup", () => {
    expect(
      changelog([
        { sha: sha("b"), subject: "fix: render <Sheet> under the *bar* in a_b [x] `y` & z" },
      ]),
    ).toBe(
      String.raw`## Fixes

- fix: render \<Sheet\> under the \*bar\* in a\_b \[x\] \`y\` \& z (bbbbbbb)
`,
    )
  })

  it("leaves out a group with no commits", () => {
    expect(changelog([{ sha: sha("a"), subject: "fix: a" }])).toBe(
      "## Fixes\n\n- fix: a (aaaaaaa)\n",
    )
  })

  it("is empty when there are no commits", () => {
    expect(changelog([])).toBe("")
  })
})
