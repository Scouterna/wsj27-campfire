/// Where a build of the shell runs, as the web application names the same four.
///
/// The raw value is the lowercase name a scheme gives its environment.
enum BuildEnvironment: String {
  case dev
  case local
  case prod
  case staging
}
