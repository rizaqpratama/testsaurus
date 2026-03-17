import { StreamLanguage, LanguageSupport } from '@codemirror/language';

const KEYWORDS = [
  'Feature',
  'Background',
  'Scenario',
  'Scenario Outline',
  'Scenario Template',
  'Examples',
  'Given',
  'When',
  'Then',
  'And',
  'But',
  'Rule',
  'Example',
];

// Pre-compile once — not on every token() call
const KEYWORD_PATTERNS = KEYWORDS.map((kw) => ({
  kw,
  re: new RegExp(`^(\\s*)(${kw})\\s*:?\\s*`),
}));

const TABLE_ROW_RE   = /^\s*\|/;
const STEP_RE        = /^\s*(Given|When|Then|And|But)\s+/;
const ANGLE_RE       = /<[^>]+>/;
const DOCSTRING_RE   = /"""/;
const NUMBER_RE      = /\d+(\.\d+)?/;
const COMMENT_RE     = /^\s*#/;
const TAG_RE         = /^\s*@[^\s]+/;

interface GherkinState {
  inTableRow: boolean;
}

const gherkinLanguageDefinition = StreamLanguage.define<GherkinState>({
  name: 'gherkin',

  startState: () => ({ inTableRow: false }),
  copyState:  (state) => ({ ...state }),

  token(stream, state) {
    // Decide once per line, at the very first character, whether this is a table row.
    // We look at the full line string (stream.string) so mid-line calls still know
    // their context without re-checking the regex every token.
    if (stream.sol()) {
      state.inTableRow = TABLE_ROW_RE.test(stream.string);
    }

    // ── Table row mode ───────────────────────────────────────────────────────
    if (state.inTableRow) {
      if (stream.eatSpace()) return null;
      if (stream.peek() === '|') {
        stream.next();
        return 'operator';
      }
      if (stream.match(ANGLE_RE))  return 'string';
      if (stream.match(NUMBER_RE)) return 'number';
      // Plain cell text — advance one char at a time
      stream.next();
      return null;
    }

    // ── Normal line mode ─────────────────────────────────────────────────────

    // Comment
    if (stream.match(COMMENT_RE)) {
      stream.skipToEnd();
      return 'comment';
    }

    // Tag annotation
    if (stream.match(TAG_RE)) return 'meta';

    // Docstring (triple-quote block)
    if (stream.match(DOCSTRING_RE)) {
      stream.skipToEnd();
      return 'string';
    }

    // Angle-bracket placeholders  <param>
    if (stream.match(ANGLE_RE)) return 'string';

    // Block / step keywords — only sensible at/near line start
    if (stream.sol() || stream.column() === 0) {
      for (const { re } of KEYWORD_PATTERNS) {
        if (stream.match(re)) return 'keyword';
      }
    }

    // Step keywords (Given / When / Then / And / But) anywhere on line
    if (stream.match(STEP_RE)) return 'keyword';

    // Numbers
    if (stream.match(NUMBER_RE)) return 'number';

    // Whitespace
    if (stream.eatSpace()) return null;

    // Advance by one character so CodeMirror never stalls
    stream.next();
    return null;
  },

  languageData: {
    commentTokens: { line: '#' },
  },
});

export function gherkinLanguage() {
  return new LanguageSupport(gherkinLanguageDefinition);
}
