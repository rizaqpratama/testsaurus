Feature: Invalid outline import
  Scenario Outline: Invalid payment <method>
    Given payment method <method>
    Then checkout succeeds
    Examples:
      | method | _idx |
      | card   | 0    |
      | wallet | 0    |
