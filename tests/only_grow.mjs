// The hash lists only grow: every entry at <base> is still there with the same hash, and each entry is a hash.
//   node tests/only_grow.mjs <base commit>
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const LISTS = { 'site/h/c.json': /^[0-9a-f]{64}$/, 'site/h/f.json': /^(sha256:[0-9a-f]{64}|sha512:[0-9a-f]{128})$/ };
const DEPTH = { 'site/h/c.json': 1, 'site/h/f.json': 3 };
const base = process.argv[2];
const problems = [];

function entries(list, depth, path = []) {
    if (depth === 0) return [[path.join(' / '), list]];
    if (list === null || typeof list !== 'object' || Array.isArray(list)) return [[path.join(' / '), undefined]];
    return Object.entries(list).flatMap(([key, value]) => entries(value, depth - 1, [...path, key]));
}

function at(commit, file) {
    try {
        return JSON.parse(execFileSync('git', ['show', `${commit}:${file}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
    } catch {
        return {};
    }
}

for (const [file, hash] of Object.entries(LISTS)) {
    const now = new Map(entries(JSON.parse(readFileSync(file, 'utf8')), DEPTH[file]));
    for (const [key, value] of now) if (typeof value !== 'string' || !hash.test(value)) problems.push(`${file}: ${key || '(root)'} is not a hash`);
    for (const [key, value] of entries(at(base, file), DEPTH[file])) {
        if (now.get(key) !== value) problems.push(`${file}: ${key} was ${value}, now ${now.get(key) ?? 'gone'}`);
    }
}
for (const problem of problems) console.error(problem);
process.exit(problems.length ? 1 : 0);
