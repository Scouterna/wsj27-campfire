import {
  casesSectionLabel,
  useCasesAccess,
  type CasesAccess,
} from "@scouterna/wsj27-campfire-cases"
import { HandbookOffline } from "@scouterna/wsj27-campfire-handbook"
import { materialSectionLabel } from "@scouterna/wsj27-campfire-material"
import { participantsSectionLabel } from "@scouterna/wsj27-campfire-participants"
import { pollsSectionLabel } from "@scouterna/wsj27-campfire-polls"
import {
  BookIcon,
  ChatIcon,
  FolderIcon,
  GaugeIcon,
  HomeIcon,
  ParticipantsIcon,
  SectionsProvider,
  unitsReveal,
  useRevealLookup,
  type AppPath,
} from "@scouterna/wsj27-campfire-ui"
import { hasAnyRole, leaderUnit, useRoles, type Role } from "@scouterna/wsj27-campfire-utils"
import { useCallback, type ReactElement, type ReactNode } from "react"

/**
 * One section the menus can offer, and the rule that grants it.
 */
export interface AppSection {
  /**
   * The icon beside or above the label.
   */
  readonly icon: ReactElement
  /**
   * The semantic name the icon crosses the bridge as, for a shell's tab bar.
   */
  readonly iconName: string
  /**
   * The id the screens' `tab` fields name.
   */
  readonly id: string
  /**
   * Whether the section is granted, by what is known of the signed-in person.
   */
  readonly isGranted: (grants: Grants) => boolean
  /**
   * The menu label, given the roles – a leader's participants section wears their own
   * unit's name.
   */
  readonly label: (roles: readonly Role[]) => string
  /**
   * The section's start screen.
   */
  readonly path: AppPath
}

/**
 * What a section can be granted by: the roles, the reveals as they stand – the lookup
 * answers by a reveal's id – and what the cases service lets the person do, which it
 * alone decides.
 */
export interface Grants {
  readonly cases: CasesAccess
  readonly isRevealed: (id: string) => boolean
  readonly roles: readonly Role[]
}

/**
 * The sections, in menu order: home for everyone, the participants, material, and
 * handbook sections for a leader and for any management function, the cases section
 * for whoever the cases service lets in, and Läget for a unit's leaders and the management.
 */
export const sections: readonly AppSection[] = [
  {
    icon: <HomeIcon />,
    iconName: "home",
    id: "home",
    isGranted: () => true,
    label: () => "Hem",
    path: "/",
  },
  {
    icon: <ParticipantsIcon />,
    iconName: "participants",
    id: "participants",
    // The reveal gates the section for everyone, so until the moment the contingent's
    // people are offered to nobody and the address answers as not found. A curtain,
    // not a lock – the service's own gates scope the data itself.
    isGranted: ({ isRevealed, roles }) =>
      hasAnyRole(roles, "leader", "cmt") && isRevealed(unitsReveal.id),
    label: participantsSectionLabel,
    path: "/participants",
  },
  {
    icon: <ChatIcon />,
    iconName: "chat",
    id: "cases",
    // Whoever the cases service offers a type to open, or lists a case for.
    isGranted: ({ cases }) => cases.isGranted,
    label: () => casesSectionLabel,
    path: "/cases",
  },
  {
    icon: <FolderIcon />,
    iconName: "folder",
    id: "material",
    // No reveal, because the material is not part of the surprise – only the card naming
    // a reader's own unit waits for it.
    isGranted: ({ roles }) => hasAnyRole(roles, "leader", "cmt"),
    label: materialSectionLabel,
    path: "/material",
  },
  {
    icon: <BookIcon />,
    iconName: "book",
    id: "handbook",
    isGranted: ({ roles }) => hasAnyRole(roles, "leader", "cmt"),
    label: () => "Handbok",
    path: "/handbook",
  },
  {
    icon: <GaugeIcon />,
    iconName: "gauge",
    id: "polls",
    // A unit's leaders answer Läget, and the contingent management schedules the polls.
    isGranted: ({ roles }) => leaderUnit(roles) !== undefined || hasAnyRole(roles, "cmt"),
    label: () => pollsSectionLabel,
    path: "/polls",
  },
]

/**
 * Whether the section a screen belongs to is granted – the one predicate the menus
 * filter with, the chrome resolves title, marked section, and back with, and the guard
 * mounts with, handed to them all through `SectionsProvider`. Fail closed on purpose – a
 * screen whose tab names no section is granted to nobody, so a typo hides a screen
 * loudly in development rather than publishing it to everyone.
 * @param tab The screen's declared section id.
 * @param grants What is known of the signed-in person.
 * @returns True when the named section is granted.
 */
export function isGranted(tab: string | undefined, grants: Grants): boolean {
  const section = sections.find((candidate) => candidate.id === tab)
  return section?.isGranted(grants) ?? false
}

export type SectionGrantsProps = {
  /**
   * The subtree that asks which sections are granted.
   */
  readonly children: ReactNode
}

/**
 * Hands the section rule down, live – a reveal opening or the cases service answering
 * changes every menu and guard under it at once.
 * @param props The subtree.
 * @returns The subtree, with the rule in scope.
 */
export function SectionGrants(props: SectionGrantsProps): ReactElement {
  const roles = useRoles()
  const isRevealed = useRevealLookup()
  const cases = useCasesAccess()
  const lookup = useCallback(
    (id: string) => isGranted(id, { cases, isRevealed, roles }),
    [cases, isRevealed, roles],
  )
  return (
    <SectionsProvider isGranted={lookup}>
      {/* Kept on the device from the start, whichever screen opens first, because the
        handbook is what its reader reaches for where there is no connection. */}
      {lookup("handbook") ? <HandbookOffline /> : null}
      {props.children}
    </SectionsProvider>
  )
}
