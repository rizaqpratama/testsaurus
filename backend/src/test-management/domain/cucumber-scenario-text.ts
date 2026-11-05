import { Injectable } from '@nestjs/common';
import { DefinitionStep, MAX_ACTION_WORD_EXPANSION_DEPTH, ParsedActionWord, RawStep } from './cucumber-source.types';

@Injectable()
export class CucumberScenarioText {
  constructor(
    
  ) {}

  parseActionWordDefinition(
    id: string,
    name: string,
    definition: string,
  ): ParsedActionWord {
    const lines = definition.split(/\r?\n/);
    const firstLine = lines.find((line) => line.trim().length > 0)?.trim() ?? '';
    const headerMatch = firstLine.match(/^actionword\s+'(.+?)'(?:\s+\((.*)\))?\s+do$/i);
    const params = headerMatch?.[2]
      ? this.parseAssignmentList(headerMatch[2])
      : {};
    const steps = this.parseDefinition(definition);

    return {
      id,
      name,
      params,
      steps,
    };
  }

  parseAssignmentList(input: string): Record<string, string> {
    const result: Record<string, string> = {};
    const parts: string[] = [];
    let current = '';
    let inQuotes = false;

    for (let i = 0; i < input.length; i++) {
      const char = input[i];
      const prev = i > 0 ? input[i - 1] : '';

      if (char === '"' && prev !== '\\') {
        inQuotes = !inQuotes;
      }

      if (char === ',' && !inQuotes) {
        if (current.trim()) parts.push(current.trim());
        current = '';
        continue;
      }

      current += char;
    }

    if (current.trim()) parts.push(current.trim());

    for (const part of parts) {
      const eqIndex = part.indexOf('=');
      if (eqIndex === -1) continue;
      const key = part.slice(0, eqIndex).trim();
      let value = part.slice(eqIndex + 1).trim();
      if (value.startsWith('"') && value.endsWith('"')) {
        value = value.slice(1, -1);
      }
      result[key] = value;
    }

    return result;
  }

  resolveTemplateValue(value: string, bindings: Record<string, string>): string {
    let resolved = value;

    for (const [key, boundValue] of Object.entries(bindings)) {
      const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      resolved = resolved.replace(new RegExp(`"${escaped}"`, 'g'), `"${boundValue}"`);
      resolved = resolved.replace(new RegExp(`\\b${escaped}\\b`, 'g'), boundValue);
    }

    return resolved;
  }

  renderStepExtras(bindings: Record<string, string>): string[] {
    const lines: string[] = [];
    if (bindings.__datatable) {
      const rows = bindings.__datatable
        .split('\n')
        .map((r) => r.trim())
        .filter((r) => r.length > 0);
      for (const row of rows) {
        lines.push(`  ${row}`);
      }
    }
    if (bindings.__free_text) {
      lines.push(`  """`);
      const freeTextLines = bindings.__free_text.split('\n');
      for (const ftLine of freeTextLines) {
        lines.push(`  ${ftLine}`);
      }
      lines.push(`  """`);
    }
    return lines;
  }

  renderCallStep(
    keyword: string | undefined,
    stepText: string,
    bindings: Record<string, string>,
  ): string[] {
    return [`${keyword ?? 'When'} ${stepText}`, ...this.renderStepExtras(bindings)];
  }

  parseDefinition(definition: string): DefinitionStep[] {
    const rawLines = definition.split(/\r?\n/);
    const lines: string[] = [];

    // Accumulate multi-line call statements by tracking parentheses balance
    let buffer = '';
    let parenDepth = 0;
    for (const rawLine of rawLines) {
      const line = rawLine.trim();
      if (!line.length) continue;

      // Start of a call statement that may span multiple lines
      if (!buffer && /^call\b/i.test(line)) {
        buffer = line;
        parenDepth = 0;
        for (const ch of line) {
          if (ch === '(') parenDepth++;
          else if (ch === ')') parenDepth--;
        }
        if (parenDepth <= 0) {
          lines.push(buffer);
          buffer = '';
          parenDepth = 0;
        }
        continue;
      }

      if (buffer) {
        buffer += '\n' + rawLine; // keep original indentation for quoted content
        for (const ch of rawLine) {
          if (ch === '(') parenDepth++;
          else if (ch === ')') parenDepth--;
        }
        if (parenDepth <= 0) {
          lines.push(buffer.trim());
          buffer = '';
          parenDepth = 0;
        }
        continue;
      }

      lines.push(line);
    }
    // If we still have a dangling buffer, push it so it's not lost
    if (buffer) {
      lines.push(buffer.trim());
    }

    const result: DefinitionStep[] = [];

    for (const line of lines) {
      if (/^scenario\b/i.test(line) || /^end$/i.test(line)) {
        continue;
      }

      const actionMatch = line.match(/^step\s+\{action:\s*"(.+?)"\s*\}$/im);
      if (actionMatch) {
        result.push({ kind: 'action', value: actionMatch[1] });
        continue;
      }

      const resultMatch = line.match(/^step\s+\{result:\s*"(.+?)"\s*\}$/im);
      if (resultMatch) {
        result.push({ kind: 'result', value: resultMatch[1] });
        continue;
      }

      // Multiline-safe: use the /s (dotAll) flag so . matches newlines inside the parens
      const callMatch = line.match(/^call(?:\s+(given|when|then|and|but))?\s+'(.+?)'(?:\s+\((.+)\))?$/is);
      if (callMatch) {
        const keyword = callMatch[1]
          ? `${callMatch[1].charAt(0).toUpperCase()}${callMatch[1].slice(1).toLowerCase()}` as 'Given' | 'When' | 'Then' | 'And' | 'But'
          : undefined;
        const callee = callMatch[2];
        const args = callMatch[3]?.trim();
        result.push({
          kind: 'call',
          value: args ? `${callee} (${args})` : callee,
          keyword,
          targetName: callee,
          args: args ? this.parseAssignmentList(args) : {},
        });
        continue;
      }
    }

    return result;
  }

  reconstructDefinitionGherkin(
    steps: DefinitionStep[],
    scenarioName: string,
    actionWords: Map<string, ParsedActionWord>,
    bindings: Record<string, string> = {},
    depth = 0,
  ): string {
    if (!steps.length) return `  Scenario: ${scenarioName}`;
    if (depth > MAX_ACTION_WORD_EXPANSION_DEPTH) return `  Scenario: ${scenarioName}`;

    const lines: string[] = [`  Scenario: ${scenarioName}`];
    let hasGiven = false;

    for (const step of steps) {
      const value = this.resolveTemplateValue(step.value, bindings).trim();
      if (!value) continue;

      if (/^(Given|When|Then|And|But)\s/i.test(value)) {
        lines.push(`    ${value}`);
        if (/^Given\s/i.test(value)) hasGiven = true;
        continue;
      }

      if (step.kind === 'result') {
        lines.push(`    Then ${value}`);
        continue;
      }

      if (step.kind === 'action') {
        lines.push(`    ${hasGiven ? 'When' : 'Given'} ${value}`);
        hasGiven = true;
        continue;
      }

      const actionWord = actionWords.get(step.targetName);
      const stepBindings: Record<string, string> = { ...bindings };
      for (const [key, rawValue] of Object.entries(step.args)) {
        stepBindings[key] = this.resolveTemplateValue(rawValue, bindings);
      }

      if (!actionWord) {
        const stepLines = this.renderCallStep(
          step.keyword,
          this.resolveTemplateValue(step.targetName, stepBindings),
          stepBindings,
        );
        for (const l of stepLines) {
          lines.push(`    ${l}`);
          if (/^Given\s/i.test(l)) hasGiven = true;
        }
        hasGiven = true;
        continue;
      }

      const childBindings: Record<string, string> = { ...actionWord.params, ...stepBindings };

      const expanded = this.expandActionWord(actionWord, actionWords, childBindings, depth + 1);
      if (expanded.length === 0) {
        const stepLines = this.renderCallStep(
          step.keyword,
          this.resolveTemplateValue(step.targetName, stepBindings),
          stepBindings,
        );
        for (const l of stepLines) {
          lines.push(`    ${l}`);
          if (/^Given\s/i.test(l)) hasGiven = true;
        }
        hasGiven = true;
        continue;
      }
      for (const expandedLine of expanded) {
        if (!expandedLine.trim()) continue;
        lines.push(`    ${expandedLine}`);
        if (/^Given\s/i.test(expandedLine)) hasGiven = true;
      }

      const extras = this.renderStepExtras(stepBindings);
      for (const extra of extras) {
        lines.push(`    ${extra}`);
      }

      hasGiven = true;
    }

    return lines.join('\n');
  }

  expandActionWord(
    actionWord: ParsedActionWord,
    actionWords: Map<string, ParsedActionWord>,
    bindings: Record<string, string>,
    depth: number,
  ): string[] {
    if (depth > MAX_ACTION_WORD_EXPANSION_DEPTH) return [];

    const lines: string[] = [];

    for (const step of actionWord.steps) {
      const value = this.resolveTemplateValue(step.value, bindings).trim();
      if (!value) continue;

      if (step.kind === 'action') {
        lines.push(`When ${value}`);
        continue;
      }

      if (step.kind === 'result') {
        lines.push(`Then ${value}`);
        continue;
      }

      const nested = actionWords.get(step.targetName);
      const stepBindings: Record<string, string> = { ...bindings };
      for (const [key, rawValue] of Object.entries(step.args)) {
        stepBindings[key] = this.resolveTemplateValue(rawValue, bindings);
      }

      if (!nested) {
        const stepLines = this.renderCallStep(
          step.keyword,
          this.resolveTemplateValue(step.targetName, stepBindings),
          stepBindings,
        );
        lines.push(...stepLines);
        continue;
      }

      const childBindings: Record<string, string> = { ...nested.params, ...stepBindings };

      const nestedLines = this.expandActionWord(nested, actionWords, childBindings, depth + 1);
      if (nestedLines.length === 0) {
        const stepLines = this.renderCallStep(
          step.keyword,
          this.resolveTemplateValue(step.targetName, stepBindings),
          stepBindings,
        );
        lines.push(...stepLines);
        continue;
      }

      lines.push(...nestedLines);
      const extras = this.renderStepExtras(stepBindings);
      if (extras.length > 0) {
        lines.push(...extras);
      }
    }

    return lines;
  }

  reconstructGherkin(steps: RawStep[], scenarioName: string): string {
    if (!steps?.length) return `  Scenario: ${scenarioName}`;

    const lines: string[] = [`  Scenario: ${scenarioName}`];

    for (const step of steps) {
      if (step.keyword !== undefined && step.value !== undefined) {
        lines.push(`    ${step.keyword} ${step.value}`);
        continue;
      }
      if (step.action) {
        lines.push(`    ${step.action.trim()}`);
      }
      if (step.result) {
        const result = step.result.trim();
        const hasKeyword = /^(Given|When|Then|And|But)\s/i.test(result);
        lines.push(`    ${hasKeyword ? result : `Then ${result}`}`);
      }
    }

    return lines.join('\n');
  }
}
