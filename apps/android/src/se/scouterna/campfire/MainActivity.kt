package se.scouterna.campfire

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp

/**
 * The shell's one activity, drawing one screen so that the project, the flavors, and the
 * toolchain have something to build and run – the app's name, and under it the build:
 * its environment, its version, and its commit.
 */
class MainActivity : ComponentActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    enableEdgeToEdge()

    setContent {
      // Plain white or black from the system appearance rather than Material's tinted
      // surfaces, matching the Apple shell. enableEdgeToEdge reads the same setting for
      // the status bar icons, so the two always contrast.
      val dark = isSystemInDarkTheme()

      MaterialTheme {
        // The surface fills the window and the inset sits inside it, so its color runs
        // under the transparent system bars – padding the surface itself would leave the
        // launch window's blue showing through behind them.
        Surface(
          modifier = Modifier.fillMaxSize(),
          color = if (dark) Color.Black else Color.White,
          contentColor = if (dark) Color.White else Color.Black,
        ) {
          Box(
            modifier = Modifier.fillMaxSize().safeDrawingPadding(),
            contentAlignment = Alignment.Center,
          ) {
            Column(
              horizontalAlignment = Alignment.CenterHorizontally,
              verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
              Text(text = stringResource(R.string.app_name))
              Text(
                text =
                  stringResource(
                    R.string.build_caption,
                    stringResource(Config.environment.label),
                    Config.version,
                    Config.commit.take(SHORT_COMMIT_LENGTH),
                  ),
                style = MaterialTheme.typography.labelMedium,
                color = LocalContentColor.current.copy(alpha = CAPTION_ALPHA),
              )
            }
          }
        }
      }
    }
  }
}

/** How strongly the build caption reads beside the app's name, as a secondary line. */
private const val CAPTION_ALPHA = 0.6f

/** How many characters of a commit are shown, as git abbreviates it. */
private const val SHORT_COMMIT_LENGTH = 7

/** The string resource naming an environment on screen. */
private val BuildEnvironment.label: Int
  get() =
    when (this) {
      BuildEnvironment.Dev -> R.string.environment_dev
      BuildEnvironment.Local -> R.string.environment_local
      BuildEnvironment.Prod -> R.string.environment_prod
      BuildEnvironment.Staging -> R.string.environment_staging
    }
