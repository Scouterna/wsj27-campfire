import Foundation

/// Configuration read from Info.plist, whose values come from an xcconfig and the
/// settings the build was given.
///
/// The address of the web application is a build setting rather than a literal in the
/// source, so the shell can be pointed at another origin without a code change.
enum Config {
  private static let campfire: [String: String] = {
    guard let dictionary = Bundle.main.infoDictionary?["Campfire"] as? [String: String] else {
      fatalError("The Campfire dictionary is missing from Info.plist")
    }
    return dictionary
  }()

  /// The commit the shell was built from, in full, or `unknown` when the build could not
  /// tell.
  static let commit: String = value("Commit")

  /// The environment the scheme names, shown on screen and never used to decide anything
  /// else, because the origin alone says where the shell goes.
  static let environment: BuildEnvironment = {
    let name = value("Environment")
    guard let environment = BuildEnvironment(rawValue: name) else {
      fatalError("No environment is named \"\(name)\"")
    }
    return environment
  }()

  /// The build version – the release, or the release it follows plus a commit count.
  static let version: String = value("BuildVersion")

  /// Where the web application is served from.
  static let webOrigin: URL = {
    guard let url = URL(string: value("WebOrigin")) else {
      fatalError("WebOrigin in the Campfire dictionary in Info.plist is not a URL")
    }
    return url
  }()

  private static func value(_ key: String) -> String {
    guard let value = campfire[key], !value.isEmpty else {
      fatalError("\(key) is missing from the Campfire dictionary in Info.plist")
    }
    return value
  }
}
