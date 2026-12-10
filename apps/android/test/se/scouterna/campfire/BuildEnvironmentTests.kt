package se.scouterna.campfire

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.DisplayName
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows

@DisplayName("an environment")
class BuildEnvironmentTests {
  @Test
  fun `is read from the lowercase name a flavor gives it`() {
    assertEquals(BuildEnvironment.Staging, BuildEnvironment.of("staging"))
  }

  @Test
  fun `refuses a name no environment has`() {
    assertThrows<IllegalArgumentException> { BuildEnvironment.of("Staging") }
  }
}
