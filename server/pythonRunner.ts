/**
 * Python 3 visualization helper with AST allowlisting, isolated interpreter
 * mode (-I), minimal environment forwarding, and a 4s execution timeout.
 *
 * Security boundary: this is NOT an OS-level or container sandbox; executed
 * Python runs with the OS privileges of the server process. Execution is
 * therefore disabled by default and requires explicit opt-in via
 * `RPX_ENABLE_PYTHON_RUNNER=1` strictly in trusted GM environments.
 */
import { spawn } from 'child_process';
import os from 'os';
import type { SessionState } from '../src/shared/types.ts';
import { sanitizeWidgetContent } from '../src/shared/engine.ts';

export const RPX_ENABLE_PYTHON_RUNNER_ENV = 'RPX_ENABLE_PYTHON_RUNNER';

export class PythonRunnerDisabledError extends Error {
  readonly code = 'python_runner_disabled';

  constructor(
    message = 'Serverseitige Python-Ausführung ist standardmäßig deaktiviert. Setze RPX_ENABLE_PYTHON_RUNNER=1 nur in vertrauenswürdigen Spielleiter-Umgebungen (Skripte laufen ohne OS-Sandbox unter dem Serverkonto).'
  ) {
    super(message);
    this.name = 'PythonRunnerDisabledError';
  }
}

export function isPythonRunnerEnabled(
  env: NodeJS.ProcessEnv = process.env
): boolean {
  return env[RPX_ENABLE_PYTHON_RUNNER_ENV]?.trim() === '1';
}

export interface PythonRunResult {
  ok: boolean;
  kind: 'svg' | 'html';
  content: string;
  stdout: string;
  durationMs: number;
}

export interface PythonCandidate {
  command: string;
  prefixArgs: string[];
}

const MAX_CODE_BYTES = 24 * 1024;
const MAX_OUTPUT_BYTES = 512 * 1024;
const TIMEOUT_MS = 6000;

let cachedCandidateKey: string | null = null;
let cachedCandidate: PythonCandidate | null = null;

export function resolvePythonCandidates(
  configuredBin: string | undefined = process.env.PYTHON_BIN,
  platform: NodeJS.Platform = process.platform
): PythonCandidate[] {
  const custom = configuredBin?.trim();
  if (custom) {
    return [{ command: custom, prefixArgs: [] }];
  }
  if (platform === 'win32') {
    return [
      { command: 'python', prefixArgs: [] },
      { command: 'py', prefixArgs: ['-3'] },
      { command: 'python3', prefixArgs: [] },
    ];
  }
  return [
    { command: 'python3', prefixArgs: [] },
    { command: '/usr/bin/python3', prefixArgs: [] },
    { command: '/opt/homebrew/bin/python3', prefixArgs: [] },
    { command: 'python', prefixArgs: [] },
  ];
}

export function buildSafePythonEnv(
  sourceEnv: NodeJS.ProcessEnv = process.env
): Record<string, string> {
  // Forward only minimal OS runtime variables needed by Python (especially on Windows)
  // and never expose API keys, GM tokens, or host secrets to the sandboxed script.
  const safe: Record<string, string> = {
    PYTHONIOENCODING: 'utf-8',
    PYTHONUTF8: '1',
  };
  for (const key of ['PATH', 'Path', 'SystemRoot', 'WINDIR', 'TEMP', 'TMP', 'TMPDIR']) {
    const val = sourceEnv[key];
    if (typeof val === 'string' && val.length > 0) {
      safe[key] = val;
    }
  }
  return safe;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildReadOnlySessionContext(state?: SessionState): Record<string, unknown> {
  if (!state) return {};
  return {
    world: {
      name: state.world.name,
      subtitle: state.world.subtitle,
      inGameTime: state.world.inGameTime,
      dayPhase: state.stage.dayPhase,
      theme: state.world.genreTheme,
    },
    characters: state.characters.map((c) => ({
      id: c.id,
      name: c.name,
      category: c.category,
      active: c.active,
      hp: c.needs.hp,
      maxHp: c.needs.maxHp,
      energy: c.needs.energy,
      hunger: c.needs.hunger,
      thirst: c.needs.thirst,
      mood: c.needs.mood,
      mapX: c.mapX ?? 50,
      mapY: c.mapY ?? 50,
      mapId: c.mapId ?? null,
    })),
    locations: state.locations.map((l) => ({
      id: l.id,
      name: l.name,
      kind: l.kind,
      x: l.x,
      y: l.y,
      mapId: l.mapId ?? null,
      visited: l.visited,
    })),
    missions: state.missions.map((m) => ({
      id: m.id,
      title: m.title,
      status: m.status,
      scope: m.scope,
    })),
    rules: {
      lifeUnitName: state.rules.lifeUnitName,
      mapScaleKmPerCm: state.rules.mapScaleKmPerCm,
      weapons: state.rules.weapons.map((w) => ({
        name: w.name,
        accuracy: w.accuracy,
        minDamage: w.minDamage,
        avgDamage: w.avgDamage,
        maxDamage: w.maxDamage,
      })),
    },
  };
}

export function buildPythonHarness(codeBase64: string, contextBase64: string): string {
  return `
import ast
import base64
import collections
import colorsys
import datetime
import functools
import html
import io
import itertools
import json
import math
import random
import re
import statistics
import sys
import textwrap

for _stream in (sys.stdout, sys.stderr):
    try:
        _stream.reconfigure(encoding='utf-8')
    except Exception:
        pass

try:
    sys.setrecursionlimit(256)
except Exception:
    pass

try:
    import resource
    resource.setrlimit(resource.RLIMIT_CPU, (4, 4))
except Exception:
    pass

ALLOWED_MODULES = {
    'math': math,
    'json': json,
    'random': random,
    'statistics': statistics,
    'datetime': datetime,
    'colorsys': colorsys,
    'html': html,
    'itertools': itertools,
    'functools': functools,
    'collections': collections,
    're': re,
    'textwrap': textwrap,
}

BLOCKED_NAMES = {
    'open', 'exec', 'eval', 'compile', 'input', 'breakpoint',
    'globals', 'locals', 'vars', 'dir', 'getattr', 'setattr',
    'delattr', 'type', 'object', 'memoryview', 'super', '__import__',
    '__builtins__', '__loader__', '__spec__', '__file__', '__package__'
}

user_code = base64.b64decode('${codeBase64}').decode('utf-8')
session_ctx = json.loads(base64.b64decode('${contextBase64}').decode('utf-8'))

try:
    tree = ast.parse(user_code, mode='exec')
except SyntaxError as e:
    sys.stderr.write(f'SyntaxError in Zeile {e.lineno}: {e.msg}\\n')
    sys.exit(2)

for node in ast.walk(tree):
    if isinstance(node, ast.Import):
        for alias in node.names:
            root = alias.name.split('.')[0]
            if root not in ALLOWED_MODULES:
                sys.stderr.write(f'Sicherheits-Block: Modul "{alias.name}" ist in der Visualisierungs-Sandbox nicht erlaubt.\\n')
                sys.exit(3)
    elif isinstance(node, ast.ImportFrom):
        root = (node.module or '').split('.')[0]
        if root not in ALLOWED_MODULES:
            sys.stderr.write(f'Sicherheits-Block: Modul "{node.module}" ist in der Visualisierungs-Sandbox nicht erlaubt.\\n')
            sys.exit(3)
    elif isinstance(node, ast.Attribute):
        if node.attr.startswith('_'):
            sys.stderr.write(f'Sicherheits-Block: Geschuetztes Attribut "{node.attr}" ist nicht erlaubt.\\n')
            sys.exit(3)
    elif isinstance(node, ast.Name):
        if node.id.startswith('__') or node.id in BLOCKED_NAMES:
            sys.stderr.write(f'Sicherheits-Block: Bezeichner "{node.id}" ist nicht erlaubt.\\n')
            sys.exit(3)

def safe_import(name, globals=None, locals=None, fromlist=(), level=0):
    root = name.split('.')[0]
    if root not in ALLOWED_MODULES:
        raise ImportError(f'Modul "{name}" ist in der Sandbox gesperrt.')
    return ALLOWED_MODULES[root]

stdout_buf = io.StringIO()
def safe_print(*args, sep=' ', end='\\n', **kwargs):
    stdout_buf.write(sep.join(str(a) for a in args) + end)

safe_builtins = {
    '__import__': safe_import,
    'abs': abs,
    'all': all,
    'any': any,
    'bin': bin,
    'bool': bool,
    'chr': chr,
    'dict': dict,
    'divmod': divmod,
    'enumerate': enumerate,
    'filter': filter,
    'float': float,
    'format': format,
    'frozenset': frozenset,
    'hex': hex,
    'int': int,
    'isinstance': isinstance,
    'len': len,
    'list': list,
    'map': map,
    'max': max,
    'min': min,
    'oct': oct,
    'ord': ord,
    'pow': pow,
    'print': safe_print,
    'range': range,
    'repr': repr,
    'reversed': reversed,
    'round': round,
    'set': set,
    'slice': slice,
    'sorted': sorted,
    'str': str,
    'sum': sum,
    'tuple': tuple,
    'zip': zip,
    'Exception': Exception,
    'ValueError': ValueError,
    'KeyError': KeyError,
    'IndexError': IndexError,
    'ZeroDivisionError': ZeroDivisionError,
}

env = {
    '__builtins__': safe_builtins,
    'SESSION': session_ctx,
}

compiled = compile(tree, '<chronik_widget>', 'exec')
try:
    exec(compiled, env, env)
except Exception as exc:
    sys.stderr.write(f'{type(exc).__name__}: {exc}\\n')
    sys.exit(4)

out_svg = env.get('OUTPUT_SVG')
out_html = env.get('OUTPUT_HTML')
printed = stdout_buf.getvalue()

result = {
    'stdout': printed,
    'outputSvg': out_svg if isinstance(out_svg, str) else None,
    'outputHtml': out_html if isinstance(out_html, str) else None,
}
sys.stdout.write(json.dumps(result))
`;
}

class CandidateUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CandidateUnavailableError';
  }
}

function executeHarnessWithCandidate(
  candidate: PythonCandidate,
  harness: string,
  startedAt: number
): Promise<PythonRunResult> {
  return new Promise<PythonRunResult>((resolve, reject) => {
    const child = spawn(candidate.command, [...candidate.prefixArgs, '-I', '-'], {
      shell: false,
      cwd: os.tmpdir(),
      env: buildSafePythonEnv(),
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });

    let stdoutBytes = 0;
    let stderrBytes = 0;
    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        try {
          child.kill();
        } catch {
          // Ignore kill errors on exited child
        }
        reject(new Error('Python-Skript hat das Zeitlimit von 4 Sekunden überschritten.'));
      }
    }, TIMEOUT_MS);

    child.stdout.on('data', (chunk: Buffer) => {
      stdoutBytes += chunk.length;
      if (stdoutBytes > MAX_OUTPUT_BYTES) {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          try {
            child.kill();
          } catch {
            // Ignore kill errors
          }
          reject(new Error('Python-Ausgabe überschreitet das Limit von 512 KB.'));
        }
        return;
      }
      stdoutChunks.push(chunk);
    });

    child.stderr.on('data', (chunk: Buffer) => {
      stderrBytes += chunk.length;
      if (stderrBytes <= 64 * 1024) {
        stderrChunks.push(chunk);
      }
    });

    child.on('error', (err: NodeJS.ErrnoException) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        if (err.code === 'ENOENT' || err.code === 'EACCES') {
          reject(new CandidateUnavailableError(`Python nicht gefunden (${candidate.command}): ${err.message}`));
        } else {
          reject(new Error(`Python-Ausführung nicht verfügbar: ${err.message}`));
        }
      }
    });

    child.on('close', (exitCode) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const durationMs = Date.now() - startedAt;
      const errText = Buffer.concat(stderrChunks).toString('utf-8').trim();

      // Windows Store App Execution Alias returns 9009 or prints a Microsoft Store stub notice
      if (
        exitCode === 9009 ||
        errText.includes('Microsoft Store') ||
        errText.includes('WindowsApps')
      ) {
        reject(new CandidateUnavailableError(`Windows Store Python-Stub übersprungen (${candidate.command}).`));
        return;
      }

      if (exitCode !== 0) {
        reject(new Error(errText || `Python-Ausführung abgebrochen (Code ${exitCode}).`));
        return;
      }

      try {
        const rawOut = Buffer.concat(stdoutChunks).toString('utf-8');
        const parsed = JSON.parse(rawOut) as {
          stdout?: string;
          outputSvg?: string | null;
          outputHtml?: string | null;
        };

        const stdout = (parsed.stdout ?? '').trim();
        let kind: 'svg' | 'html' = 'html';
        let content = '';

        if (parsed.outputSvg && parsed.outputSvg.trim()) {
          kind = 'svg';
          content = parsed.outputSvg.trim();
        } else if (parsed.outputHtml && parsed.outputHtml.trim()) {
          kind = 'html';
          content = parsed.outputHtml.trim();
        } else if (stdout.toLowerCase().includes('<svg')) {
          const svgStart = stdout.toLowerCase().indexOf('<svg');
          kind = 'svg';
          content = stdout.slice(svgStart);
        } else if (
          stdout.toLowerCase().includes('<!doctype html') ||
          stdout.toLowerCase().includes('<html') ||
          stdout.toLowerCase().includes('<div') ||
          stdout.toLowerCase().includes('<table')
        ) {
          kind = 'html';
          content = stdout;
        } else {
          kind = 'html';
          content = `<!doctype html><html lang="de"><head><meta charset="utf-8" /><style>body{margin:0;padding:28px;background:#11151d;color:#f3ede2;font-family:ui-monospace,monospace}pre{white-space:pre-wrap;line-height:1.55;font-size:14px;background:#191f2a;border:1px solid rgba(212,163,89,0.28);border-radius:10px;padding:18px}</style></head><body><pre>${escapeHtml(stdout || 'Skript erfolgreich ohne Ausgabe beendet.')}</pre></body></html>`;
        }

        const safeContent = sanitizeWidgetContent(kind, content);
        resolve({
          ok: true,
          kind,
          content: safeContent,
          stdout,
          durationMs,
        });
      } catch (parseErr) {
        reject(
          new Error(
            parseErr instanceof Error ? parseErr.message : 'Python-Ausgabe konnte nicht gelesen werden.'
          )
        );
      }
    });

    child.stdin.on('error', () => {
      // Handled via child error/close
    });
    child.stdin.write(harness);
    child.stdin.end();
  });
}

export async function runSandboxedPython(
  code: string,
  state?: SessionState
): Promise<PythonRunResult> {
  if (!isPythonRunnerEnabled()) {
    throw new PythonRunnerDisabledError();
  }
  const startedAt = Date.now();
  const trimmedCode = typeof code === 'string' ? code.trim() : '';
  if (!trimmedCode) {
    throw new Error('Python-Code darf nicht leer sein.');
  }
  if (Buffer.byteLength(trimmedCode, 'utf-8') > MAX_CODE_BYTES) {
    throw new Error('Python-Skript überschreitet das Größenlimit von 24 KB.');
  }

  const codeB64 = Buffer.from(trimmedCode, 'utf-8').toString('base64');
  const ctxB64 = Buffer.from(JSON.stringify(buildReadOnlySessionContext(state)), 'utf-8').toString('base64');
  const harness = buildPythonHarness(codeB64, ctxB64);

  const envKey = `${process.platform}:${process.env.PYTHON_BIN ?? ''}`;
  const allCandidates = resolvePythonCandidates();
  const ordered =
    cachedCandidate && cachedCandidateKey === envKey
      ? [
          cachedCandidate,
          ...allCandidates.filter(
            (c) =>
              c.command !== cachedCandidate!.command ||
              c.prefixArgs.join(' ') !== cachedCandidate!.prefixArgs.join(' ')
          ),
        ]
      : allCandidates;

  let lastUnavailableErr: Error | null = null;
  for (const candidate of ordered) {
    try {
      const result = await executeHarnessWithCandidate(candidate, harness, startedAt);
      cachedCandidateKey = envKey;
      cachedCandidate = candidate;
      return result;
    } catch (err) {
      if (err instanceof CandidateUnavailableError) {
        lastUnavailableErr = err;
        continue;
      }
      throw err;
    }
  }

  throw new Error(
    `Python-3-Interpreter nicht gefunden (${lastUnavailableErr?.message ?? 'kein Kandidat ausführbar'}). Optional PYTHON_BIN setzen.`
  );
}
