package se.scouterna.campfire

/**
 * Configuration read from BuildConfig, whose values come from the product flavor and the
 * properties the build was given.
 *
 * The address of the web application is a build setting rather than a literal in the
 * source, so the shell can be pointed at another origin without a code change.
 */
object Config {
  /**
   * The commit the shell was built from, in full, or `unknown` when the build could not
   * tell.
   */
  val commit: String = BuildConfig.CAMPFIRE_COMMIT

  /**
   * The environment the flavor names, shown on screen and never used to decide anything
   * else, because the origin alone says where the shell goes.
   */
  val environment: BuildEnvironment = BuildEnvironment.of(BuildConfig.CAMPFIRE_ENVIRONMENT)

  /** The build version – the release, or the release it follows plus a commit count. */
  val version: String = BuildConfig.VERSION_NAME

  /** Where the web application is served from. */
  val webOrigin: String = BuildConfig.CAMPFIRE_WEB_ORIGIN
}
