#!/usr/bin/env node
/**
 * Direct client for the local nox.control MCP endpoint.
 *
 * Purpose: when the editor recompiles (domain reload) the control server
 * restarts, and anything that keeps a long-lived session — including the VS
 * Code MCP integration — fails for a while. This script talks the same
 * JSON-RPC protocol but *waits* instead of failing, so a call can be issued
 * from a terminal at any moment.
 *
 * Endpoint and token are read from the VS Code MCP config by default:
 *   ~/.config/Code/User/mcp.json  ->  servers.<name>.url / .headers.Authorization
 *
 * Usage
 *   node index.js list [--json]                 List tools
 *   node index.js schema <tool>                 Show a tool's input schema
 *   node index.js call <tool> [--json JSON] [k=v ...]
 *   node index.js <tool> [k=v ...]              Shorthand for `call`
 *   node index.js ping                          Wait until the server answers
 *   node index.js wait [--timeout 300]          Same, with an explicit budget
 *
 * Options
 *   --wait[=seconds]   Keep retrying while the server is down (default 180,
 *                      0 disables). Applied automatically to `call`/shorthand.
 *   --timeout=seconds  Alias of --wait.
 *   --raw              Print the whole JSON-RPC response.
 *   --url=URL          Override the endpoint (or env NOX_MCP_URL).
 *   --token=TOKEN      Override the bearer token (or env NOX_MCP_TOKEN).
 *                       Prefer the env var: argv is visible in `ps`.
 *   --quiet, -q        Only the payload, no decorations.
 *
 * Values in `k=v` are parsed as JSON when possible (`true`, `2`, `null`,
 * `[1,2]`, `{"a":1}`), otherwise kept as strings. `k:=<json>` forces JSON.
 * Nested keys with dots (`filter.name=x`) build nested objects.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PROTOCOL_VERSION = '2025-06-18';
const CLIENT_INFO = { name: 'nox-index', version: '1.0.0' };

// --- token sources ---------------------------------------------------------

/**
 * The control server persists its own token, and regenerates it whenever the
 * config is recreated. Reading it from there beats any copy in `mcp.json`,
 * which goes stale (that is what a 401 after a reload looks like).
 */
function readServerToken() {
  const candidates = [
    process.env.NOX_CONTROL_CONFIG,
    path.join(os.homedir(), '.config', 'nox', 'config.json'),
  ].filter(Boolean);

  for (const file of candidates) {
    try {
      const json = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
      const nested = json.settings && json.settings.control && json.settings.control._token;
      const flat = json['settings.control._token'];
      const token = nested || flat;
      if (token) return { token, source: file };
    } catch {
      // missing or half-written file: another source may still work
    }
  }
  return null;
}

// --- configuration ---------------------------------------------------------

function loadConfig() {
  const candidates = [
    process.env.NOX_MCP_CONFIG,
    path.join(os.homedir(), '.config', 'Code', 'User', 'mcp.json'),
    path.join(os.homedir(), '.config', 'Code - Insiders', 'User', 'mcp.json'),
  ].filter(Boolean);

  for (const file of candidates) {
    let raw;
    try {
      raw = fs.readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    const json = JSON.parse(raw.replace(/^\uFEFF/, ''));
    const servers = json.servers || json.mcpServers || {};
    for (const [name, cfg] of Object.entries(servers)) {
      if (!cfg || !cfg.url) continue;
      const auth = (cfg.headers && (cfg.headers.Authorization || cfg.headers.authorization)) || '';
      if (!/\/mcp\/?$/.test(cfg.url) && !cfg.url.startsWith('http')) continue;
      return { name, url: cfg.url, token: auth.replace(/^Bearer\s+/i, ''), source: file };
    }
  }
  return null;
}

function resolveEndpoint(args) {
  const cfg = loadConfig();
  const url = args.url || process.env.NOX_MCP_URL || (cfg && cfg.url);
  const live = readServerToken();
  const token =
    args.token || process.env.NOX_MCP_TOKEN || (live && live.token) || (cfg && cfg.token);
  if (!url) {
    die('no MCP endpoint found. Set NOX_MCP_URL or add a server to ~/.config/Code/User/mcp.json');
  }
  if (!token) {
    die('no MCP token found. Set NOX_MCP_TOKEN or add an Authorization header to ~/.config/Code/User/mcp.json');
  }
  return {
    url,
    token,
    server: cfg ? cfg.name : 'custom',
    source: live ? live.source : cfg ? cfg.source : 'env',
  };
}

// --- transport -------------------------------------------------------------

class RpcClient {
  constructor(endpoint, opts = {}) {
    this.url = endpoint.url;
    this.token = endpoint.token;
    this.sessionId = null;
    this.verbose = opts.verbose !== false;
  }

  headers() {
    const h = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      Authorization: `Bearer ${this.token}`,
    };
    if (this.sessionId) h['Mcp-Session-Id'] = this.sessionId;
    return h;
  }

  /**
   * Re-read the token the server actually stores. A reload can regenerate it,
   * which turns every later call into a 401 even though the endpoint is fine.
   * Returns true when the token changed.
   */
  refreshToken() {
    const live = readServerToken();
    if (!live || live.token === this.token) return false;
    this.token = live.token;
    this.sessionId = null;
    return true;
  }

  /** One HTTP round-trip. Throws typed errors the retry loop understands. */
  async post(payload, { retryableOnly = false } = {}) {
    let response;
    try {
      response = await fetch(this.url, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(120_000),
      });
    } catch (error) {
      // Connection refused/reset: the editor is reloading and the listener is
      // gone. Nothing about this is fatal, just come back later.
      const retryable = true;
      throw Object.assign(new Error(`transport: ${error.cause?.code || error.message}`), {
        retryable,
        cause: error,
      });
    }

    if (response.status === 401 || response.status === 403) {
      // Retryable only through `refreshToken`: `withRetry` would loop forever on
      // a genuinely wrong token, so the flag is set by `request()` instead.
      throw Object.assign(new Error(`unauthorized (${response.status}): token rejected`), {
        retryable: false,
        unauthorized: true,
      });
    }
    if (response.status >= 500 || response.status === 408 || response.status === 429) {
      throw Object.assign(new Error(`server busy (${response.status})`), { retryable: true });
    }

    const sessionId = response.headers.get('mcp-session-id');
    if (sessionId) this.sessionId = sessionId;

    const text = (await response.text()).replace(/^\uFEFF/, '');
    if (!response.ok) {
      throw Object.assign(new Error(`http ${response.status}: ${text.slice(0, 200)}`), {
        retryable: response.status === 404 ? false : true,
      });
    }
    if (!text.trim()) return null; // notifications answer with an empty body
    return parseBody(text, this.verbose);
  }

  async initialize() {
    const reply = await this.post({
      jsonrpc: '2.0',
      id: 'init',
      method: 'initialize',
      params: { protocolVersion: PROTOCOL_VERSION, capabilities: {}, clientInfo: CLIENT_INFO },
    });
    if (reply && reply.error) {
      throw Object.assign(new Error(`initialize failed: ${reply.error.message}`), { retryable: false });
    }
    // Best effort: some servers only accept tools/* after this notification.
    try {
      await this.post({ jsonrpc: '2.0', method: 'notifications/initialized' });
    } catch (error) {
      if (!error.retryable) throw error;
    }
    return reply ? reply.result : null;
  }

  /** Full request with a single re-initialize on a dead session. */
  async request(method, params, { needsSession = true } = {}) {
    if (needsSession && !this.sessionId) await this.initialize();
    const payload = { jsonrpc: '2.0', id: `${method}-${Date.now()}`, method };
    if (params !== undefined) payload.params = params;

    let reply;
    try {
      reply = await this.post(payload);
    } catch (error) {
      if (error.unauthorized && this.refreshToken()) {
        // A reload rotated the token: hand shake again with the fresh one.
        await this.initialize();
        reply = await this.post(payload);
      } else if (needsSession && error.retryable) {
        // A restart invalidates the session id: hand shake once more, then retry.
        this.sessionId = null;
        await this.initialize();
        reply = await this.post(payload);
      } else {
        throw error;
      }
    }
    if (!reply) {
      throw Object.assign(new Error('empty response'), { retryable: true });
    }
    if (reply.error) {
      const message = String(reply.error.message || '');
      const retryable = /not initialized|session|restarting|busy/i.test(message);
      throw Object.assign(new Error(`rpc error ${reply.error.code}: ${message}`), { retryable });
    }
    return reply.result;
  }
}

/** Responses are JSON, or SSE (`data: {...}` lines) when the server streams. */
function parseBody(text, verbose) {
  const trimmed = text.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    return JSON.parse(trimmed);
  }
  const events = trimmed
    .split(/\r?\n/)
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(5).trim())
    .filter(Boolean);
  if (!events.length) {
    throw Object.assign(new Error(`unparsable response: ${trimmed.slice(0, 120)}`), { retryable: true });
  }
  if (verbose && events.length > 1) {
    process.stderr.write(`note: ignored ${events.length - 1} intermediate SSE event(s)\n`);
  }
  return JSON.parse(events[events.length - 1]);
}

// --- retry loop ------------------------------------------------------------

async function withRetry(label, fn, budgetMs, verbose) {
  const started = Date.now();
  let attempt = 0;
  for (;;) {
    try {
      return await fn();
    } catch (error) {
      const remaining = budgetMs - (Date.now() - started);
      if (!error.retryable || remaining <= 0) throw error;
      attempt += 1;
      if (verbose && attempt === 1) {
        process.stderr.write(`waiting for the control server (${label}): ${error.message}\n`);
      }
      if (verbose && attempt % 20 === 0) {
        process.stderr.write(`  still waiting… ${Math.round(remaining / 1000)}s left\n`);
      }
      await sleep(Math.min(1000, Math.max(200, remaining)));
    }
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// --- argument handling -----------------------------------------------------

function parseArgs(argv) {
  const args = { positional: [], values: {}, json: null };
  for (let i = 0; i < argv.length; i += 1) {
    const item = argv[i];
    if (item === '--raw') args.raw = true;
    else if (item === '--json' && argv[i + 1] && argv[i + 1].trim().startsWith('{')) {
      args.json = JSON.parse(argv[++i]);
    } else if (item === '--json') args.jsonOnly = true;
    else if (item === '--quiet' || item === '-q') args.quiet = true;
    else if (item === '--wait') args.wait = 180;
    else if (item.startsWith('--wait=')) args.wait = Number(item.slice(7));
    else if (item.startsWith('--timeout=')) args.wait = Number(item.slice(10));
    else if (item.startsWith('--url=')) args.url = item.slice(6);
    else if (item.startsWith('--token=')) args.token = item.slice(8);
    else if (/^[A-Za-z0-9_.:-]+:?=/.test(item) && !item.startsWith('-')) {
      const forceJson = /^[A-Za-z0-9_.]+:=/.test(item);
      const [rawKey, ...rest] = item.split(forceJson ? ':=' : '=');
      const rawValue = rest.join('=');
      setPath(args.values, rawKey, forceJson ? JSON.parse(rawValue) : coerce(rawValue));
    } else args.positional.push(item);
  }
  return args;
}

function setPath(target, key, value) {
  const parts = key.split('.');
  let cursor = target;
  for (const part of parts.slice(0, -1)) {
    if (typeof cursor[part] !== 'object' || cursor[part] === null) cursor[part] = {};
    cursor = cursor[part];
  }
  cursor[parts[parts.length - 1]] = value;
}

function coerce(value) {
  const trimmed = value.trim();
  if (trimmed === '') return '';
  try {
    return JSON.parse(trimmed);
  } catch {
    return value;
  }
}

// --- output ----------------------------------------------------------------

function printResult(result, args) {
  if (args.raw) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    return;
  }
  if (!result) return;

  const blocks = Array.isArray(result.content) ? result.content : [];
  const texts = blocks.filter((b) => b.type === 'text').map((b) => b.text);
  const others = blocks.filter((b) => b.type !== 'text');

  if (texts.length) process.stdout.write(`${texts.join('\n')}\n`);
  if (args.jsonOnly || (!texts.length && result.structuredContent)) {
    process.stdout.write(`${JSON.stringify(result.structuredContent ?? result.value ?? result, null, 2)}\n`);
  }
  if (others.length) {
    const summary = others.map((b) => b.type + (b.mimeType ? `:${b.mimeType}` : '')).join(', ');
    process.stderr.write(`[${others.length} non-text block(s): ${summary}]\n`);
  }
  if (result.isError) process.exitCode = 2;
}

function die(message) {
  process.stderr.write(`error: ${message}\n`);
  process.exit(1);
}

// --- commands --------------------------------------------------------------

function usage() {
  const text = fs.readFileSync(process.argv[1], 'utf8');
  const header = text.slice(text.indexOf('/**'), text.indexOf('*/') + 2);
  process.stdout.write(`${header.replace(/^\/\*\*|\*\/$/g, '').replace(/^ \* ?/gm, '')}\n`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const command = args.positional[0];

  if (!command || command === 'help' || command === '-h' || command === '--help') {
    usage();
    return;
  }

  // `list` and `schema` are local conveniences, everything else is a tool call.
  const isLocal = command === 'list' || command === 'schema' || command === 'ping' || command === 'wait';
  const endpoint = resolveEndpoint(args);
  const client = new RpcClient(endpoint, { verbose: !args.quiet });

  if (!isLocal && !args.quiet) {
    process.stderr.write(`→ ${command} @ ${endpoint.server} (${endpoint.url})\n`);
  }

  if (command === 'ping' || command === 'wait') {
    const budget = (args.wait ?? 180) * 1000;
    const tools = await withRetry('ping', () => client.request('tools/list'), budget, !args.quiet);
    process.stdout.write(`ok: ${tools.tools.length} tools available\n`);
    return;
  }

  if (command === 'list') {
    const tools = await withRetry('list', () => client.request('tools/list'), (args.wait ?? 30) * 1000, !args.quiet);
    if (args.raw || args.jsonOnly) {
      process.stdout.write(`${JSON.stringify(tools, null, 2)}\n`);
      return;
    }
    const width = Math.max(...tools.tools.map((t) => t.name.length));
    for (const tool of tools.tools) {
      const firstLine = String(tool.description || '').split('\n')[0];
      process.stdout.write(`${tool.name.padEnd(width)}  ${firstLine}\n`);
    }
    return;
  }

  if (command === 'schema') {
    const name = args.positional[1];
    if (!name) die('usage: index.js schema <tool>');
    const tools = await withRetry('schema', () => client.request('tools/list'), (args.wait ?? 30) * 1000, !args.quiet);
    const tool = tools.tools.find((t) => t.name === name);
    if (!tool) die(`unknown tool "${name}" (try: node index.js list)`);
    process.stdout.write(`${JSON.stringify(tool, null, 2)}\n`);
    return;
  }

  const toolName = command === 'call' ? args.positional[1] : command;
  if (!toolName) die('usage: index.js call <tool> [k=v ...]');
  const toolArgs = args.json ? { ...args.json, ...args.values } : args.values;
  const budget = (args.wait ?? 180) * 1000;

  const result = await withRetry(
    toolName,
    () => client.request('tools/call', { name: toolName, arguments: toolArgs }),
    budget,
    !args.quiet,
  );
  printResult(result, args);
}

main().catch((error) => {
  process.stderr.write(`failed: ${error.message}\n`);
  if (error.retryable) {
    process.stderr.write('the control server did not come back in time; is Unity running?\n');
  }
  if (error.unauthorized) {
    process.stderr.write(
      'no token works: check ~/.config/nox/config.json (settings.control._token) and `~/.config/Code/User/mcp.json`.\n',
    );
  }
  process.exit(1);
});
