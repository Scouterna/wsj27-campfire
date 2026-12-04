import {
  authenticationRoutes,
  currentUser,
  keepSessionAlive,
  SignInScreen,
  signOut,
  SignOutProvider,
  subscribeToSession,
  watchExpiry,
} from "@scouterna/wsj27-campfire-authentication"
import { casesRoutes, casesWidgets, useCasesAccess } from "@scouterna/wsj27-campfire-cases"
import { handbookRoutes } from "@scouterna/wsj27-campfire-handbook"
import { HomeScreen } from "@scouterna/wsj27-campfire-home"
import { host, sendToShell } from "@scouterna/wsj27-campfire-host"
import { journeyWidgets } from "@scouterna/wsj27-campfire-journey"
import { materialRoutes } from "@scouterna/wsj27-campfire-material"
import {
  participantsRoutes,
  participantsWidgets,
  ViewerProvider,
  type Viewer,
} from "@scouterna/wsj27-campfire-participants"
import {
  Button,
  Card,
  cmtAvatarNumber,
  cmtTheme,
  expectPop,
  Fab,
  matchScreen,
  mountRoutes,
  NavigationBar,
  OverflowMenu,
  PageHeading,
  PageTitle,
  ProfilePill,
  RevealProvider,
  reveals,
  rootRoute,
  setNavDirection,
  SideMenu,
  storedTheme,
  TabBar,
  ThemeProvider,
  UnitAvatar,
  unitsReveal,
  unitTheme,
  usePageActions,
  usePageTitle,
  useRevealLookup,
  useSectionLookup,
  useUnitAvatarPicture,
  WidgetsProvider,
  type Address,
  type AppPath,
  type NavDirection,
  type PageActionsProps,
  type Routes,
  type ScreenSpec,
  type SideMenuItem,
  type Theme,
  type Widgets,
} from "@scouterna/wsj27-campfire-ui"
import {
  hasAnyRole,
  leaderUnit,
  RolesProvider,
  UserProvider,
  type Role,
  type User,
} from "@scouterna/wsj27-campfire-utils"
import { QueryClientProvider } from "@tanstack/react-query"
import { createRouter, Link, useRouterState, type RouteComponent } from "@tanstack/react-router"
import { useEffect, useState, type ReactElement, type ReactNode } from "react"

import { ModuleSeams } from "./module-seams"
import {
  afterTransition,
  historyIndex,
  markPush,
  reassertPoppedScroll,
  rootTrail,
  scrollToTop,
  sectionSwitch,
  titleTrail,
  useNavigationBookkeeping,
  useRenderedPathname,
} from "./navigation"
import { Outline } from "./outline"
import { isPublic, PublicChrome, publicScreens } from "./public"
import { adoptCacheOwner, forgetCache, queryClient } from "./query"
import { isGranted, SectionGrants, sections } from "./sections"
import {
  historyBack,
  initialsOf,
  useShellBridge,
  type BackControl,
  type ShellRouter,
} from "./shell"

/**
 * The route tree, and the chrome around it. This is the composition root – the one place
 * that knows every module, so no module has to know another.
 */

declare module "@scouterna/wsj27-campfire-ui" {
  interface RouteRegistry {
    /**
     * The screen a signed-in person lands on. The application's own, because home is
     * the one address that is no single module's.
     */
    "/": Address<"web">
  }
}

/**
 * Every widget a screen can place by id, gathered from the modules that fill them.
 * The placing screen names an id and never learns which module drew it (ADR 016).
 */
const widgets = { ...casesWidgets, ...journeyWidgets, ...participantsWidgets } satisfies Widgets

/**
 * Every screen this build answers at, gathered from the modules and wrapped in the
 * section guard. The table only places screens – every page declares its own name
 * through `PageTitle`, because the page is what knows what it is called.
 */
const screens = guardScreens({
  "/": { Component: HomeScreen, tab: "home" },
  ...authenticationRoutes,
  ...casesRoutes,
  ...handbookRoutes,
  ...materialRoutes,
  ...participantsRoutes,
} satisfies Routes)

/**
 * Wraps each screen so one outside the person's sections renders the not-found page
 * instead – the hidden screen never mounts, so it runs no effect and fires no query,
 * and the address is indistinguishable from one that matches nothing.
 * @param routes The merged route table.
 * @returns The same table, every component behind the guard.
 */
function guardScreens<const TRoutes extends Routes>(routes: TRoutes): TRoutes {
  const guarded = Object.entries(routes).map(([path, spec]) => [
    path,
    { ...spec, Component: withGuard(spec) },
  ])
  return Object.fromEntries(guarded) as TRoutes
}

/**
 * The guard around one screen: the real component when its section is granted, nothing
 * while the cases service has yet to say for one of its screens, and the not-found page
 * otherwise.
 * @param spec The screen to guard.
 * @returns The guarded component.
 */
function withGuard(spec: ScreenSpec): RouteComponent {
  const Component = spec.Component
  function GuardedScreen(): ReactElement {
    // Ambient below the gate, which always resolves before any screen mounts. The
    // curtain is live, so a screen the reveal ungates replaces its not-found the
    // moment the application opens – nobody reloads their way in.
    const isSectionGranted = useSectionLookup()
    const { isPending } = useCasesAccess()
    if (isSectionGranted(spec.tab ?? "")) {
      return <Component />
    }
    // The cases section waits on the service's answer, so an address opened straight
    // into it shows nothing until then rather than not found and then the screen.
    return spec.tab === "cases" && isPending ? <></> : <NotFoundRoute />
  }
  return GuardedScreen
}

type AppChromeProps = {
  /**
   * The routed screens the gate stands in front of.
   */
  readonly children: ReactNode
}

type SignedInProps = {
  /**
   * The signed-in person the gate resolved.
   */
  readonly user: User
  /**
   * The routed screens.
   */
  readonly children: ReactNode
}

/**
 * Where the gate stands: asking at boot, signed in, signed out, or ending a session that
 * the service refused – the one stretch where the cache is being forgotten and nothing of
 * the application may be on screen.
 */
type Gate =
  | { readonly kind: "asking" }
  | { readonly kind: "ending" }
  | { readonly kind: "signed-in"; readonly user: User }
  | { readonly kind: "signed-out" }

/**
 * What stands in front of a screen: a client of its own for a public one, the gate for
 * every other.
 * @param props The routed screens.
 * @returns The public screen, or the gate.
 */
function AppChrome(props: AppChromeProps): ReactElement {
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  if (isPublic(pathname)) {
    return <PublicChrome>{props.children}</PublicChrome>
  }
  return <GatedChrome>{props.children}</GatedChrome>
}

/**
 * The gate. Every screen but the public ones sits behind it, so a signed-out visitor sees
 * sign-in whichever address they opened – there is no other useful screen without a
 * session. It asks once per
 * page load who is signed in and renders nothing at all until the answer – no spinner,
 * and no flash of the sign-in screen past a signed-in person. While somebody is signed
 * in it keeps listening, so a session the service ends takes the application down, forgets
 * the cache, and lands on sign-in at the same address, and a session that changes hands
 * reloads the page so the boot hands the cache to the new owner.
 * @param props The routed screens the gate stands in front of.
 * @returns Nothing until the session is known, then the sign-in screen or the
 * application.
 */
function GatedChrome(props: AppChromeProps): ReactElement {
  const [gate, setGate] = useState<Gate>({ kind: "asking" })

  useEffect(() => {
    async function ask(): Promise<void> {
      const user = await currentUser(queryClient)
      setGate(user === undefined ? { kind: "signed-out" } : { kind: "signed-in", user })
    }
    void ask()
  }, [])

  useEffect(() => {
    if (gate.kind !== "signed-in") {
      return
    }
    return subscribeToSession((change) => {
      if (change.kind === "changed") {
        location.reload()
        return
      }
      // Not awaited, yet the client is cleared synchronously before the wipe's first
      // await, so the refused queries are canceled before their promises settle rather
      // than trusting the client's retry delay to outlast the wipe.
      void endSession(setGate)
    })
  }, [gate.kind])

  // A shell holds one sign-in webview while nobody is signed in, and drops its tabs the
  // moment a session ends, so it hears of signing out from whichever page saw it.
  useEffect(() => {
    if (gate.kind !== "signed-out") {
      return
    }
    sendToShell({ signedIn: false, type: "session" })
    sendToShell({ name: storedTheme() ?? "blue", type: "theme" })
  }, [gate.kind])

  // An empty fragment rather than null, because the router's inner wrap must return an
  // element, and the gate renders nothing while it waits.
  if (gate.kind === "asking" || gate.kind === "ending") {
    return <></>
  }

  if (gate.kind === "signed-out") {
    return (
      <ThemeProvider theme={storedTheme() ?? "blue"}>
        <SignInScreen isHosted={host.tier === "shell"} />
      </ThemeProvider>
    )
  }

  return <SignedInChrome user={gate.user}>{props.children}</SignedInChrome>
}

/**
 * The theme the signed-in person wears – the known unit's color first, because the unit
 * is what the application shapes itself around, then the management's red, then
 * whatever this browser wore last time, then the contingent's blue.
 * @param user The signed-in person.
 * @returns The theme to wear.
 */
function themeFor(user: User): Theme {
  // The unit's color dresses the application from the first sign-in, reveal or not,
  // because a color alone names no unit. Only the number waits for the moment.
  if (user.unit !== undefined) {
    return unitTheme(user.unit.number)
  }
  if (hasAnyRole(user.roles, "cmt")) {
    return cmtTheme
  }
  return storedTheme() ?? "blue"
}

/**
 * Who is reading the list of participants, distilled from the signed-in identity. The
 * participants service has no "give me what I may see" endpoint, so the module is handed
 * the scope to ask within: a leader's own unit, the contingent management's everyone,
 * and whether health answers are theirs to read beyond that unit.
 * @param user The signed-in person.
 * @returns The viewer the participants module reads as.
 */
function viewerFor(user: User): Viewer {
  const unitNumber = leaderUnit(user.roles)
  return {
    memberNo: user.memberNo,
    readsEveryone: hasAnyRole(user.roles, "cmt"),
    readsHealth: hasAnyRole(user.roles, "health", "healthGrant"),
    ...(unitNumber !== undefined && { unitNumber }),
  }
}

/**
 * Everything a signed-in session shows, mounted once at the gate because there is
 * exactly one session. The tier branch is a constant computed before the first render,
 * so chrome belonging to the other tier is never briefly visible.
 * @param props The signed-in user, and the routed screens.
 * @returns The themed, role-aware application, once the cache is this person's.
 */
function SignedInChrome(props: SignedInProps): ReactElement {
  const memberNo = props.user.memberNo
  const [adopted, setAdopted] = useState(false)

  // The cache changes hands before anything under it renders – a screen that mounted
  // first would read whatever the last person to use this device left behind.
  useEffect(() => {
    async function adopt(): Promise<void> {
      await adoptCacheOwner(memberNo)
      setAdopted(true)
    }
    void adopt()
  }, [memberNo])

  // The auth service's own loop, once per page, keeps the session alive ahead of expiry
  // so an active one refreshes rather than expiring mid-use; the watcher notices when
  // that failed and asks the service again.
  useEffect(() => {
    keepSessionAlive()
    return watchExpiry()
  }, [])

  if (!adopted) {
    return <></>
  }

  return (
    <ThemeProvider theme={themeFor(props.user)}>
      <RolesProvider roles={props.user.roles}>
        <UserProvider user={props.user}>
          {/* The profile page's way out. Handed in because the cache it forgets is the
            application's, and the round trip the authentication module's. */}
          <SignOutProvider onSignOut={leave}>
            <QueryClientProvider client={queryClient}>
              <ViewerProvider viewer={viewerFor(props.user)}>
                {/* The design system's curtains, hung once over the chrome and the
                screens alike – each closed until its moment, opening live for
                everything under it. A new reveal is another catalog entry, not
                another mechanism. */}
                <RevealProvider reveals={reveals}>
                  <SectionGrants>
                    <ModuleSeams>
                      <WidgetsProvider widgets={widgets}>
                        {host.tier === "shell" ? (
                          <ShellChrome user={props.user}>{props.children}</ShellChrome>
                        ) : (
                          <BrowserChrome user={props.user}>{props.children}</BrowserChrome>
                        )}
                      </WidgetsProvider>
                    </ModuleSeams>
                  </SectionGrants>
                </RevealProvider>
              </ViewerProvider>
            </QueryClientProvider>
          </SignOutProvider>
        </UserProvider>
      </RolesProvider>
    </ThemeProvider>
  )
}

/**
 * The shell tier's chrome, which draws none, because the shell draws its own. It reports
 * over the bridge what the browser chrome would have drawn – the title, back, the bar's
 * actions, the sections, and the theme – and does what the shell reports was tapped
 * (ADR 018), so no screen can grow a native-only path by accident.
 * @param props The signed-in user, and the routed screens.
 * @returns The bare content column.
 */
function ShellChrome(props: SignedInProps): ReactElement {
  const user = props.user
  const isRevealed = useRevealLookup()
  const pathname = useRenderedPathname()
  const found = matchScreen(pathname, screens)
  const isSectionGranted = useSectionLookup()
  const isGrantedScreen = found !== undefined && isSectionGranted(found.spec.tab ?? "")
  // Read here rather than through the section lookup, so whether the cases service has
  // answered and what it answered come from one render's reading. The two can otherwise
  // disagree for a render, and the report sent then is the sign-in webview's only one.
  const cases = useCasesAccess()
  const hash = useRouterState({ select: (state) => state.location.hash })
  const title = usePageTitle() ?? ""
  // A screen with no parent can still be pushed inside a tab – the profile, from the
  // avatar on any screen – and a tab is a stack of its own with no section switches, so
  // such a screen above the tab's first entry pops back to where it was opened from.
  const back =
    (isGrantedScreen ? backControlFor(pathname, found.spec.parent, user.roles) : undefined) ??
    historyBack(shellRouter)

  useEffect(() => {
    document.title = title === "" ? "Campfire" : `${title} – Campfire`
  }, [title])

  useNavigationBookkeeping(pathname, hash, title)

  // The mark waits for the units reveal, as the browser's profile pill does, and the
  // initials stand until it is drawn.
  const avatar = useUnitAvatarPicture(
    isRevealed(unitsReveal.id) && user.mark !== undefined
      ? (user.mark.unitNumber ?? cmtAvatarNumber)
      : undefined,
  )

  const hasAction = usePageActions()?.action !== undefined

  useShellBridge({
    back,
    profile: {
      ...(avatar !== undefined && { avatar }),
      initials: initialsOf(user.name),
      path: "/profile",
    },
    router: shellRouter,
    sections: cases.isPending
      ? undefined
      : sections
          .filter((section) => isGranted(section.id, { cases, isRevealed, roles: user.roles }))
          .map((section) => ({
            icon: section.iconName,
            id: section.id,
            label: section.label(user.roles),
            path: section.path,
          })),
    theme: themeFor(user),
    title,
  })

  return (
    <main className="shell-page" data-action={hasAction ? "" : undefined}>
      <div className="content">{props.children}</div>
    </main>
  )
}

/**
 * Goes back one entry, as a back the application asked for, so it slides back rather than
 * leaving the move to the platform.
 * @param direction Which way the pop animates.
 */
function popBack(direction: NavDirection): void {
  setNavDirection(direction)
  expectPop()
  router.history.back()
}

/**
 * A back control's action, run once the transition in flight is over – except for a pop
 * the platform animated, which cannot wait, because its gesture has already shown the
 * page beneath.
 * @param go The move back, animated in the given direction.
 * @returns The action, animating "back" unless told otherwise.
 */
function animatedBack(go: (direction: NavDirection) => void): BackControl["onBack"] {
  return (direction: NavDirection = "back") => {
    if (direction === "none") {
      go(direction)
    } else {
      void afterTransition(() => {
        go(direction)
      })
    }
  }
}

/**
 * The back control above a detail page's title: the parent's name, and a history pop so
 * the page returns to where it was left – except on a cold deep link, where there is no
 * history and the parent is navigated to instead. At a section root, the page whose link
 * led there, when the trail still names it. Undefined at a screen reached by a section
 * switch, which is a start however deep its declared parent chain. Not a hook – it reads
 * the trails, never React state.
 * @param pathname The address the screen stands at.
 * @param parent The address the screen declares above itself.
 * @param roles The signed-in person's roles, for the section labels.
 * @returns The label and the action, or undefined when no back applies.
 */
function backControlFor(
  pathname: string,
  parent: AppPath | undefined,
  roles: readonly Role[],
): BackControl | undefined {
  const index = historyIndex()

  // The trail is written by an effect after this render, so the switch that has not
  // landed yet is still pending – both readings mean the same screen.
  if (index !== undefined && (rootTrail.has(index) || sectionSwitch.pending)) {
    return undefined
  }

  const isCold = index === 0 || index === undefined

  // A section's start has nothing above it, so back leads only to the page whose link
  // brought the reader here – known by its title on the trail, which a reload empties,
  // so a start reached before one offers no back rather than a nameless one. Home and a
  // screen of its own, such as the profile, are where a reader starts over, so they
  // offer none.
  if (parent === undefined) {
    const isSectionStart = sections.some(
      (section) => section.path !== "/" && section.path === pathname,
    )
    const previous = isCold || !isSectionStart ? undefined : titleTrail.get(index - 1)
    return previous === undefined ? undefined : { label: previous, onBack: animatedBack(popBack) }
  }

  const go = (direction: NavDirection): void => {
    if (isCold) {
      setNavDirection(direction)
      // No click for the capture-phase listener to see, so the push is declared here –
      // and a parent that is a section's start lands as one, so it does not offer back to
      // the page just left.
      markPush()
      if (sections.some((section) => section.path === parent)) {
        sectionSwitch.pending = true
      }
      void router.navigate({ to: parent })
      return
    }
    popBack(direction)
  }
  const onBack = animatedBack(go)

  // The trail knows what the previous entry called itself. Cold – or where the trail
  // is empty – nothing has named the parent, because pages name themselves and the
  // parent has not mounted, so a parent that is a section start wears the section's
  // own label, and anything deeper is a plain "back", the way a native bar answers the
  // same ignorance.
  const sectionLabel = sections.find((section) => section.path === parent)?.label(roles)
  const label = isCold ? sectionLabel : (titleTrail.get(index - 1) ?? sectionLabel)

  return { label: label ?? "Tillbaka", onBack }
}

/**
 * The page's declared primary action as the phone's floating button, or nothing – an
 * action without a glyph has no floating form, and the heading's own button still
 * carries it on a desktop.
 * @param action The action the page declared, if any.
 * @returns The floating button, or null.
 */
function fabFor(action: PageActionsProps["action"]): ReactElement | null {
  if (action?.icon === undefined) {
    return null
  }
  if (action.link === undefined) {
    return <Fab icon={action.icon} label={action.label} onPress={action.onPress} />
  }
  return <Fab icon={action.icon} label={action.label} link={action.link} />
}

/**
 * The browser tier's chrome: the side menu, the condensed bar, the page heading, the
 * content column, the outline, and the tab strip – each snapshotting separately
 * through a view transition, so an unchanged piece holds still while the page slides.
 * @param props The signed-in user, and the routed screens.
 * @returns The whole layout.
 */
function BrowserChrome(props: SignedInProps): ReactElement {
  const user = props.user
  // Live, so the menus, the marked section, and the pill's unit line all switch the
  // moment a reveal opens – the whole chrome changes as one, with no reload.
  const isRevealed = useRevealLookup()
  const pathname = useRenderedPathname()
  const hash = useRouterState({ select: (state) => state.location.hash })
  const found = matchScreen(pathname, screens)
  const isSectionGranted = useSectionLookup()
  const isGrantedScreen = found !== undefined && isSectionGranted(found.spec.tab ?? "")

  // The page names itself – the not-found page included – and a hidden screen never
  // mounts, so an ungranted address is named exactly as one that matches nothing.
  const title = usePageTitle() ?? ""

  // The page's declared bar actions, placed per width: the menu on the heading's row
  // on a desktop, in the condensed bar on a phone – both render, the stylesheet picks.
  const declared = usePageActions()

  useEffect(() => {
    document.title = title === "" ? "Campfire" : `${title} – Campfire`
  }, [title])

  useNavigationBookkeeping(pathname, hash, title)

  const back = isGrantedScreen ? backControlFor(pathname, found.spec.parent, user.roles) : undefined
  const items: readonly SideMenuItem[] = sections
    .filter((section) => isSectionGranted(section.id))
    .map((section) => ({
      icon: section.icon,
      id: section.id,
      label: section.label(user.roles),
      path: section.path,
    }))
  const currentTab = isGrantedScreen ? found.spec.tab : undefined

  // Which unit somebody belongs to is part of the surprise, so the mark and the unit on
  // the role line both wait for the units reveal, and the pill keeps its initials and
  // the bare line until then.
  const isUnitShown = isRevealed(unitsReveal.id)
  const pillAvatar =
    isUnitShown && user.mark !== undefined ? (
      <UnitAvatar
        isLeader={user.mark.isLeader}
        unitNumber={user.mark.unitNumber ?? cmtAvatarNumber}
      />
    ) : undefined

  // Both placements render; which one is visible is the stylesheet's breakpoint's
  // decision. Either leads to the profile page, which holds the one way out – and on
  // that page they stay, marked as the page showing, so the chrome holds still.
  const pill = (isCompact: boolean): ReactElement => (
    <ProfilePill
      avatar={pillAvatar}
      compact={isCompact}
      detail={isUnitShown ? user.roleLineWithUnit : user.roleLine}
      isCurrent={found?.path === "/profile"}
      label={`Profil för ${user.name}`}
      link={{ to: "/profile" }}
      name={user.name}
    />
  )

  return (
    <div className="shell">
      <SideMenu items={items} current={currentTab} onReselect={scrollToTop} footer={pill(false)} />
      <div className="page">
        <main>
          <NavigationBar
            title={title}
            trailing={
              <>
                {declared?.secondary === undefined ? null : (
                  <Button {...declared.secondary} variant="secondary" />
                )}
                {declared?.menu === undefined ? null : <OverflowMenu items={declared.menu} />}
                {pill(true)}
              </>
            }
          />
          <PageHeading
            title={title}
            back={back}
            action={declared?.action}
            menu={declared?.menu}
            secondary={declared?.secondary}
          />
          <div className="content">{props.children}</div>
        </main>
      </div>
      <Outline key={pathname} title={title} />
      {fabFor(declared?.action)}
      <TabBar items={items} current={currentTab} onReselect={scrollToTop} />
    </div>
  )
}

/**
 * Leave the session, and leave nothing of it behind. The cache is forgotten before the
 * round trip starts, and the round trip leaves whichever way the wipe ended, because a
 * browser that refuses its own storage must not be able to hold somebody inside a
 * session.
 * @param returnTo The absolute URL the round trip lands on, which the authentication
 * module decides.
 * @returns Nothing – the sign-out navigates the document away.
 */
async function signOutAndForget(returnTo: string): Promise<void> {
  try {
    await forgetCache()
  } finally {
    signOut(returnTo)
  }
}

/**
 * Take down a session the service ended: nothing of the application on screen while the
 * cache is forgotten, then the sign-in screen – whichever way the wipe ended, as signing
 * out leaves whichever way it ended.
 * @param setGate The gate's own setter.
 * @returns Nothing, once the gate stands at sign-in.
 */
async function endSession(setGate: (gate: Gate) => void): Promise<void> {
  setGate({ kind: "ending" })
  try {
    await forgetCache()
  } finally {
    setGate({ kind: "signed-out" })
  }
}

/**
 * The way out as the profile page presses it – the same round trip, with nothing to
 * wait for, because it ends by leaving the document.
 * @param returnTo The absolute URL the round trip lands on.
 */
function leave(returnTo: string): void {
  void signOutAndForget(returnTo)
}

/**
 * The not-found page: what an address that matches nothing shows, and what an address
 * outside the person's sections shows – identical on purpose, so the application never
 * reveals what exists for other roles. App-level because the URL space's edges belong
 * to no module.
 * @returns The page, inside the layout like any other screen.
 */
function NotFoundRoute(): ReactElement {
  return (
    <>
      <PageTitle title="Sidan finns inte" />
      <Card>
        <p>Sidan du letar efter finns inte.</p>
        <p className="not-found-home">
          <Link to="/">Till startsidan</Link>
        </p>
      </Card>
    </>
  )
}

// Left unannotated, because the tree's inferred type is what gives every `Link` and
// `useParams` in the application its checked paths and parameters. Naming it `AnyRoute`
// would typecheck and quietly turn all of that back into `any`.
const routeTree = rootRoute.addChildren(mountRoutes({ ...screens, ...publicScreens }))

/**
 * The application's one router. Every navigation runs as a view transition; which way
 * it animates is the stylesheet's decision, told by the navigation wiring.
 */
export const router = createRouter({
  routeTree,
  InnerWrap: AppChrome,
  defaultViewTransition: true,
  defaultNotFoundComponent: NotFoundRoute,
})

// Subscribed after the router's own scroll reset, which the router installs as it is
// created, so a popped page's restored position is written back in the same task.
// eslint-disable-next-line unicorn/no-top-level-side-effects -- the router exists only here, and the subscription lives as long as it
router.subscribe("onRendered", reassertPoppedScroll)

/**
 * The router as the shell's taps drive it.
 */
const shellRouter: ShellRouter = {
  go: (delta) => {
    router.history.go(delta)
  },
  navigate: (target) => {
    void router.navigate(
      typeof target === "string"
        ? { href: target }
        : ({ params: target.params, to: target.to } as never),
    )
  },
}

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router
  }
}
