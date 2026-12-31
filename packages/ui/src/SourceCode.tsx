import './SourceCode.css';

type TokenKind =
  | 'comment'
  | 'keyword'
  | 'number'
  | 'plain'
  | 'punctuation'
  | 'string'
  | 'type';

type Token = { kind: TokenKind; value: string };

const keywords = new Set([
  'as',
  'async',
  'await',
  'break',
  'case',
  'catch',
  'class',
  'const',
  'continue',
  'default',
  'else',
  'enum',
  'export',
  'extends',
  'false',
  'finally',
  'for',
  'from',
  'function',
  'if',
  'implements',
  'import',
  'in',
  'instanceof',
  'interface',
  'keyof',
  'let',
  'new',
  'of',
  'private',
  'protected',
  'public',
  'readonly',
  'return',
  'satisfies',
  'static',
  'super',
  'switch',
  'this',
  'throw',
  'true',
  'try',
  'type',
  'typeof',
  'undefined',
  'var',
  'void',
  'while',
]);
const punctuation = new Set('{}()[];,.?:+-*/%=!<>&|@'.split(''));

/** 只做轻量的 TypeScript 词法着色，够读源码且不额外引入高亮引擎。 */
function tokenize(source: string) {
  const lines: Token[][] = [[]];
  let plain = '';

  function append(kind: TokenKind, value: string) {
    const parts = value.split('\n');
    parts.forEach((part, index) => {
      if (index > 0) lines.push([]);
      if (!part) return;
      const row = lines[lines.length - 1];
      const previous = row[row.length - 1];
      if (previous?.kind === kind) previous.value += part;
      else row.push({ kind, value: part });
    });
  }
  function flushPlain() {
    if (!plain) return;
    append('plain', plain);
    plain = '';
  }

  let index = 0;
  while (index < source.length) {
    const char = source[index];
    const next = source[index + 1];
    if (char === '/' && next === '/') {
      flushPlain();
      const end = source.indexOf('\n', index);
      const stop = end < 0 ? source.length : end;
      append('comment', source.slice(index, stop));
      index = stop;
      continue;
    }
    if (char === '/' && next === '*') {
      flushPlain();
      const end = source.indexOf('*/', index + 2);
      const stop = end < 0 ? source.length : end + 2;
      append('comment', source.slice(index, stop));
      index = stop;
      continue;
    }
    if (char === "'" || char === '"' || char === '`') {
      flushPlain();
      let end = index + 1;
      while (end < source.length) {
        if (source[end] === '\\') {
          end += 2;
          continue;
        }
        if (source[end] === char) {
          end += 1;
          break;
        }
        end += 1;
      }
      append('string', source.slice(index, end));
      index = end;
      continue;
    }
    if (/[A-Za-z_$]/.test(char)) {
      flushPlain();
      let end = index + 1;
      while (end < source.length && /[\w$]/.test(source[end])) end += 1;
      const word = source.slice(index, end);
      const kind: TokenKind = keywords.has(word)
        ? 'keyword'
        : /^[A-Z]/.test(word)
          ? 'type'
          : 'plain';
      append(kind, word);
      index = end;
      continue;
    }
    if (/[0-9]/.test(char)) {
      flushPlain();
      let end = index + 1;
      while (end < source.length && /[\d._]/.test(source[end])) end += 1;
      append('number', source.slice(index, end));
      index = end;
      continue;
    }
    if (punctuation.has(char)) {
      flushPlain();
      append('punctuation', char);
      index += 1;
      continue;
    }
    plain += char;
    index += 1;
  }
  flushPlain();
  if (lines.length > 1 && lines[lines.length - 1].length === 0) lines.pop();
  return lines;
}

/** 带语法着色、行号和独立滚动区域的源码块。 */
export function SourceCode({
  code,
  label = '源码与用法',
}: {
  code: string;
  label?: string;
}) {
  const lines = tokenize(code);
  return (
    <pre className="source-code" tabIndex={0} aria-label={label}>
      <code>
        {lines.map((tokens, line) => (
          <span className="source-line" data-line={line + 1} key={line}>
            {tokens.map((token, index) =>
              token.kind === 'plain' ? (
                token.value
              ) : (
                <span
                  className={'source-token source-' + token.kind}
                  key={index}
                >
                  {token.value}
                </span>
              ),
            )}
          </span>
        ))}
      </code>
    </pre>
  );
}
