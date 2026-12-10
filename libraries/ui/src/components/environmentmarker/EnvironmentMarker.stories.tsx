import type { Meta, StoryObj } from "@storybook/react-vite"
import type { ReactElement } from "react"

import { EnvironmentMarker } from "./EnvironmentMarker"

const meta: Meta<typeof EnvironmentMarker> = {
  title: "Components/EnvironmentMarker",
  component: EnvironmentMarker,
}

export default meta

type Story = StoryObj<typeof EnvironmentMarker>

/**
 * Staging runs on real data, so it is red.
 */
export const Staging: Story = {
  args: { environment: "staging" },
}

/**
 * Dev runs the dev branch on the real back-end, in a brown that sits quietly beside
 * every unit theme.
 */
export const Development: Story = {
  name: "Dev",
  args: { environment: "dev" },
}

/**
 * A developer's own machine, in a plain neutral.
 */
export const Local: Story = {
  args: { environment: "local" },
}

/**
 * The three one under another, as a tester moving between them sees them.
 */
export const Every: Story = {
  render: (): ReactElement => (
    <div className="story-stack story-environment-markers">
      <EnvironmentMarker environment="staging" />
      <EnvironmentMarker environment="dev" />
      <EnvironmentMarker environment="local" />
    </div>
  ),
}
