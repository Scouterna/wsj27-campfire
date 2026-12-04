import { Button, Card, FieldList, PageTitle, type FieldRow } from "@scouterna/wsj27-campfire-ui"
import { hasAnyRole, useRoles, useUser } from "@scouterna/wsj27-campfire-utils"
import { useQuery } from "@tanstack/react-query"
import { useNavigate, useRouterState } from "@tanstack/react-router"
import { useMemo, type ReactElement } from "react"

import { fetchPlanQuery } from "../../../data/fetch-journey"
import {
  isCovering,
  journeyOf,
  locate,
  whereabouts,
  zoneOf,
  type Plan,
  type Traveller,
  type UnitJourney,
} from "../../../model/Itinerary"
import { currentMoment } from "../../clock/pretend"
import { TimeControls } from "../../components/timecontrols/TimeControls"
import { sliderSpan, tripDays } from "./days"
import { moment, span, whereLine } from "./format"
import { JourneyStrip } from "./JourneyStrip"
import { RouteMap } from "./map/RouteMap"
import { toJourneySearch, type JourneySearch } from "./search"
import { Timeline } from "./Timeline"
import { UpdatesCard } from "./UpdatesCard"
import { usePlayback } from "./use-playback"

import "./JourneyScreen.css"

/**
 * Whose journey the screen shows: a leader's own unit, always; for the contingent
 * management, the one the address names, or the first unit.
 * @param plan The plan.
 * @param isManagement Whether the reader is in the contingent management.
 * @param ownUnit The reader's own unit's number, for a leader.
 * @param asked The key the address names.
 * @returns The traveller, or undefined when the reader has none.
 */
function travellerFor(
  plan: Plan,
  isManagement: boolean,
  ownUnit: number | undefined,
  asked: string | undefined,
): Traveller | undefined {
  if (isManagement) {
    return plan.travellers.find((traveller) => traveller.key === asked) ?? plan.travellers[0]
  }
  return plan.travellers.find(
    (traveller) => traveller.kind === "avdelning" && traveller.number === ownUnit,
  )
}

/**
 * A unit's journey: the trip as a strip of days, the planners' updates, where the unit is
 * beside the map, and the whole itinerary as a rail. A leader always sees their own unit;
 * the contingent management picks any unit or IST patrol. The strip moves the moment – a
 * day, a dragged quarter of an hour, or the trip played forward – and the moment lives in
 * the address.
 * @returns The screen.
 */
export function JourneyScreen(): ReactElement {
  const navigate = useNavigate()
  const isManagement = hasAnyRole(useRoles(), "cmt")
  const ownUnit = useUser()?.unit?.number
  const raw = useRouterState({ select: (state) => state.location.search })
  const search = useMemo(() => toJourneySearch(raw), [raw])
  const at = useMemo(
    () => (search.vid === undefined ? currentMoment() : new Date(search.vid)),
    [search.vid],
  )
  const plan = useQuery(fetchPlanQuery())
  const traveller =
    plan.data === undefined
      ? undefined
      : travellerFor(plan.data, isManagement, ownUnit, search.enhet)
  // Kept between renders, because the route map is built once per journey, and a new one
  // at every render would rebuild the map at every step of the moment.
  const journey = useMemo(
    () =>
      plan.data === undefined || traveller === undefined
        ? undefined
        : journeyOf(plan.data, traveller),
    [plan.data, traveller],
  )
  const span = useMemo(
    () => (journey === undefined ? undefined : sliderSpan(tripDays(journey.items))),
    [journey],
  )
  const moveTo = (when: Date): void => {
    void navigate({
      replace: true,
      search: { ...search, vid: when.toISOString() },
      to: "/journey",
      viewTransition: false,
    })
  }
  const playback = usePlayback(at, span, moveTo)

  if (plan.isPending) {
    return <Status text="Hämtar resplanen …" />
  }
  if (plan.isError) {
    return (
      <Status text="Resplanen kunde inte hämtas.">
        <Button label="Försök igen" onPress={() => void plan.refetch()} />
      </Status>
    )
  }
  if (traveller === undefined || journey === undefined) {
    return <Status text="Det finns ingen resplan för dig ännu." />
  }
  const go = (next: JourneySearch): void => {
    void navigate({ replace: true, search: next, to: "/journey", viewTransition: false })
  }

  // One set of controls, drawn under the days and over the map once it fills the screen,
  // so the trip plays on as the map grows.
  const controls =
    span === undefined ? undefined : (
      <TimeControls at={at} onMove={moveTo} playback={playback} span={span} />
    )

  return (
    <>
      <PageTitle title="Resan" />
      {isManagement ? (
        <Picker
          selected={traveller}
          travellers={plan.data.travellers}
          onPick={(key) => {
            go({ ...search, enhet: key })
          }}
        />
      ) : null}
      <JourneyStrip
        at={at}
        controls={controls}
        items={journey.items}
        onPick={(when) => {
          playback.stop()
          moveTo(when)
        }}
      />
      <UpdatesCard at={at} updates={journey.updates} />
      <div className="journey-overview">
        <Whereabouts at={at} journey={journey} />
        <section className="journey-map">
          <RouteMap at={at} controls={controls} items={journey.items} />
        </section>
      </div>
      <Timeline at={at} items={journey.items} />
    </>
  )
}

type StatusProps = {
  /**
   * What to do about it, where there is anything.
   */
  readonly children?: ReactElement
  /**
   * What the screen says in place of the journey.
   */
  readonly text: string
}

/**
 * The screen while the plan loads, after it failed, or when there is no journey to show.
 * @param props The words and what to do.
 * @returns The screen.
 */
function Status(props: StatusProps): ReactElement {
  return (
    <>
      <PageTitle title="Resan" />
      <p className="journey-status" role="status">
        {props.text}
      </p>
      {props.children}
    </>
  )
}

type PickerProps = {
  /**
   * Picks another unit or patrol by key.
   */
  readonly onPick: (key: string) => void
  /**
   * Whose journey is shown.
   */
  readonly selected: Traveller
  /**
   * Every unit and patrol.
   */
  readonly travellers: readonly Traveller[]
}

/**
 * The contingent management's choice of unit or IST patrol.
 * @param props The travellers, the one shown, and what a pick does.
 * @returns The controls.
 */
function Picker(props: PickerProps): ReactElement {
  const { onPick, selected, travellers } = props
  const option = (traveller: Traveller): ReactElement => (
    <option key={traveller.key} value={traveller.key}>
      {traveller.name}
      {traveller.travelGroup === undefined ? "" : ` – ${traveller.travelGroup}`}
    </option>
  )
  return (
    <div className="journey-controls">
      <label className="journey-field">
        <span>Avdelning eller IST-patrull</span>
        <select
          value={selected.key}
          onChange={(event) => {
            onPick(event.target.value)
          }}
        >
          <optgroup label="Avdelningar">
            {travellers
              .filter((traveller) => traveller.kind === "avdelning")
              .map((traveller) => option(traveller))}
          </optgroup>
          <optgroup label="IST-patruller">
            {travellers
              .filter((traveller) => traveller.kind === "ist")
              .map((traveller) => option(traveller))}
          </optgroup>
        </select>
      </label>
    </div>
  )
}

type WhereaboutsProps = {
  /**
   * The moment looked at.
   */
  readonly at: Date
  /**
   * The unit's journey.
   */
  readonly journey: UnitJourney
}

/**
 * Where the unit is at the moment – doing, where, sleeping, next – and who is elsewhere.
 * @param props The moment and the journey.
 * @returns The card.
 */
function Whereabouts(props: WhereaboutsProps): ReactElement {
  const { at, journey } = props
  const where = whereabouts(journey.items, at)
  const isAsleep = where.sleeping !== undefined && isCovering(where.sleeping, at)
  const away = journey.exceptions.filter((exception) => exception.start <= at && at < exception.end)
  const fields: FieldRow[] = [
    {
      label: "Gör",
      value:
        where.doing.length === 0
          ? "Inget planerat"
          : where.doing.map((item) => item.title).join(", "),
    },
    { label: "Var", value: locate(journey.items, at).label },
    {
      label: isAsleep ? "Sover" : "Sover i natt",
      value:
        where.sleeping === undefined
          ? "–"
          : `${whereLine(where.sleeping) || where.sleeping.title} · ${span(where.sleeping)}`,
    },
    {
      label: "Härnäst",
      value:
        where.next === undefined
          ? "–"
          : `${where.next.title} · ${moment(where.next.start, zoneOf(where.next))}`,
    },
    ...away.map((exception) => ({
      label: "Inte med avdelningen",
      value: exception.title,
      ...(exception.reason !== undefined && { quote: exception.reason }),
    })),
  ]
  return (
    <Card aside={moment(at, "Europe/Stockholm")} title={`Läget för ${journey.traveller.name}`}>
      <div className="journey-now">
        {journey.traveller.travelGroup === undefined ? null : (
          <p className="journey-group">{journey.traveller.travelGroup}</p>
        )}
        <FieldList fields={fields} />
      </div>
    </Card>
  )
}
