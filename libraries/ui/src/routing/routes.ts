import { createRoute, type AnyRoute, type RouteComponent } from "@tanstack/react-router"

import { rootRoute } from "./root-route"

/**
 * Every address the application answers at.
 *
 * Empty here on purpose, and filled by each module from its own source:
 *
 * ```ts
 * declare module "@scouterna/wsj27-campfire-ui" {
 *   interface RouteRegistry {
 *     "/participants": Address<"participants">
 *   }
 * }
 * ```
 *
 * A URL space is one flat namespace, so it has to be described in one type – but that is
 * not the same as one module owning it. Declaring addresses this way means the library
 * never learns which modules exist, while two modules claiming one address still collide
 * at compile time.
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- filled by module augmentation; see above
export interface RouteRegistry {}

/**
 * Marks an entry in the registry, naming the module that owns the address.
 *
 * The owner is what makes a clash visible. Interface merging accepts a property declared
 * twice with the *same* type, so a bare marker would let two modules quietly claim one
 * address and the later one would win at runtime. Branding the entry with its owner makes
 * the second declaration a different type, which is a compile error.
 */
export type Address<TOwner extends string> = TOwner

/**
 * Any address some module has declared.
 */
export type AppPath = keyof RouteRegistry

/**
 * Where a navigating component leads – the address, and the parameters a `$param`
 * segment in it needs. The shape every link-bearing component takes, so a row, a
 * button, and a menu entry address the router the same way.
 */
export interface LinkTarget {
  /**
   * The passage on the screen to open at – a section's anchor, without the `#`. Left out
   * to open at the screen's top.
   */
  readonly hash?: string
  /**
   * The address to open.
   */
  readonly to: AppPath
  /**
   * The path parameters the address needs – the member number for a `$memberNo`
   * segment. Left out for an address without parameters.
   */
  readonly params?: Readonly<Record<string, string>>
  /**
   * The search params the address carries – a screen's own state, such as which unit
   * and which moment it shows. Left out for an address without any.
   */
  readonly search?: Readonly<Record<string, string>>
}

/**
 * A link target as the router's link takes it, every part filled, so a component passes
 * one object rather than each part with its default.
 * @param target Where the link leads.
 * @returns The address, its parameters, its search params and the passage to open at, if
 * any.
 */
export function linkPropsOf(target: LinkTarget): {
  readonly hash?: string
  readonly params: Readonly<Record<string, string>>
  readonly search?: Readonly<Record<string, string>>
  readonly to: AppPath
} {
  return {
    params: target.params ?? {},
    to: target.to,
    ...(target.hash !== undefined && { hash: target.hash }),
    ...(target.search !== undefined && { search: target.search }),
  }
}

/**
 * One screen: the component that answers at an address, and what the chrome needs to
 * place it – which section lights up, and where back leads. What the screen is called,
 * and the actions its bar carries, are the screen's own to declare with `PageTitle` and
 * `PageActions`, because the page is what knows them.
 */
export interface ScreenSpec {
  /**
   * The component that renders the screen.
   */
  readonly Component: RouteComponent
  /**
   * The section the screen belongs to, by the id the menus use. The application's
   * section guard reads it and fails closed, so a screen naming no section – or naming
   * one that does not exist – is reachable by nobody and answers as not found.
   */
  readonly tab?: string
  /**
   * The address back leads to from here. A screen without one is a section root and
   * offers no back control.
   */
  readonly parent?: AppPath
  /**
   * Parses the address's search params into the object the screen reads. The router
   * runs it on every navigation and keeps only what it returns, so a screen that
   * carries state in its address names it here. A screen without one carries none.
   * The result is deliberately wide, because the declaring module re-reads it through
   * its own parser, which is what keeps a stale or hand-typed address harmless.
   */
  readonly validateSearch?: (search: Record<string, unknown>) => Record<string, unknown>
}

/**
 * A module's routing, as data: which screen answers at which address.
 */
export type Routes = Partial<Record<AppPath, ScreenSpec>>

/**
 * The screen a pathname names, matching `$param` segments the way the router does.
 *
 * A literal segment beats a parameter, as it does in the router: `/participants/new`
 * answers at its own screen even when `/participants/$id` would also match. Resolving it
 * by specificity rather than by the table's key order is what keeps this answer and the
 * router's the same screen – otherwise the chrome could name one page while another is
 * mounted.
 * @param pathname The address to look up, as `location.pathname` spells it.
 * @param screens The merged route table to look in.
 * @returns The matched path and its spec, or undefined when no screen answers there.
 */
export function matchScreen(
  pathname: string,
  screens: Routes,
): { readonly path: AppPath; readonly spec: ScreenSpec } | undefined {
  const actual = pathname.split("/")
  let parameterized: { readonly path: AppPath; readonly spec: ScreenSpec } | undefined

  for (const [path, spec] of Object.entries(screens)) {
    const pattern = path.split("/")
    if (pattern.length !== actual.length) {
      continue
    }

    const isMatch = pattern.every(
      // eslint-disable-next-line security/detect-object-injection -- an index bounded by the checked length
      (segment, index) => isParameter(segment) || segment === actual[index],
    )
    if (!isMatch) {
      continue
    }

    // A literal match is the answer outright; a parameterized one is held in case no
    // literal follows it in the table.
    if (pattern.every((segment) => !isParameter(segment))) {
      return { path: path as AppPath, spec }
    }
    parameterized ??= { path: path as AppPath, spec }
  }

  return parameterized
}

/**
 * Whether one path segment stands for a parameter rather than a literal.
 * @param segment One segment of a route's path.
 * @returns True for a `$param` segment.
 */
function isParameter(segment: string): boolean {
  return segment.startsWith("$")
}

/**
 * One address, as a route under the application's root.
 *
 * Its return type is deliberately left to inference and then read back by `RouteFor`,
 * because `createRoute` produces a type with many parameters that change between router
 * versions. Inferring it from a real call is both shorter and more durable than
 * spelling it out.
 * @param path The address the route answers at.
 * @param spec The screen that renders there, with the search schema it declares.
 * @returns The route, typed by its own path.
 */
// eslint-disable-next-line @typescript-eslint/explicit-function-return-type -- inferred on purpose; see above
function make<TPath extends AppPath>(path: TPath, spec: ScreenSpec) {
  return createRoute({
    getParentRoute: () => rootRoute,
    path,
    component: spec.Component,
    validateSearch: spec.validateSearch,
  })
}

/**
 * The route built for one address.
 */
export type RouteFor<TPath extends AppPath> = ReturnType<typeof make<TPath>>

/**
 * Turn a module's routing table into routes hung under the application's root.
 *
 * Returns a record rather than an array, because an array collapses the routes into one
 * union type, and the router then cannot tell which address takes parameters and
 * demands a `params` object for every link. Keyed by path, each route keeps its own
 * type, and `Link` stays checked down to that detail.
 * @param routes The table to mount.
 * @returns The routes, keyed by path so each keeps its own type.
 */
export function mountRoutes<const TRoutes extends Routes>(
  routes: TRoutes,
): { [TPath in keyof TRoutes]: RouteFor<TPath & AppPath> } {
  const mounted: [string, AnyRoute][] = Object.entries(routes).map(([path, spec]) => [
    path,
    make(path as AppPath, spec),
  ])

  // Through `unknown`, because at runtime this is one uniform record while the declared
  // type gives each key its own route – per-key information `Object.fromEntries` cannot
  // carry under any signature.
  return Object.fromEntries(mounted) as unknown as {
    [TPath in keyof TRoutes]: RouteFor<TPath & AppPath>
  }
}
