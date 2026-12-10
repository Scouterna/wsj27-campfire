import SwiftUI

/// The shell, drawing one screen so that the project, the schemes, and the toolchain
/// have something to build and run – the app's name, and under it the build: its
/// environment, its version, and its commit.
@main
struct CampfireApp: App {
  var body: some Scene {
    WindowGroup {
      VStack(spacing: 4) {
        Text("app.name")
        Text(
          String(
            format: String(localized: "build.caption"),
            String(localized: Config.environment.label),
            Config.version,
            String(Config.commit.prefix(shortCommitLength)),
          ),
        )
        .font(.caption)
        .foregroundStyle(.secondary)
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
  }
}

/// How many characters of a commit are shown, as git abbreviates it.
private let shortCommitLength = 7

private extension BuildEnvironment {
  /// The localized key naming an environment on screen.
  var label: String.LocalizationValue {
    switch self {
      case .dev: "environment.dev"
      case .local: "environment.local"
      case .prod: "environment.prod"
      case .staging: "environment.staging"
    }
  }
}
