Feature: Partial import recovery
  Scenario: First payment is saved
    Given the first payment
    Then the first result is recorded

  Scenario: Second payment needs retry
    Given the second payment
    Then the second result is recorded
