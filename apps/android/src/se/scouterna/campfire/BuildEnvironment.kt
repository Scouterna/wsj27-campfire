package se.scouterna.campfire

/** Where a build of the shell runs, as the web application names the same four. */
enum class BuildEnvironment {
  Dev,
  Local,
  Prod,
  Staging,
  ;

  companion object {
    /**
     * Reads the name a flavor gives its environment.
     *
     * @param name the lowercase name, as the build file sets it
     * @return the environment it names
     * @throws IllegalArgumentException when no environment has that name, since a flavor
     *   that names none is a broken build rather than a fifth environment
     */
    fun of(name: String): BuildEnvironment =
      entries.firstOrNull { it.name.lowercase() == name }
        ?: throw IllegalArgumentException("No environment is named \"$name\"")
  }
}
