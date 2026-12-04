import { Callout, Card, IdCardIcon, UnitAvatar } from "@scouterna/wsj27-campfire-ui"
import type { ReactElement, ReactNode } from "react"

import { genderName } from "../../../model/Gender"
import { ageOf, avatarNumberFor, belonging, type Participant } from "../../../model/Participant"
import type { ParticipantDetail } from "../../../model/ParticipantDetail"
import { roleName } from "../../../model/ParticipantRole"
import { funktionName, travelName } from "../../../model/Participation"
import { isPatrolMember } from "../../../model/Patrol"
import { picturesName } from "../../../model/pictures"
import { PersonBadge } from "../../components/badge/PersonBadge"
import { GenderMark } from "../../components/gender/GenderMark"
import { PictureMark } from "../../components/picturemark/PictureMark"

export interface ProfileSectionProps {
  /**
   * Whether the person is their row in the list of participants, standing in while their
   * record is on its way, so what only the record carries is left out rather than drawn
   * as unanswered.
   */
  readonly isSummary?: boolean
  /**
   * Whose profile to draw – their record, or their row in the list while the record is
   * on its way.
   */
  readonly participant: Profile
}

/**
 * What the profile draws of a person: everything their row in the list of participants
 * carries, and what only their record adds.
 */
type Profile = Pick<ParticipantDetail, keyof Participant | "idCardName" | "travel">

// Read in UTC, because the service sends a plain date, which parses as UTC midnight, and
// formatting that in a timezone behind it would report the day before.
const swedishDate = new Intl.DateTimeFormat("sv-SE", { dateStyle: "long", timeZone: "UTC" })

/**
 * The birth date in Swedish, with the age it makes today after it – "2 november 2012
 * · 14 år". The service sends a plain `YYYY-MM-DD`, and anything else it ever sends is
 * shown exactly as it arrived rather than guessed at, with no age.
 * @param birthDate The date as the participants service spells it.
 * @param age The age the date makes today, where it makes one.
 * @returns The date to draw.
 */
function birthDateText(birthDate: string, age: number | undefined): string {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(birthDate)) {
    return birthDate
  }
  const date = new Date(birthDate)
  if (Number.isNaN(date.getTime())) {
    return birthDate
  }
  const text = swedishDate.format(date)
  // A no-break space, so a narrow card wraps the age whole rather than strand "år".
  return age === undefined ? text : `${text} · ${String(age)}\u{A0}år`
}

interface FactProps {
  /**
   * What was asked.
   */
  readonly label: string
  /**
   * What was answered, where anything was.
   */
  readonly value?: string
  /**
   * A sign drawn after the answer, where the answer has one. Hidden from a screen reader,
   * which already reads the answer in words.
   */
  readonly icon?: ReactNode
}

/**
 * One fact in the row under the identity: the question in quiet type, and the answer –
 * or the designed absent state where the record holds none.
 * @param props What was asked, what it was answered with, and the answer's sign.
 * @returns The fact.
 */
function Fact(props: FactProps): ReactElement {
  return (
    <div>
      <small>{props.label}</small>
      {props.value === undefined ? (
        <em>Ej angiven</em>
      ) : (
        <strong>
          {props.value}
          {props.icon === undefined ? null : <span aria-hidden="true">{props.icon}</span>}
        </strong>
      )}
    </div>
  )
}

/**
 * The line placing the person: the function a management member serves in where the
 * record carries one, and where they belong otherwise.
 * @param participant Whose profile is being drawn.
 * @returns The label and the value of the placing line.
 */
function placing(participant: Profile): { label: string; value: string } {
  if (participant.funktion !== undefined) {
    const fa = participant.isFunktionsansvarig === true ? " · FA" : ""
    return { label: "Funktion", value: `${funktionName(participant.funktion)}${fa}` }
  }
  return { label: "Tillhörighet", value: belonging(participant) }
}

/**
 * Profil: the badge, what kind of registration this is and where it places the person,
 * the registration facts, and the ID-card name lifted out when one was given.
 * @param props Whose profile to draw.
 * @returns The card.
 */
export function ProfileSection(props: ProfileSectionProps): ReactElement {
  const participant = props.participant

  const where = placing(participant)
  const avatarNumber = avatarNumberFor(participant)
  const age = ageOf(participant, new Date())

  return (
    <Card title="Profil">
      <div className="person-profile">
        <div className="person-profile-identity">
          {avatarNumber === undefined ? (
            <PersonBadge
              firstName={participant.firstName}
              lastName={participant.lastName}
              size="profile"
            />
          ) : (
            <UnitAvatar
              isLeader={participant.role === "ledare"}
              size="profile"
              unitNumber={avatarNumber}
            />
          )}
          <div className="person-profile-lines">
            <p>
              <span>Typ av anmälan:</span> <strong>{roleName(participant.role)}</strong>
            </p>
            <p>
              <span>{where.label}:</span> <strong>{where.value}</strong>
            </p>
            {participant.unit !== undefined && isPatrolMember(participant) && (
              <p>
                <span>Patrull:</span>{" "}
                {participant.patrol === undefined ? (
                  <em>Ingen än</em>
                ) : (
                  <strong>{participant.patrol}</strong>
                )}
              </p>
            )}
          </div>
        </div>

        <div className="person-profile-grid">
          <Fact
            label="Scoutkår"
            {...(participant.memberGroup !== undefined && { value: participant.memberGroup })}
          />
          <Fact
            label="Hemort"
            {...(participant.homeTown !== undefined && { value: participant.homeTown })}
          />
          <Fact label="Medlemsnummer" value={participant.memberNo} />
          <Fact
            label="Födelsedatum"
            {...(participant.birthDate !== undefined && {
              value: birthDateText(participant.birthDate, age),
            })}
          />
          <Fact
            label="Kön"
            {...(participant.gender !== undefined && {
              icon: <GenderMark gender={participant.gender} />,
              value: genderName(participant.gender),
            })}
          />
          {participant.picturesPublishable === undefined ? null : (
            <Fact
              label="Bilder"
              value={picturesName(participant.picturesPublishable)}
              {...(!participant.picturesPublishable && { icon: <PictureMark /> })}
            />
          )}
          {props.isSummary !== true && (
            <Fact
              label="Typ av resa"
              {...(participant.travel !== undefined && { value: travelName(participant.travel) })}
            />
          )}
        </div>

        {idCardCallout(participant.idCardName)}
      </div>
    </Card>
  )
}

/**
 * The name on the ID card, lifted onto its own plate – the one registration answer the
 * contingent has to read off a document rather than off a screen. Nothing at all when no
 * name was given, which is the overwhelmingly common case.
 * @param idCardName The name on the card, where one was given.
 * @returns The plate, or nothing.
 */
function idCardCallout(idCardName: string | undefined): ReactNode {
  if (idCardName === undefined) {
    return null
  }
  return (
    <Callout icon={<IdCardIcon />} title="Namn på ID-kortet">
      {idCardName}
    </Callout>
  )
}
