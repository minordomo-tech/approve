// The lists branch as the page may publish it: its first commit is ROOT, and each one after it changes one list,
// only adds to it, and is signed by that list's writer's deploy key, as `writers` lists them. A list a commit
// does not hold yet reads as empty, so its writer's first commit makes it.
//   node tests/verify_lists.mjs <lists commit>
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = 'f378809f0037e63e91af6095d90598cfb80a28f6';
// TODO: minordomo-onboarding's router hashes key, once it is made: until then no commit can be its
const ROUTER_WRITER = 'TODO: SHA256 fingerprint of the minordomo-onboarding router hashes key';
const LISTS = {
    'h/c.json': { depth: 1, hash: /^[0-9a-f]{64}$/, writer: 'SHA256:hk3tgASs+a/eNiGSnguIgODW4uzQCyWRBfWZOXq2deU' },
    'h/f.json': { depth: 3, hash: /^(sha256:[0-9a-f]{64}|sha512:[0-9a-f]{128})$/, writer: 'SHA256:Bt4ZSOIAxzrtCxKxlqkHefiQxdzWOQX456lvBhlqtX0' },
    // {board: {sha256: version}}: one OpenWrt release may have several of our images
    'h/r.json': { depth: 2, key: /^[0-9a-f]{64}$/, hash: /^[0-9][0-9a-z.-]*$/, writer: ROUTER_WRITER },
    'h/n.json': { depth: 1, hash: /^[0-9a-f]{64}$/, writer: ROUTER_WRITER },
};
const WRITERS = fileURLToPath(new URL('../writers', import.meta.url));

const git = (...args) => execFileSync('git', ['-c', `gpg.ssh.allowedSignersFile=${WRITERS}`, ...args], { encoding: 'utf8' }).trim();

function entries(list, depth, path = []) {
    if (depth === 0) return [[path.join(' / '), list]];
    if (list === null || typeof list !== 'object' || Array.isArray(list)) return [[path.join(' / '), undefined]];
    return Object.entries(list).flatMap(([key, value]) => entries(value, depth - 1, [...path, key]));
}

function holds(commit, file) {
    try {
        execFileSync('git', ['cat-file', '-e', `${commit}:${file}`], { stdio: 'ignore' });
        return true;
    } catch {
        return false;
    }
}

function read(commit, file) {
    const { depth, hash, key } = LISTS[file];
    if (!holds(commit, file)) return new Map();
    const now = new Map(entries(JSON.parse(git('show', `${commit}:${file}`)), depth));
    const bad = [...now].find(([path, value]) => typeof value !== 'string' || !hash.test(value) || (key && !key.test(path.split(' / ').at(-1))));
    if (bad) throw new Error(`${commit} ${file}: ${bad[0] || '(root)'} is not a hash`);
    return now;
}

function step(commit, parent) {
    const changed = git('diff-tree', '--no-commit-id', '--name-only', '-r', parent, commit).split('\n').filter(Boolean);
    const file = changed[0];
    if (changed.length !== 1 || !LISTS[file]) throw new Error(`${commit} changes ${changed.join(', ') || 'nothing'}, not one list`);
    const [status, signer] = git('log', '-1', '--format=%G?%x09%GF', commit).split('\t');
    if (status !== 'G' || signer !== LISTS[file].writer) throw new Error(`${commit} is not signed by ${file}'s writer`);
    const now = read(commit, file);
    const lost = [...read(parent, file)].find(([key, value]) => now.get(key) !== value);
    if (lost) throw new Error(`${commit} ${file}: ${lost[0]} was ${lost[1]}, now ${now.get(lost[0]) ?? 'gone'}`);
}

const [first, ...rest] = git('rev-list', '--reverse', '--parents', process.argv[2]).split('\n').map((line) => line.split(' '));
try {
    if (first.join(' ') !== ROOT) throw new Error(`the branch does not start at ${ROOT}`);
    Object.keys(LISTS).forEach((file) => read(ROOT, file));
    for (const [commit, ...parents] of rest) {
        if (parents.length !== 1) throw new Error(`${commit} is a merge`);
        step(commit, parents[0]);
    }
} catch (error) {
    console.error(error.message);
    process.exit(1);
}
