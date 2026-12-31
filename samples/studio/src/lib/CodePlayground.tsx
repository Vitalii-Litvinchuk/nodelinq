import { createMemo, createSignal, For, Show } from 'solid-js';

export interface CodePlaygroundProps {
  readonly label?: string;
  readonly initialCode: string;
  readonly scope: Record<string, unknown>;
}

type TokenKind = 'plain' | 'comment' | 'string' | 'keyword' | 'number' | 'call';

interface CodeToken {
  readonly key: number;
  readonly kind: TokenKind;
  readonly text: string;
}

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor as new (
  ...args: string[]
) => (...values: unknown[]) => Promise<unknown>;

const TOKEN_REGEX =
  /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|(`(?:\\.|[^`\\])*`|'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*")|\b(const|let|var|return|await|async|new|function|if|else|for|of|in|try|catch|finally|throw|true|false|null|undefined|void)\b|\b(\d+(?:\.\d+)?)\b|([A-Za-z_$][\w$]*)(?=\s*\()/g;

function tokenizeCode(source: string): CodeToken[] {
  const tokens: CodeToken[] = [];
  let cursor = 0;
  TOKEN_REGEX.lastIndex = 0;
  let match = TOKEN_REGEX.exec(source);
  while (match !== null) {
    if (match.index > cursor) {
      tokens.push({ key: tokens.length, kind: 'plain', text: source.slice(cursor, match.index) });
    }
    let kind: TokenKind = 'plain';
    if (match[1] !== undefined) kind = 'comment';
    else if (match[2] !== undefined) kind = 'string';
    else if (match[3] !== undefined) kind = 'keyword';
    else if (match[4] !== undefined) kind = 'number';
    else if (match[5] !== undefined) kind = 'call';
    tokens.push({ key: tokens.length, kind, text: match[0] });
    cursor = match.index + match[0].length;
    match = TOKEN_REGEX.exec(source);
  }
  if (cursor < source.length) {
    tokens.push({ key: tokens.length, kind: 'plain', text: source.slice(cursor) });
  }
  // Keep a trailing newline aligned with textarea height/scroll.
  if (source.endsWith('\n')) {
    tokens.push({ key: tokens.length, kind: 'plain', text: ' ' });
  }
  return tokens;
}

function formatResult(value: unknown): string {
  if (value === undefined) return 'undefined';
  if (value === null) return 'null';
  if (typeof value === 'string') return value;
  if (value instanceof Map) {
    return `Map { ${Array.from(value.entries()).map(([k, v]) => `${String(k)} => ${JSON.stringify(v)}`).join(', ')} }`;
  }
  if (value instanceof Set) {
    return `Set { ${Array.from(value.values()).map((v) => JSON.stringify(v)).join(', ')} }`;
  }
  if (ArrayBuffer.isView(value)) {
    return `${value.constructor.name} [${Array.from(value as unknown as ArrayLike<number | bigint>).join(', ')}]`;
  }
  if (
    typeof value === 'object' &&
    value !== null &&
    '$' in value &&
    typeof (value as { toArray?: unknown }).toArray === 'function'
  ) {
    return JSON.stringify((value as unknown as { toArray(): unknown[] }).toArray(), null, 2);
  }
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

export function CodePlayground(props: CodePlaygroundProps) {
  const [code, setCode] = createSignal(props.initialCode);
  const [output, setOutput] = createSignal<string | null>(null);
  const [error, setError] = createSignal<string | null>(null);
  const [elapsedMs, setElapsedMs] = createSignal<number | null>(null);
  const [running, setRunning] = createSignal(false);

  let highlightRef: HTMLPreElement | undefined;
  const tokens = createMemo(() => tokenizeCode(code()));

  const syncScroll = (target: HTMLTextAreaElement) => {
    if (highlightRef !== undefined) {
      highlightRef.scrollTop = target.scrollTop;
      highlightRef.scrollLeft = target.scrollLeft;
    }
  };

  const runCode = async () => {
    setRunning(true);
    setError(null);
    const keys = Object.keys(props.scope);
    const values = keys.map((k) => props.scope[k]);
    const t0 = performance.now();
    try {
      const fn = new AsyncFunction(...keys, code());
      const result = await fn(...values);
      setElapsedMs(performance.now() - t0);
      setOutput(formatResult(result));
    } catch (err) {
      setElapsedMs(performance.now() - t0);
      setOutput(null);
      setError(err instanceof Error ? `${err.name}: ${err.message}` : String(err));
    } finally {
      setRunning(false);
    }
  };

  const resetCode = () => {
    setCode(props.initialCode);
    setOutput(null);
    setError(null);
    setElapsedMs(null);
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      void runCode();
      return;
    }
    if (event.key === 'Tab') {
      const el = event.currentTarget as HTMLTextAreaElement;
      const start = el.selectionStart;
      const end = el.selectionEnd;
      event.preventDefault();
      const next = `${code().slice(0, start)}  ${code().slice(end)}`;
      setCode(next);
      queueMicrotask(() => {
        el.selectionStart = start + 2;
        el.selectionEnd = start + 2;
        syncScroll(el);
      });
    }
  };

  return (
    <div class="playground">
      <div class="playground-bar">
        <span class="panel-label">{props.label ?? 'Editable Example'}</span>
        <div class="playground-actions">
          <Show when={elapsedMs() !== null}>
            <span class="playground-time">{elapsedMs()!.toFixed(2)} ms</span>
          </Show>
          <button type="button" class="btn btn-sm" onClick={resetCode}>
            Reset
          </button>
          <button type="button" class="btn btn-primary btn-sm" disabled={running()} onClick={() => void runCode()}>
            {running() ? 'Running…' : 'Run'}
          </button>
        </div>
      </div>

      <div class="editor-stack">
        <pre ref={(el) => { highlightRef = el; }} class="code-highlight" aria-hidden="true">
          <code>
            <For each={tokens()} keyed={(tok) => tok.key}>
              {(tok) => (tok().kind === 'plain' ? tok().text : <span class={`tok-${tok().kind}`}>{tok().text}</span>)}
            </For>
          </code>
        </pre>
        <textarea
          class="code-editor"
          wrap="off"
          spellcheck="false"
          autocomplete="off"
          autocapitalize="off"
          data-gramm="false"
          data-gramm_editor="false"
          data-enable-grammarly="false"
          rows={Math.max(8, code().split('\n').length)}
          value={code()}
          onInput={(e) => {
            setCode(e.currentTarget.value);
            syncScroll(e.currentTarget);
          }}
          onScroll={(e) => syncScroll(e.currentTarget)}
          onKeyDown={handleKeyDown}
          aria-label={props.label ?? 'Editable code example'}
        />
      </div>

      <Show when={error()}>
        <div class="callout callout-danger">{error()}</div>
      </Show>
      <Show when={output() !== null}>
        <pre class="output-box playground-out">{output()}</pre>
      </Show>
    </div>
  );
}
