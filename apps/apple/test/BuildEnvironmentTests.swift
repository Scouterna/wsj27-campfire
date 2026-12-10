import Testing
@testable import Campfire

@Suite("an environment")
struct BuildEnvironmentTests {
  @Test
  func `is read from the lowercase name a scheme gives it`() {
    #expect(BuildEnvironment(rawValue: "staging") == .staging)
  }

  @Test
  func `refuses a name no environment has`() {
    #expect(BuildEnvironment(rawValue: "Staging") == nil)
  }
}
