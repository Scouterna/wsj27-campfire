import { useState } from "react"

/**
 * Where the overview's fold is kept on the device. A device setting rather than the person's,
 * so it stays when the cache is wiped at a change of who is signed in.
 */
const foldedKey = "campfire.polls.overview-folded"

function isStoredFolded(): boolean {
  try {
    return localStorage.getItem(foldedKey) === "true"
  } catch {
    return false
  }
}

/**
 * Whether the Läget overview is folded on this device, and the way to fold or unfold it.
 * Where storage refuses, the fold lasts for the visit.
 * @returns Whether it is folded, and the toggle.
 */
export function useFolded(): { readonly isFolded: boolean; readonly toggle: () => void } {
  const [isFolded, setFolded] = useState(isStoredFolded)
  const toggle = (): void => {
    const isNowFolded = !isFolded
    setFolded(isNowFolded)
    try {
      localStorage.setItem(foldedKey, String(isNowFolded))
    } catch {
      // Folded for this visit only.
    }
  }
  return { isFolded, toggle }
}
