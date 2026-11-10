@qa-import
Feature: Checkout QA import
  Background:
    Given the shop is open

  @card
  Scenario: Customer pays by card
    Given an eligible customer
    When the customer pays by card
    Then the order is accepted

  @wallet
  Scenario Outline: Customer pays with <method>
    Given an eligible customer
    When the customer pays with <method>
    Then the order is <outcome>

    Examples:
      | method | outcome  |
      | wallet | accepted |
      | token  | declined |
