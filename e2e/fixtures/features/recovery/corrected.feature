Feature: Corrected import
  Scenario: Corrected payment import
    Given an eligible customer
    When checkout is confirmed
    Then the corrected payment is accepted
