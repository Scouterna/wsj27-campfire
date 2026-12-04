import { Button, Card, ChoiceGroup } from "@scouterna/wsj27-campfire-ui"
import type { ReactElement } from "react"

import { lagetChoiceOf } from "../../../model/laget"
import { presetOptions, type AnswerPreset } from "../../../model/new-poll"
import type { PollAudience } from "../../../model/Poll"
import { LagetMark } from "../../components/lagetmark/LagetMark"
import type { NewPollCardProps } from "./new-poll-form"

const presets: readonly { readonly label: string; readonly value: AnswerPreset }[] = [
  { label: "Läget", value: "laget" },
  { label: "Ja · Nej · Kanske", value: "yesno" },
  { label: "1–5", value: "scale" },
  { label: "Egna svar", value: "custom" },
]

const audiences: readonly { readonly label: string; readonly value: PollAudience }[] = [
  { label: "Ledare", value: "al" },
  { label: "CMT", value: "cmt" },
]

const kinds = {
  individual: {
    description: "Var och en svarar för sig. Bara du och kontingentchefen ser allas svar.",
    label: "En per person",
  },
  troop: {
    description:
      "Någon av avdelningens ledare svarar, och alla ledare kan ändra svaret medan frågan är öppen.",
    label: "En per avdelning",
  },
} as const

/**
 * Who answers: every unit once, or each person in the chosen groups for themselves – the one
 * choice that cannot be changed once the poll exists, so a poll that exists says it rather
 * than asks it.
 * @param props The form, the way to change it, and what is locked.
 * @returns The card.
 */
export function WhoCard(props: NewPollCardProps): ReactElement {
  const { form, idPrefix, locks, update } = props
  const chosen = form.kind === "troop" ? kinds.troop : kinds.individual
  return (
    <Card aside={locks.kind ? undefined : "Går inte att ändra sedan"} title="Vem svarar">
      <p className="newpoll-hidden" id={`${idPrefix}-kind`}>
        Vem svarar
      </p>
      {locks.kind ? (
        <p className="newpoll-fixed">
          <strong>{chosen.label}</strong>
          <span>{chosen.description}</span>
        </p>
      ) : (
        <ChoiceGroup
          labelledBy={`${idPrefix}-kind`}
          onChange={(kind) => {
            update({ kind })
          }}
          options={[
            {
              description:
                "Någon av avdelningens ledare svarar, och alla ledare kan ändra svaret medan frågan är öppen.",
              label: "En per avdelning",
              value: "troop",
            },
            {
              description:
                "Var och en svarar för sig. Bara du och kontingentchefen ser allas svar.",
              label: "En per person",
              value: "individual",
            },
          ]}
          value={form.kind}
        />
      )}
      {form.kind === "individual" && (
        <fieldset className="newpoll-checks">
          <legend className="newpoll-hidden">Vilka ska svara</legend>
          {audiences.map((candidate) => (
            <label className="newpoll-check" key={candidate.value}>
              <input
                checked={form.audience.includes(candidate.value)}
                disabled={locks.audience}
                onChange={(event) => {
                  update({
                    audience: event.target.checked
                      ? [...form.audience, candidate.value]
                      : form.audience.filter((value) => value !== candidate.value),
                  })
                }}
                type="checkbox"
              />
              {candidate.label}
            </label>
          ))}
        </fieldset>
      )}
    </Card>
  )
}

/**
 * What is asked: a title, and – when the title does not say it all – more about the question,
 * shown to whoever answers.
 * @param props The form, and the way to change it.
 * @returns The card.
 */
export function QuestionCard(props: NewPollCardProps): ReactElement {
  const { form, idPrefix, update } = props
  return (
    <Card title="Frågan">
      <div className="newpoll-fields">
        <div className="newpoll-field">
          <label htmlFor={`${idPrefix}-title`}>Rubrik</label>
          <input
            autoComplete="off"
            className="newpoll-input"
            id={`${idPrefix}-title`}
            onChange={(event) => {
              update({ title: event.target.value })
            }}
            placeholder="Läget"
            value={form.title}
          />
        </div>
        <div className="newpoll-field">
          <label htmlFor={`${idPrefix}-description`}>Mer om frågan – frivilligt</label>
          <input
            autoComplete="off"
            className="newpoll-input"
            id={`${idPrefix}-description`}
            onChange={(event) => {
              update({ description: event.target.value })
            }}
            placeholder="Hur är läget i dag?"
            value={form.description}
          />
        </div>
      </div>
    </Card>
  )
}

/**
 * Which answers the poll takes: a preset, or the creator's own.
 * @param props The form, and the way to change it.
 * @returns The card.
 */
export function AnswersCard(props: NewPollCardProps): ReactElement {
  const { form, idPrefix, locks, update } = props
  return (
    <Card title="Svar">
      <p className="newpoll-hidden" id={`${idPrefix}-preset`}>
        Svar
      </p>
      {!locks.options && (
        <ChoiceGroup
          labelledBy={`${idPrefix}-preset`}
          layout="row"
          onChange={(preset) => {
            update({ options: presetOptions(preset), preset })
          }}
          options={presets}
          value={form.preset}
        />
      )}
      {form.preset === "custom" && !locks.options ? (
        <OwnAnswers {...props} />
      ) : (
        <ol className="newpoll-answers">
          {form.options.map((option) => (
            <li className="newpoll-answer" key={option}>
              <LagetMark tone={lagetChoiceOf(option)?.tone} />
              {option}
            </li>
          ))}
        </ol>
      )}
      {locks.options && (
        <p className="newpoll-note">Svaren går inte att ändra när frågan har öppnat.</p>
      )}
      {form.preset === "laget" && form.kind === "troop" && (
        <p className="newpoll-note">
          Gul och röd kräver en kommentar, och svaren syns i Läget på Hem, på avdelningarna och på
          ärendena.
        </p>
      )}
    </Card>
  )
}

/**
 * The creator's own answers, a field each with the way to remove it, and the way to add one
 * more.
 * @param props The form, and the way to change it.
 * @returns The answers.
 */
function OwnAnswers(props: NewPollCardProps): ReactElement {
  const { form, idPrefix, update } = props
  const { options } = form
  return (
    <div className="newpoll-own">
      {options.map((option, index) => {
        const fieldId = `${idPrefix}-answer-${String(index)}`
        return (
          // The fields have no identity beyond their place, and one is only ever added at the
          // end, so the place keys it while it is written in.
          <div className="newpoll-own-row" key={fieldId}>
            <label className="newpoll-hidden" htmlFor={fieldId}>
              Svar {index + 1}
            </label>
            <input
              autoComplete="off"
              className="newpoll-input"
              id={fieldId}
              onChange={(event) => {
                update({
                  options: options.map((value, at) => (at === index ? event.target.value : value)),
                })
              }}
              placeholder={`Svar ${String(index + 1)}`}
              value={option}
            />
            <Button
              disabled={options.length <= 1}
              label="Ta bort"
              onPress={() => {
                update({ options: options.filter((_, at) => at !== index) })
              }}
              variant="plain"
            />
          </div>
        )
      })}
      <div className="newpoll-add">
        <Button
          label="Lägg till svar"
          onPress={() => {
            update({ options: [...options, ""] })
          }}
          variant="plain"
        />
      </div>
    </div>
  )
}
