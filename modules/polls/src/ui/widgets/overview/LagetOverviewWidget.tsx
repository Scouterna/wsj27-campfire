import { Card, Row, unitName, type WidgetFrom } from "@scouterna/wsj27-campfire-ui"
import { hasAnyRole, useRoles } from "@scouterna/wsj27-campfire-utils"
import { Link } from "@tanstack/react-router"
import type { ReactElement } from "react"

import { lagetChoices, type LagetTone } from "../../../model/laget"
import { useAnsweredBy } from "../../answered-by"
import { LagetMark } from "../../components/lagetmark/LagetMark"
import { formatClock } from "../../use-now"
import { useFolded } from "./use-folded"
import { useLagetOverview, type UnitLaget } from "./use-laget-overview"

import "./LagetOverviewWidget.css"

declare module "@scouterna/wsj27-campfire-ui" {
  interface WidgetRegistry {
    /**
     * Every unit's Läget today, for the contingent management.
     */
    "polls:overview": WidgetFrom<"polls">
  }
}

const plurals: Readonly<Record<LagetTone, string>> = {
  green: "gröna",
  red: "röda",
  yellow: "gula",
}

function unitLabel(unitNumber: number): string {
  const name = unitName(unitNumber)
  return name === undefined
    ? `Avdelning ${String(unitNumber)}`
    : `Avdelning ${String(unitNumber)} · ${name}`
}

/**
 * The whole contingent's Läget on the contingent management's start screen: how many units
 * answered each color, a square per unit – split where yesterday's answer differs, with
 * yesterday in the left third – and the units that need help today with what their leaders
 * wrote – the last for avdelningssupport alone, whose work it is to follow the units up, while
 * the rest of the management sees the counts and the squares. The card is not a link, but each square and each unit that needs help leads to its
 * unit. Folded, it keeps only the counts, and the fold is kept on the device, since not
 * everyone in the management follows the units day to day.
 * @returns The card, or nothing before the first Läget or while it is on its way.
 */
export function LagetOverviewWidget(): ReactElement | null {
  const overview = useLagetOverview()
  const { isFolded, toggle } = useFolded()
  const answeredBy = useAnsweredBy()
  const roles = useRoles()
  if (overview?.poll === undefined) {
    return null
  }

  const { units } = overview
  const isUnitSupport = hasAnyRole(roles, "unitSupport")
  const unanswered = units.filter((unit) => unit.todayTone === undefined).length
  // Red before yellow, each in unit order, because red is where help is asked for.
  const needsHelp = ["red", "yellow"].flatMap((tone) =>
    units.filter((unit) => unit.todayTone === tone),
  )

  return (
    <>
      <Card
        aside={
          <button
            aria-expanded={!isFolded}
            className="laget-overview-fold"
            onClick={toggle}
            type="button"
          >
            {isFolded ? "Visa" : "Dölj"}
          </button>
        }
        title="Läget i dag"
      >
        <ul className="laget-overview-counts">
          {lagetChoices.map((choice) => (
            <Count
              key={choice.tone}
              label={plurals[choice.tone]}
              n={units.filter((unit) => unit.todayTone === choice.tone).length}
              tone={choice.tone}
            />
          ))}
          <Count label="saknas" n={unanswered} tone={undefined} />
        </ul>
        {!isFolded && (
          <>
            <div className="laget-overview-frame">
              <ul aria-label="Avdelningarnas läge" className="laget-overview-grid">
                {units.map((unit) => (
                  <UnitSquare key={unit.unitNumber} unit={unit} />
                ))}
              </ul>
            </div>
            <p className="laget-overview-legend">Gårdagens läge visas till vänster.</p>
          </>
        )}
      </Card>
      {isUnitSupport && !isFolded && needsHelp.length > 0 && (
        <Card title="Behöver hjälp i dag">
          {needsHelp.map((unit) => (
            <Row
              className="laget-overview-help"
              key={unit.unitNumber}
              leading={<DayPair today={unit.todayTone} yesterday={unit.yesterdayTone} />}
              link={{
                params: { group: String(unit.unitNumber) },
                to: "/participants/groups/$group",
              }}
            >
              <strong>{unitLabel(unit.unitNumber)}</strong>
              {unit.today !== undefined && (
                <small className="laget-overview-said">
                  {unit.today.comment === "" ? unit.today.option : `”${unit.today.comment}”`} ·{" "}
                  {answeredBy(unit.today)} {formatClock(unit.today.givenAt)}
                </small>
              )}
            </Row>
          ))}
        </Card>
      )}
    </>
  )
}

/**
 * How many units gave one answer today, the figure large so the day reads at a glance.
 * @param props The figure, what it counts, and the tone it counts.
 * @param props.label What the figure counts, in the plural.
 * @param props.n How many.
 * @param props.tone The tone counted, or undefined for the units with no answer.
 * @returns The count.
 */
function Count(props: {
  readonly label: string
  readonly n: number
  readonly tone: LagetTone | undefined
}): ReactElement {
  return (
    <li className="laget-overview-count">
      <LagetMark tone={props.tone} />
      <strong>{props.n}</strong> {props.label}
    </li>
  )
}

function describe(tone: LagetTone | undefined): string {
  const choice = lagetChoices.find((candidate) => candidate.tone === tone)
  return choice === undefined ? "inget svar" : choice.label.toLocaleLowerCase("sv")
}

function UnitSquare(props: { readonly unit: UnitLaget }): ReactElement {
  const { todayTone, unitNumber, yesterdayTone } = props.unit
  const label = `${unitLabel(unitNumber)}: i dag ${describe(todayTone)}, i går ${describe(yesterdayTone)}`
  return (
    <li className="laget-overview-unit">
      <Link
        aria-label={label}
        className="laget-overview-square"
        params={{ group: String(unitNumber) }}
        title={label}
        to="/participants/groups/$group"
      >
        {todayTone !== yesterdayTone && (
          <span className={`laget-overview-yesterday laget-tone-${yesterdayTone ?? "none"}`} />
        )}
        <span className={`laget-overview-today laget-tone-${todayTone ?? "none"}`} />
      </Link>
    </li>
  )
}

/**
 * Yesterday's and today's answers as two squares side by side, yesterday first – the leading
 * mark of a unit that needs help.
 * @param props The two days' tones.
 * @param props.today Today's tone, or undefined for no answer.
 * @param props.yesterday Yesterday's tone, or undefined for no answer.
 * @returns The pair.
 */
function DayPair(props: {
  readonly today: LagetTone | undefined
  readonly yesterday: LagetTone | undefined
}): ReactElement {
  return (
    <span aria-hidden="true" className="laget-overview-pair">
      <span className={`laget-overview-pair-day laget-tone-${props.yesterday ?? "none"}`} />
      <span className={`laget-overview-pair-day laget-tone-${props.today ?? "none"}`} />
    </span>
  )
}
