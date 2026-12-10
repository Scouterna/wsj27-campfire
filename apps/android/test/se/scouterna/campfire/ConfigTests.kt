package se.scouterna.campfire

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.DisplayName
import org.junit.jupiter.api.Test

@DisplayName("the configuration")
class ConfigTests {
  @Test
  fun `reads the web origin the build settings put in BuildConfig`() {
    // A break anywhere between the product flavor, the generated BuildConfig, and the
    // source leaves the shell nowhere to load from. The tests always run the local
    // flavor, whose origin is this machine.
    assertEquals("http://localhost:8000", Config.webOrigin)
  }

  @Test
  fun `reads the environment the flavor names`() {
    assertEquals(BuildEnvironment.Local, Config.environment)
  }

  @Test
  fun `reads a commit, whether passed in or asked of git`() {
    assertTrue(Config.commit.matches(Regex("unknown|[0-9a-f]{40}")), Config.commit)
  }
}
