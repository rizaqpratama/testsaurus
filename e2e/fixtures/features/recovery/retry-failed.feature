Feature: Partial import recovery
  Scenario: Second payment needs retry
    Given the second payment
    Then the second result is recorded
