#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '../../../..');
const SKIP = new Set(['bin', 'obj', 'Library', 'Temp']);

const KEYWORDS = new Set([
	'abstract', 'as', 'base', 'bool', 'break', 'byte', 'case', 'catch', 'char', 'checked', 'class',
	'const', 'continue', 'decimal', 'default', 'delegate', 'do', 'double', 'else', 'enum', 'event',
	'explicit', 'extern', 'false', 'finally', 'fixed', 'float', 'for', 'foreach', 'goto', 'if',
	'implicit', 'in', 'int', 'interface', 'internal', 'is', 'lock', 'long', 'namespace', 'new',
	'null', 'object', 'operator', 'out', 'override', 'params', 'private', 'protected', 'public',
	'readonly', 'ref', 'return', 'sbyte', 'sealed', 'short', 'sizeof', 'stackalloc', 'static',
	'string', 'struct', 'switch', 'this', 'throw', 'true', 'try', 'typeof', 'uint', 'ulong',
	'unchecked', 'unsafe', 'ushort', 'using', 'var', 'virtual', 'void', 'volatile', 'while',
	'async', 'await', 'yield', 'nameof', 'when', 'where', 'get', 'set', 'add', 'remove', 'value',
	'partial', 'record', 'with', 'init',
]);

const BAD_RETURN = new Set([
	'return', 'throw', 'await', 'yield', 'var', 'else', 'case', 'goto', 'lock', 'using', 'new',
	'if', 'for', 'foreach', 'while', 'do', 'switch', 'catch', 'try', 'finally', 'checked',
	'unchecked', 'in', 'out', 'is', 'as', 'where', 'from', 'select', 'let', 'orderby', 'group',
	'join', 'into', 'on', 'equals', 'by', 'ascending', 'descending', 'default', 'fixed', 'sizeof',
	'stackalloc', 'typeof', 'nameof', 'this', 'base', 'true', 'false', 'null', 'null!', 'await',
]);

const TYPE_RE = /\b(class|struct|interface|enum|record)\s+([A-Za-z_]\w*)/g;
const METHOD_RE = /^[ \t]*(?:(?:public|private|protected|internal|static|virtual|override|abstract|async|sealed|new|unsafe|extern|partial|readonly)\s+)*([A-Za-z_][\w\.<>\[\],\?]*(?:\s*<[^;{}()\r\n]*>)?(?:\s*\[\])?\s+)([A-Za-z_]\w*)\s*(?:<[^;{}()\r\n]*>)?\s*\(([^;{}()]*(?:\([^()]*\)[^;{}()]*)*)?\)\s*(?:where\s+[^\r\n{;]+)?(\{|=>|;)/gm;
const CALL_RE = /\b([A-Za-z_]\w*)\s*(?:<[^<>;{}()\r\n]*>)?\s*\(/g;

function stripText(text) {
	const n = text.length;
	let out = '';
	let i = 0;
	let last = 0;
	const blank = (s) => s.replace(/[^\r\n]/g, ' ');

	while (i < n) {
		const c = text.charCodeAt(i);
		const d = i + 1 < n ? text.charCodeAt(i + 1) : 0;

		if (c === 47 && d === 47) {
			out += text.slice(last, i);
			const nl = text.indexOf('\n', i);
			const end = nl < 0 ? n : nl;
			out += ' '.repeat(end - i);
			i = last = end;
		} else if (c === 47 && d === 42) {
			out += text.slice(last, i);
			const close = text.indexOf('*/', i + 2);
			const end = close < 0 ? n : close + 2;
			out += blank(text.slice(i, end));
			i = last = end;
		} else if (c === 64 && d === 34) {
			out += text.slice(last, i);
			let j = i + 2;
			while (j < n) {
				if (text.charCodeAt(j) === 34) {
					if (j + 1 < n && text.charCodeAt(j + 1) === 34) { j += 2; continue; }
					j++;
					break;
				}
				j++;
			}
			out += blank(text.slice(i, j));
			i = last = j;
		} else if (c === 34) {
			out += text.slice(last, i);
			let j = i + 1;
			while (j < n) {
				const ch = text.charCodeAt(j);
				if (ch === 92) { j += 2; continue; }
				if (ch === 34) { j++; break; }
				if (ch === 10) break;
				j++;
			}
			out += blank(text.slice(i, j));
			i = last = j;
		} else if (c === 39) {
			out += text.slice(last, i);
			let j = i + 1;
			while (j < n) {
				const ch = text.charCodeAt(j);
				if (ch === 92) { j += 2; continue; }
				if (ch === 39) { j++; break; }
				if (ch === 10) break;
				j++;
			}
			out += blank(text.slice(i, j));
			i = last = j;
		} else {
			i++;
		}
	}

	out += text.slice(last);
	return out;
}

function braceMap(text) {
	const map = new Map();
	const stack = [];
	for (let i = 0; i < text.length; i++) {
		const c = text.charCodeAt(i);
		if (c === 123) stack.push(i);
		else if (c === 125 && stack.length > 0) map.set(stack.pop(), i);
	}
	return map;
}

function findSemicolon(text, from) {
	let round = 0;
	let curly = 0;
	let square = 0;
	for (let i = from; i < text.length; i++) {
		const c = text.charCodeAt(i);
		if (c === 40) round++;
		else if (c === 41) round--;
		else if (c === 123) curly++;
		else if (c === 125) { if (curly === 0) return i; curly--; }
		else if (c === 91) square++;
		else if (c === 93) square--;
		else if (c === 59 && round <= 0 && curly <= 0 && square <= 0) return i;
	}
	return text.length - 1;
}

function lineIndex(text) {
	const starts = [0];
	for (let i = 0; i < text.length; i++)
		if (text.charCodeAt(i) === 10) starts.push(i + 1);
	return starts;
}

function lineOf(starts, index) {
	let lo = 0;
	let hi = starts.length - 1;
	while (lo < hi) {
		const mid = (lo + hi + 1) >> 1;
		if (starts[mid] <= index) lo = mid;
		else hi = mid - 1;
	}
	return lo + 1;
}

function parseParamTypes(params) {
	const map = new Map();
	if (!params) return map;
	const parts = [];
	let depth = 0;
	let cur = '';
	for (const ch of params) {
		if (ch === '<' || ch === '(' || ch === '[') depth++;
		else if (ch === '>' || ch === ')' || ch === ']') depth--;
		if (ch === ',' && depth === 0) { parts.push(cur); cur = ''; } else cur += ch;
	}
	if (cur.trim()) parts.push(cur);
	for (let part of parts) {
		part = part.replace(/\[[^\]]*\]/g, ' ').trim();
		const eq = part.indexOf('=');
		if (eq >= 0) part = part.slice(0, eq).trim();
		part = part.replace(/^(?:(?:this|ref|out|in|params|scoped)\s+)+/, '');
		const m = /^(.+?)\s+([A-Za-z_]\w*)$/.exec(part.trim());
		if (m) map.set(m[2], m[1].trim());
	}
	return map;
}

function simpleTypeName(type) {
	if (!type) return '';
	return type.replace(/<.*$/, '').replace(/\[\]/g, '').split('.').pop().trim();
}

function walk(dir, out) {
	let entries;
	try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
	for (const entry of entries) {
		if (entry.isDirectory()) {
			if (SKIP.has(entry.name)) continue;
			walk(path.join(dir, entry.name), out);
		} else if (entry.isFile() && entry.name.endsWith('.cs')) {
			out.push(path.join(dir, entry.name));
		}
	}
}

const asmdefCache = new Map();

function asmdefOf(dir) {
	if (asmdefCache.has(dir)) return asmdefCache.get(dir);
	let cursor = dir;
	let name = '';
	while (cursor && cursor.length >= ROOT.length) {
		let files = [];
		try { files = fs.readdirSync(cursor).filter((f) => f.endsWith('.asmdef')); } catch { files = []; }
		if (files.length > 0) {
			try {
				const raw = fs.readFileSync(path.join(cursor, files[0]), 'utf8');
				const m = raw.match(/"name"\s*:\s*"([^"]+)"/);
				if (m) name = m[1];
			} catch { /* ignore */ }
			break;
		}
		const parent = path.dirname(cursor);
		if (parent === cursor) break;
		cursor = parent;
	}
	asmdefCache.set(dir, name);
	return name;
}

function relPath(full) {
	return path.relative(ROOT, full).replace(/\\/g, '/');
}

let GRAPH = null;

function buildGraph() {
	if (GRAPH) return GRAPH;

	const packagesDir = path.join(ROOT, 'Packages');
	const packages = fs.readdirSync(packagesDir, { withFileTypes: true })
		.filter((e) => e.isDirectory() && e.name.startsWith('nox.'))
		.map((e) => e.name)
		.sort();

	const files = [];
	for (const pkg of packages) walk(path.join(packagesDir, pkg), files);
	files.sort();

	const nodes = [];
	const types = [];
	const methods = [];
	const typeByName = new Map();
	const methodByName = new Map();
	const cleanCache = new Map();

	for (const full of files) {
		let text;
		try { text = fs.readFileSync(full, 'utf8'); } catch { continue; }
		const rel = relPath(full);
		const pkg = rel.split('/')[1] || '';
		const clean = stripText(text);
		const starts = lineIndex(text);
		const braces = braceMap(clean);
		cleanCache.set(rel, clean);

		const namespaces = [];
		for (const m of clean.matchAll(/\bnamespace\s+([A-Za-z_][\w\.]*)/g))
			if (!namespaces.includes(m[1])) namespaces.push(m[1]);

		const usings = [];
		for (const m of clean.matchAll(/^[ \t]*using\s+(?:static\s+)?([A-Za-z_][\w\.]*)\s*;/gm))
			if (!usings.includes(m[1])) usings.push(m[1]);

		const fileTypes = [];
		const spans = [];
		TYPE_RE.lastIndex = 0;
		let tm;
		while ((tm = TYPE_RE.exec(clean))) {
			const brace = clean.indexOf('{', tm.index + tm[0].length);
			if (brace < 0) continue;
			const between = clean.slice(tm.index + tm[0].length, brace);
			if (between.includes(';')) continue;
			const end = braces.get(brace) ?? clean.length - 1;
			spans.push({ kind: tm[1], name: tm[2], start: tm.index, bodyStart: brace, bodyEnd: end });
		}

		spans.sort((a, b) => a.bodyStart - b.bodyStart || b.bodyEnd - a.bodyEnd);
		for (const span of spans) {
			let outer = null;
			for (const other of spans) {
				if (other === span) continue;
				if (other.bodyStart < span.start && span.bodyEnd <= other.bodyEnd) {
					if (other.name === span.name) continue;
					if (!outer || (other.bodyEnd - other.bodyStart) < (outer.bodyEnd - outer.bodyStart))
						outer = other;
				}
			}
			span.outer = outer;
			span.fullName = outer ? outer.fullName + '.' + span.name : span.name;
			types.push({
				name: span.name,
				fullName: span.fullName,
				kind: span.kind,
				file: rel,
				package: pkg,
				namespace: namespaces[0] || '',
				line: lineOf(starts, span.start),
				nodeIndex: nodes.length,
			});
			fileTypes.push(span.name);
			if (!typeByName.has(span.name)) typeByName.set(span.name, []);
			typeByName.get(span.name).push(types.length - 1);
		}

		const fileMethods = [];
		for (const span of spans) {
			if (span.kind === 'enum') continue;
			const bodyText = clean.slice(span.bodyStart + 1, span.bodyEnd);
			METHOD_RE.lastIndex = 0;
			let mm;
			let cursor = 0;
			let depth = 0;
			while ((mm = METHOD_RE.exec(bodyText))) {
				if (mm.index < cursor) continue;
				for (let i = cursor; i < mm.index; i++) {
					const c = bodyText.charCodeAt(i);
					if (c === 123) depth++;
					else if (c === 125) depth--;
				}
				cursor = mm.index;
				if (depth !== 0) continue;

				const headTrim = mm[0].trim();
				const firstToken = (headTrim.match(/^[A-Za-z_]\w*/) || [''])[0];
				if (BAD_RETURN.has(firstToken)) continue;

				const ret = mm[1].trim();
				const name = mm[2];
				if (KEYWORDS.has(name) || BAD_RETURN.has(ret.split(/[\s<.]/)[0])) continue;

				const tail = mm[4];
				const tailIndex = span.bodyStart + 1 + mm.index + mm[0].lastIndexOf(tail);
				let bodyFrom = -1;
				let bodyTo = -1;
				if (tail === '{') {
					bodyFrom = tailIndex;
					bodyTo = braces.get(tailIndex) ?? clean.length - 1;
				} else if (tail === '=>') {
					bodyFrom = tailIndex;
					bodyTo = findSemicolon(clean, tailIndex);
				}

				const params = (mm[3] || '').replace(/\s+/g, ' ').trim();
				const method = {
					id: methods.length,
					name,
					typeFull: span.fullName,
					typeName: span.name,
					namespace: namespaces[0] || '',
					package: pkg,
					file: rel,
					nodeIndex: nodes.length,
					line: lineOf(starts, span.bodyStart + 1 + mm.index),
					returnType: ret,
					params,
					paramTypes: parseParamTypes(params),
					isExtension: /^\s*this\s/.test(params),
					signature: `${ret} ${name}(${params})`,
					bodyFrom,
					bodyTo,
					calls: new Set(),
					calledBy: new Set(),
				};
				methods.push(method);
				fileMethods.push(method);
				if (!methodByName.has(name)) methodByName.set(name, []);
				methodByName.get(name).push(method.id);
			}
		}

		const tokens = new Set();
		for (const m of clean.matchAll(/\b[A-Z][A-Za-z0-9_]{1,}\b/g)) tokens.add(m[0]);

		const fields = new Map();
		for (const m of clean.matchAll(/^[ \t]*(?:(?:private|protected|public|internal|static|readonly|const|new|volatile)\s+)*([A-Za-z_][\w\.<>\[\],\?]*)\s+(_[A-Za-z_]\w*)\s*(?:=|;|,)/gm))
			fields.set(m[2], m[1]);

		nodes.push({
			path: rel,
			full,
			package: pkg,
			assembly: asmdefOf(path.dirname(full)),
			namespaces,
			usings,
			types: fileTypes,
			typeFullNames: spans.map((s) => s.fullName),
			methods: fileMethods,
			fields,
			tokens,
			uses: new Set(),
			usedBy: new Set(),
		});
	}

	const fileTypeIndex = new Map();
	for (let i = 0; i < nodes.length; i++) {
		for (const t of nodes[i].types) {
			if (!fileTypeIndex.has(t)) fileTypeIndex.set(t, []);
			fileTypeIndex.get(t).push(i);
		}
	}

	for (let i = 0; i < nodes.length; i++) {
		const node = nodes[i];
		const ownTypes = new Set(node.types);
		for (const token of node.tokens) {
			if (ownTypes.has(token)) continue;
			const candidates = fileTypeIndex.get(token);
			if (!candidates) continue;
			let list = candidates.filter((c) => c !== i);
			if (list.length === 0) continue;
			if (list.length > 1) {
				let preferred = list.filter((c) => nodes[c].namespaces.some((ns) => node.usings.includes(ns)));
				if (preferred.length === 0)
					preferred = list.filter((c) => nodes[c].package === node.package);
				if (preferred.length === 0 || preferred.length > 4) continue;
				list = preferred;
			}
			for (const target of list) {
				node.uses.add(nodes[target].path);
				nodes[target].usedBy.add(node.path);
			}
		}
	}

	const methodsByType = new Map();
	for (const method of methods) {
		if (!methodsByType.has(method.typeFull)) methodsByType.set(method.typeFull, []);
		methodsByType.get(method.typeFull).push(method);
	}

	const receiverOf = (body, index) => {
		let i = index - 1;
		while (i >= 0 && /\s/.test(body[i])) i--;
		if (i < 0 || body[i] !== '.') return '';
		i--;
		while (i >= 0 && /\s/.test(body[i])) i--;
		let start = i;
		while (start >= 0 && /[\w\)\]]/.test(body[start])) start--;
		const token = body.slice(start + 1, i + 1).trim();
		if (!token || token.includes('(') || token.includes(')') || token.includes(']')) return '';
		const parts = token.split('.');
		return parts[parts.length - 1];
	};

	const narrowByType = (list, typeName, method) => {
		let filtered = list.filter((id) => methods[id].typeName === typeName || methods[id].typeFull === typeName);
		if (filtered.length === 0)
			filtered = list.filter((id) => methods[id].typeFull.endsWith('.' + typeName));
		if (filtered.length > 1) {
			const samePkg = filtered.filter((id) => methods[id].package === method.package);
			if (samePkg.length > 0) filtered = samePkg;
		}
		if (filtered.length > 1) {
			const sameNs = filtered.filter((id) => methods[id].namespace === method.namespace);
			if (sameNs.length > 0) filtered = sameNs;
		}
		return filtered;
	};

	const resolveCall = (method, name, receiver) => {
		const candidates = (methodByName.get(name) || []).filter((id) => id !== method.id);
		if (candidates.length === 0) return [];

		const fields = nodes[method.nodeIndex].fields;

		if (!receiver) {
			let list = candidates.filter((id) => methods[id].typeFull === method.typeFull);
			if (list.length === 0) list = candidates.filter((id) => methods[id].file === method.file);
			if (list.length === 0) list = candidates.filter((id) => methods[id].namespace === method.namespace);
			if (list.length === 0) list = candidates.filter((id) => methods[id].package === method.package);
			if (list.length === 0) list = candidates.filter((id) => methods[id].isExtension);
			if (list.length > 4) list = list.filter((id) => methods[id].package === method.package);
			return list.slice(0, 4);
		}

		if (receiver === 'this') {
			let list = candidates.filter((id) => methods[id].typeFull === method.typeFull);
			if (list.length === 0) list = candidates.filter((id) => methods[id].file === method.file);
			if (list.length === 0) list = candidates.filter((id) => methods[id].package === method.package);
			return list.slice(0, 4);
		}

		const declared = method.paramTypes.get(receiver) || fields.get(receiver);
		const typeName = simpleTypeName(declared || receiver);

		if (typeName && typeByName.has(typeName))
			return narrowByType(candidates, typeName, method).slice(0, 4);

		let list = candidates.filter((id) => methods[id].file === method.file);
		if (list.length === 0) list = candidates.filter((id) => methods[id].isExtension);
		if (list.length > 4) list = list.filter((id) => methods[id].package === method.package);
		return list.slice(0, 4);
	};

	for (const method of methods) {
		if (method.bodyFrom < 0) continue;
		const clean = cleanCache.get(method.file);
		if (!clean) continue;
		const body = clean.slice(method.bodyFrom, method.bodyTo + 1);
		CALL_RE.lastIndex = 0;
		const calls = new Set();
		let cm;
		while ((cm = CALL_RE.exec(body))) {
			const name = cm[1];
			if (KEYWORDS.has(name)) continue;
			calls.add(name + '\u0000' + receiverOf(body, cm.index));
		}

		for (const item of calls) {
			const sep = item.indexOf('\u0000');
			const name = item.slice(0, sep);
			const receiver = item.slice(sep + 1);
			for (const id of resolveCall(method, name, receiver)) {
				method.calls.add(id);
				methods[id].calledBy.add(method.id);
			}
		}
	}

	const typeEdges = new Map();
	const typeCalledBy = new Map();
	for (const method of methods) {
		for (const id of method.calls) {
			const target = methods[id];
			if (target.typeFull === method.typeFull) continue;
			if (!typeEdges.has(method.typeFull)) typeEdges.set(method.typeFull, new Set());
			typeEdges.get(method.typeFull).add(target.typeFull);
			if (!typeCalledBy.has(target.typeFull)) typeCalledBy.set(target.typeFull, new Set());
			typeCalledBy.get(target.typeFull).add(method.typeFull);
		}
	}

	GRAPH = {
		nodes, types, methods, typeByName, methodByName, methodsByType, typeEdges, typeCalledBy,
		nodeByPath: new Map(nodes.map((n) => [n.path, n])),
	};
	return GRAPH;
}

function methodLabel(method) {
	return `${method.typeFull}.${method.name}`;
}

function methodRef(method) {
	return `${methodLabel(method)} (${method.file}:${method.line})`;
}

function resolveMethod(query, loose = true) {
	const g = buildGraph();
	const q = query.trim();
	if (!q) return [];
	const lower = q.toLowerCase();

	const exact = g.methods.filter((m) => methodLabel(m).toLowerCase() === lower);
	if (exact.length > 0) return exact.map((m) => m.id);

	const suffix = g.methods.filter((m) => methodLabel(m).toLowerCase().endsWith('.' + lower));
	if (suffix.length > 0) return suffix.map((m) => m.id);

	const direct = g.methodByName.get(q);
	if (direct && direct.length > 0) return direct.slice();

	if (!loose) return [];
	return g.methods.filter((m) => methodLabel(m).toLowerCase().includes(lower)).map((m) => m.id);
}

function resolveFile(query) {
	const g = buildGraph();
	const q = query.replace(/\\/g, '/').replace(/^\/+/, '');
	if (g.nodeByPath.has(q)) return g.nodeByPath.get(q);
	if (g.nodeByPath.has('Packages/' + q)) return g.nodeByPath.get('Packages/' + q);
	const matches = g.nodes.filter((n) => n.path === q || n.path.endsWith('/' + q) || n.path.endsWith(q));
	return matches.length === 1 ? matches[0] : matches.length > 1 ? matches.find((n) => n.path.endsWith('/' + q)) || null : null;
}

function gitFileHistory(file, relInPackage, pkgDir, limit) {
	try {
		const out = execFileSync('git', [
			'-C', pkgDir, 'log', `-n${limit}`, '--date=short', '--pretty=format:@@@%h|%ad|%s', '--name-only', '--', relInPackage,
		], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
		const commits = [];
		const co = new Map();
		let current = null;
		let files = [];
		const flush = () => {
			if (!current) return;
			const list = [...new Set(files)].filter((f) => f.endsWith('.cs'));
			commits.push(current);
			if (list.length <= 60) {
				for (const f of list) {
					if (f === relInPackage) continue;
					co.set(f, (co.get(f) || 0) + 1);
				}
			}
		};
		for (const raw of out.split(/\r?\n/)) {
			const line = raw.trim();
			if (!line) continue;
			if (line.startsWith('@@@')) {
				flush();
				const parts = line.slice(3).split('|');
				current = { hash: parts[0], date: parts[1], subject: parts.slice(2).join('|') };
				files = [];
			} else {
				files.push(line.replace(/\\/g, '/'));
			}
		}
		flush();
		const topCo = [...co.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map((e) => e[0]);
		return { commits, co: topCo };
	} catch {
		return { commits: [], co: [] };
	}
}

function search({ query, kind = 'any', limit = 25 }) {
	const g = buildGraph();
	const q = String(query || '').trim().toLowerCase();
	if (!q) return 'query is required';
	const out = [];
	const cap = Math.min(Math.max(Number(limit) || 25, 1), 200);

	if (kind !== 'method' && kind !== 'file') {
		for (const t of g.types) {
			const full = (t.namespace ? t.namespace + '.' : '') + t.fullName;
			if (full.toLowerCase().includes(q) || t.fullName.toLowerCase().includes(q)) {
				out.push(`${full} (${t.kind}) (${t.file}:${t.line})`);
				if (out.length >= cap) break;
			}
		}
	}

	if (kind !== 'type' && kind !== 'file') {
		for (const m of g.methods) {
			const label = methodLabel(m);
			if (label.toLowerCase().includes(q)) {
				out.push(`${label} (method) (${m.file}:${m.line})`);
				if (out.length >= cap) break;
			}
		}
	}

	if (kind !== 'method' && kind !== 'type') {
		for (const n of g.nodes) {
			if (n.path.toLowerCase().includes(q)) {
				out.push(`${n.path} (file) (${n.types.join(', ') || 'no types'})`);
				if (out.length >= cap) break;
			}
		}
	}

	if (out.length === 0) return `no match for "${query}"`;
	return out.join('\n') + (out.length >= cap ? `\n... (${cap} shown, refine the query)` : '');
}

function describeMethod(method) {
	const g = buildGraph();
	const lines = [];
	lines.push(methodRef(method));
	lines.push(`  signature : ${method.signature}`);
	lines.push(`  assembly  : ${g.nodes[method.nodeIndex].assembly}`);
	const calls = [...method.calls].map((id) => g.methods[id]);
	const callers = [...method.calledBy].map((id) => g.methods[id]);
	lines.push(`  calls (${calls.length}):`);
	for (const c of calls.slice(0, 60)) lines.push('    -> ' + methodRef(c));
	if (calls.length > 60) lines.push(`    ... (${calls.length - 60} more)`);
	lines.push(`  called by (${callers.length}):`);
	for (const c of callers.slice(0, 60)) lines.push('    <- ' + methodRef(c));
	if (callers.length > 60) lines.push(`    ... (${callers.length - 60} more)`);
	return lines.join('\n');
}

function tree(rootId, idsOf, depth, maxDepth, seen, lines, indent) {
	if (depth > maxDepth) return;
	const g = buildGraph();
	for (const id of idsOf(rootId)) {
		const method = g.methods[id];
		if (seen.has(id)) {
			lines.push(indent + '-> ' + methodLabel(method) + ' (seen)');
			continue;
		}
		seen.add(id);
		lines.push(indent + '-> ' + methodLabel(method) + ' (' + method.file + ':' + method.line + ')');
		if (lines.length > 220) {
			lines.push(indent + '... (truncated)');
			return;
		}
		if (depth < maxDepth) tree(id, idsOf, depth + 1, maxDepth, seen, lines, indent + '  ');
	}
}

function symbol({ symbol: query, depth = 1, direction = 'both', limit = 25 }) {
	const g = buildGraph();
	if (!query) return 'symbol is required';
	const q = String(query).trim();
	const cap = Math.min(Math.max(Number(limit) || 25, 1), 200);

	const methodDetails = (methodIds) => {
		if (methodIds.length > 1) {
			return `ambiguous symbol "${query}" (${methodIds.length} matches):\n` +
				methodIds.slice(0, cap).map((id) => '  ' + methodRef(g.methods[id])).join('\n') +
				'\npass Type.Method (or the full namespace) to disambiguate.';
		}
		const method = g.methods[methodIds[0]];
		const lines = [describeMethod(method)];
		const maxDepth = Math.min(Math.max(Number(depth) || 1, 1), 4);
		if (maxDepth > 1 && (direction === 'out' || direction === 'both')) {
			lines.push(`  call tree (out, depth ${maxDepth}):`);
			const out = [];
			tree(method.id, (id) => [...g.methods[id].calls], 1, maxDepth, new Set([method.id]), out, '    ');
			lines.push(...out);
		}
		if (maxDepth > 1 && (direction === 'in' || direction === 'both')) {
			lines.push(`  callers tree (in, depth ${maxDepth}):`);
			const out = [];
			tree(method.id, (id) => [...g.methods[id].calledBy], 1, maxDepth, new Set([method.id]), out, '    ');
			lines.push(...out);
		}
		return lines.join('\n');
	};

	const strict = resolveMethod(q, false);
	if (strict.length > 0) return methodDetails(strict);

	let typeMatches = (g.typeByName.get(q) || []).map((i) => g.types[i]);
	if (typeMatches.length === 0) {
		const lower = q.toLowerCase();
		typeMatches = g.types.filter((t) => t.fullName.toLowerCase() === lower || (t.namespace ? (t.namespace + '.' + t.fullName).toLowerCase() === lower : false));
	}
	if (typeMatches.length > 0) {
		const lines = [];
		for (const type of typeMatches.slice(0, cap)) {
			const node = g.nodes[type.nodeIndex];
			const own = (g.methodsByType.get(type.fullName) || []);
			lines.push(`${type.kind} ${type.namespace ? type.namespace + '.' : ''}${type.fullName} (${type.file}:${type.line})`);
			lines.push(`  assembly : ${node.assembly}`);
			lines.push(`  methods (${own.length}):`);
			for (const m of own.slice(0, 80)) lines.push(`    - ${m.name} (line ${m.line})`);
			const outTypes = [...(g.typeEdges.get(type.fullName) || [])];
			const inTypes = [...(g.typeCalledBy.get(type.fullName) || [])];
			if (outTypes.length) lines.push(`  calls types (${outTypes.length}): ${outTypes.slice(0, 40).join(', ')}`);
			if (inTypes.length) lines.push(`  called by types (${inTypes.length}): ${inTypes.slice(0, 40).join(', ')}`);
			const file = g.nodeByPath.get(type.file);
			lines.push(`  file uses (${file.uses.size}): ${[...file.uses].slice(0, 20).join(', ')}`);
			lines.push(`  file used by (${file.usedBy.size}): ${[...file.usedBy].slice(0, 20).join(', ')}`);
		}
		return lines.join('\n');
	}

	const loose = resolveMethod(q, true);
	if (loose.length > 0) return methodDetails(loose);

	const file = resolveFile(q);
	if (file) return fileInfo({ path: file.path });
	return `no symbol, type or file matching "${query}"`;
}

function bfs(startId, goalTest, neighbors, maxDepth) {
	const prev = new Map([[startId, -1]]);
	const depth = new Map([[startId, 0]]);
	const queue = [startId];
	let goal = goalTest(startId) ? startId : -1;
	while (queue.length > 0 && goal === -1) {
		const id = queue.shift();
		const d = depth.get(id);
		if (d >= maxDepth) continue;
		for (const next of neighbors(id)) {
			if (prev.has(next)) continue;
			prev.set(next, id);
			depth.set(next, d + 1);
			if (goalTest(next)) { goal = next; break; }
			queue.push(next);
		}
	}
	if (goal === -1) return null;
	const chain = [];
	let cursor = goal;
	while (cursor !== -1) {
		chain.push(cursor);
		cursor = prev.get(cursor);
	}
	return chain.reverse();
}

function graphPath({ from, to, level = 'method', reverse = false, maxDepth = 12 }) {
	const g = buildGraph();
	if (!from || !to) return 'from and to are required';
	const max = Math.min(Math.max(Number(maxDepth) || 12, 1), 40);

	if (level === 'file') {
		const a = resolveFile(from);
		const b = resolveFile(to);
		if (!a || !b) return 'unknown file in from/to';
		const chain = bfs(a.path, (p) => p === b.path, (p) => {
			const node = g.nodeByPath.get(p);
			return [...(reverse ? node.usedBy : node.uses)];
		}, max);
		return chain ? chain.join(reverse ? ' <- ' : ' -> ') : `no file path within ${max} hops`;
	}

	if (level === 'type') {
		const findType = (q) => (g.typeByName.get(q) || []).map((i) => g.types[i].fullName);
		const starts = findType(from);
		const goals = new Set(findType(to));
		if (starts.length === 0 || goals.size === 0) return 'unknown type in from/to';
		const chain = bfs(starts[0], (t) => goals.has(t), (t) => [...(reverse ? g.typeCalledBy.get(t) || [] : g.typeEdges.get(t) || [])], max);
		return chain ? chain.join(reverse ? ' <- ' : ' -> ') : `no type path within ${max} hops`;
	}

	const fromIds = resolveMethod(from);
	const toIds = resolveMethod(to);
	if (fromIds.length !== 1) return `from is ambiguous or unknown: "${from}" (${fromIds.length} matches)`;
	if (toIds.length !== 1) return `to is ambiguous or unknown: "${to}" (${toIds.length} matches)`;
	const target = toIds[0];
	const chain = bfs(fromIds[0], (id) => id === target, (id) => [...(reverse ? g.methods[id].calledBy : g.methods[id].calls)], max);
	if (!chain) return `no ${reverse ? 'reverse ' : ''}call path within ${max} hops`;
	return chain.map((id) => methodRef(g.methods[id])).join(reverse ? '\n  <- ' : '\n  -> ');
}

function fileInfo({ path: query, history = 5 }) {
	const g = buildGraph();
	const node = resolveFile(String(query || ''));
	if (!node) return `unknown file: ${query}`;
	const lines = [node.path];
	lines.push(`  package   : ${node.package}`);
	lines.push(`  assembly  : ${node.assembly}`);
	lines.push(`  namespaces: ${node.namespaces.join(', ')}`);
	lines.push(`  types     : ${node.typeFullNames.join(', ') || node.types.join(', ')}`);
	if (node.methods.length > 0) {
		lines.push(`  methods (${node.methods.length}):`);
		for (const m of node.methods.slice(0, 80))
			lines.push(`    - ${m.typeFull}.${m.name} (line ${m.line})`);
	}
	lines.push(`  uses (${node.uses.size}):`);
	for (const u of [...node.uses].slice(0, 40)) lines.push('    - ' + u);
	lines.push(`  used by (${node.usedBy.size}):`);
	for (const u of [...node.usedBy].slice(0, 40)) lines.push('    - ' + u);

	const pkgDir = path.join(ROOT, 'Packages', node.package);
	const relInPkg = node.path.slice(('Packages/' + node.package + '/').length);
	const limit = Math.min(Math.max(Number(history) || 5, 1), 20);
	const git = gitFileHistory(node.path, relInPkg, pkgDir, limit);
	if (git.commits.length > 0) {
		lines.push(`  recent commits (${git.commits.length}):`);
		for (const c of git.commits) lines.push(`    - ${c.date} ${c.hash} ${c.subject}`);
	}
	if (git.co.length > 0) {
		lines.push('  co-changed:');
		for (const f of git.co) lines.push('    - Packages/' + node.package + '/' + f);
	}
	return lines.join('\n');
}

const TOOLS = [
	{
		name: 'graph_search',
		description: 'Search the Nox code graph by name: methods, types and files. Returns matches with file:line. Use this first to find the symbol you need before graph_symbol / graph_path.',
		inputSchema: {
			type: 'object',
			properties: {
				query: { type: 'string', description: 'Substring to match (case-insensitive).' },
				kind: { type: 'string', enum: ['any', 'method', 'type', 'file'], description: 'Restrict the search.' },
				limit: { type: 'integer', description: 'Maximum results (default 25).' },
			},
			required: ['query'],
		},
	},
	{
		name: 'graph_symbol',
		description: 'Details of a method or type: definition (file:line, signature), the methods it calls (outgoing) and the methods that call it (incoming). With depth > 1 expands the call tree; with a file path, behaves like graph_file.',
		inputSchema: {
			type: 'object',
			properties: {
				symbol: { type: 'string', description: 'Method (name, Type.Method, Namespace.Type.Method) or type name.' },
				depth: { type: 'integer', description: 'Call tree depth (1-4, default 1).' },
				direction: { type: 'string', enum: ['both', 'out', 'in'], description: 'Which side to expand when depth > 1.' },
			},
			required: ['symbol'],
		},
	},
	{
		name: 'graph_path',
		description: 'Shortest path between two symbols in the graph: follows method call edges by default (from calls to), or the reverse (calledBy) with reverse=true. level=type or level=file switches to the type or file graph.',
		inputSchema: {
			type: 'object',
			properties: {
				from: { type: 'string', description: 'Start method (or type/file according to level).' },
				to: { type: 'string', description: 'Target method (or type/file according to level).' },
				level: { type: 'string', enum: ['method', 'type', 'file'], description: 'Graph level (default method).' },
				reverse: { type: 'boolean', description: 'Follow calledBy instead of calls.' },
				maxDepth: { type: 'integer', description: 'Maximum hops (default 12).' },
			},
			required: ['from', 'to'],
		},
	},
	{
		name: 'graph_file',
		description: 'File node: assembly, types, methods with lines, the files it uses and the files that use it, plus recent git commits and co-changed files.',
		inputSchema: {
			type: 'object',
			properties: {
				path: { type: 'string', description: 'Workspace path (Packages/nox.x/...), package path (nox.x/...) or a unique suffix.' },
				history: { type: 'integer', description: 'Number of recent commits to show (default 5).' },
			},
			required: ['path'],
		},
	},
];

function callTool(name, args) {
	switch (name) {
		case 'graph_search': return search(args || {});
		case 'graph_symbol': return symbol(args || {});
		case 'graph_path': return graphPath(args || {});
		case 'graph_file': return fileInfo(args || {});
		default: throw new Error(`unknown tool: ${name}`);
	}
}

function runMcp() {
	const send = (payload) => process.stdout.write(`${JSON.stringify(payload)}\n`);

	const handle = (request) => {
		if (!request || typeof request !== 'object') return;
		const id = request.id;
		const method = request.method;

		if (method === 'initialize') {
			if (id !== undefined && id !== null) {
				send({
					jsonrpc: '2.0', id,
					result: {
						protocolVersion: (request.params && request.params.protocolVersion) || '2025-06-18',
						capabilities: { tools: {} },
						serverInfo: { name: 'nox-code-graph', version: '1.0.0' },
					},
				});
			}
			return;
		}

		if (method === 'notifications/initialized' || method === 'notifications/cancelled') return;

		if (method === 'ping') {
			if (id !== undefined && id !== null) send({ jsonrpc: '2.0', id, result: {} });
			return;
		}

		if (method === 'tools/list') {
			if (id !== undefined && id !== null) send({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
			return;
		}

		if (method === 'tools/call') {
			const name = request.params && request.params.name;
			const args = (request.params && request.params.arguments) || {};
			try {
				const text = callTool(name, args);
				if (id !== undefined && id !== null)
					send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: String(text) }], isError: false } });
			} catch (error) {
				if (id !== undefined && id !== null)
					send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: String(error && error.message || error) }], isError: true } });
			}
			return;
		}

		if (method === 'resources/list') {
			if (id !== undefined && id !== null) send({ jsonrpc: '2.0', id, result: { resources: [] } });
			return;
		}

		if (id !== undefined && id !== null)
			send({ jsonrpc: '2.0', id, error: { code: -32601, message: `method not found: ${method}` } });
	};

	const lines = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
	lines.on('line', (line) => {
		const text = line.trim();
		if (!text) return;
		let request;
		try {
			request = JSON.parse(text.replace(/^\uFEFF/, ''));
		} catch {
			send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } });
			return;
		}
		try { handle(request); } catch (error) {
			if (request && request.id !== undefined && request.id !== null)
				send({ jsonrpc: '2.0', id: request.id, error: { code: -32603, message: String(error && error.message || error) } });
		}
	});
}

function runCli(argv) {
	const command = argv[0];
	if (command === '--call') {
		const name = argv[1];
		if (!name) {
			process.stderr.write('usage: nox-graph-mcp.js --call <tool> [key=value ...]\n');
			process.exit(1);
		}
		const args = {};
		for (const item of argv.slice(2)) {
			const eq = item.indexOf('=');
			if (eq < 0) continue;
			const key = item.slice(0, eq);
			const raw = item.slice(eq + 1);
			if (raw === 'true') args[key] = true;
			else if (raw === 'false') args[key] = false;
			else if (/^-?\d+$/.test(raw)) args[key] = Number(raw);
			else args[key] = raw;
		}
		process.stdout.write(String(callTool(name, args)) + '\n');
		return;
	}

	if (command === '--stats') {
		const g = buildGraph();
		const edges = g.methods.reduce((n, m) => n + m.calls.size, 0);
		process.stdout.write(`files ${g.nodes.length} · types ${g.types.length} · methods ${g.methods.length} · call edges ${edges}\n`);
		return;
	}

	process.stderr.write('usage: nox-graph-mcp.js            (MCP stdio server)\n       nox-graph-mcp.js --call <tool> [key=value ...]\n       nox-graph-mcp.js --stats\n');
	process.exit(1);
}

if (process.argv.length > 2) runCli(process.argv.slice(2));
else runMcp();
