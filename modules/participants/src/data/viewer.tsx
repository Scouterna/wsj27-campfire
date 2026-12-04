import { hasAnyRole, leaderUnit, useUser, type User } from "@scouterna/wsj27-campfire-utils"
import { createContext, useContext, useMemo, type ReactElement, type ReactNode } from "react"

/**
 * Who is reading the list of participants, as the participants service's gates see them.
 * Every query in this module reads it, because the service has no "give me what I may
 * see" endpoint and the client has to ask for the right things.
 */
export interface Viewer {
  /**
   * The signed-in person's member number – the key of their own record, and empty when
   * nobody is signed in.
   */
  readonly memberNo: string
  /**
   * The unit a leader may read in full. Undefined for everyone else.
   */
  readonly unitNumber?: number
  /**
   * Whether the whole contingent is theirs to read – the contingent management.
   */
  readonly readsEveryone: boolean
  /**
   * Whether health answers are theirs to read beyond their own unit – the health grants
   * the participants service recognizes.
   */
  readonly readsHealth: boolean
}

/**
 * The viewer before anyone has signed in. Every query is disabled under it, so a screen
 * mounted outside a session asks the network nothing.
 */
const nobody: Viewer = { memberNo: "", readsEveryone: false, readsHealth: false }

/**
 * Who is reading, distilled from the signed-in identity: a leader's own unit, the contingent
 * management's everyone, and whether health answers are theirs to read beyond that unit.
 * @param user The signed-in person.
 * @returns The viewer.
 */
function viewerOf(user: User): Viewer {
  const unitNumber = leaderUnit(user.roles)
  return {
    memberNo: user.memberNo,
    readsEveryone: hasAnyRole(user.roles, "cmt"),
    readsHealth: hasAnyRole(user.roles, "health", "healthGrant"),
    ...(unitNumber !== undefined && { unitNumber }),
  }
}

// Undefined outside a provider, which leaves the viewer to the signed-in person.
const ViewerContext = createContext<Viewer | undefined>(undefined)

/**
 * The viewer to hold, and the subtree that reads as them.
 */
export interface ViewerProviderProps {
  /**
   * The subtree whose reads run as this viewer – in practice the whole signed-in
   * application.
   */
  readonly children: ReactNode
  /**
   * Who is reading, distilled from the signed-in identity.
   */
  readonly viewer: Viewer
}

/**
 * Puts a viewer of its own where this module's hooks read it, in place of the signed-in
 * person – for a story, which has nobody signed in.
 * @param props The viewer, and the subtree that reads as them.
 * @returns The subtree, with the viewer in scope.
 */
export function ViewerProvider(props: ViewerProviderProps): ReactElement {
  return <ViewerContext.Provider value={props.viewer}>{props.children}</ViewerContext.Provider>
}

/**
 * The viewer the nearest provider holds, or else the signed-in person, or nobody before
 * sign-in resolves – a hook rendered then must read as "ask nothing" rather than throw.
 * There is exactly one signed-in person per session, which is what lets the query keys
 * stay constant.
 * @returns Who is reading.
 */
export function useViewer(): Viewer {
  const held = useContext(ViewerContext)
  const user = useUser()
  const signedIn = useMemo(() => (user === undefined ? nobody : viewerOf(user)), [user])
  return held ?? signedIn
}
