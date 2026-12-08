// What the page checks before it offers to sign: that the challenge is its own item's, as minordomo-core's
// approvals.py builds it, and that the item's hash is on the lists only core's and minordomo-vps's CI write.
import { strings } from './strings.js';

const s = strings.check;
// the fields each kind signs, `from` only in a rollback; a payload with any other is not shown, so not signed
const FIELDS = {
    core: { needed: ['kind', 'version', 'sha256'], optional: ['from'] },
    firmware: { needed: ['kind', 'fw_kind', 'model', 'version', 'hash'], optional: ['from'] },
    manifest: { needed: ['kind', 'user_id', 'sha256', 'previous_sha256'], optional: [] },
};
// the digits of a manifest's hash its operator compares with the onboarding app's (onboarding#492)
export const PREFIX = 20;

const own = (object, key) => (object !== null && typeof object === 'object' && Object.hasOwn(object, key) ? object[key] : undefined);

// Python sorts str by code point; JavaScript's default sort by UTF-16 unit, which differs past U+FFFF.
function byCodePoint(a, b) {
    const x = Array.from(a, (c) => c.codePointAt(0));
    const y = Array.from(b, (c) => c.codePointAt(0));
    const at = x.findIndex((point, i) => point !== y[i]);
    if (at === -1) return x.length - y.length;
    return at < y.length ? x[at] - y[at] : 1;
}

// json.dumps(payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False): JSON.stringify escapes a string as it does.
export function canonical(payload) {
    if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) throw new TypeError(s.notStrings);
    const keys = Object.keys(payload);
    const strict = (text) => typeof text === 'string' && text.isWellFormed();
    if (!keys.every((key) => strict(key) && strict(payload[key]))) throw new TypeError(s.notStrings);
    return `{${keys.sort(byCodePoint).map((key) => `${JSON.stringify(key)}:${JSON.stringify(payload[key])}`).join(',')}}`;
}

export async function challenge(payload) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical(payload)));
    return btoa(String.fromCharCode(...new Uint8Array(digest))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

// Why the page will not offer to sign `payload` under `asked` (the server's challenge), or null.
export async function refusal(payload, asked, lists) {
    const shape = FIELDS[own(payload, 'kind')];
    if (!shape) return s.unknownKind;
    const keys = Object.keys(payload);
    if (!shape.needed.every((key) => keys.includes(key)) || keys.some((key) => ![...shape.needed, ...shape.optional].includes(key))) {
        return s.unknownFields;
    }
    try {
        if ((await challenge(payload)) !== asked) return s.otherChallenge;
    } catch {
        return s.notStrings;
    }
    return unlisted(payload, lists);
}

function unlisted(payload, lists) {
    if (payload.kind === 'manifest') return /^[0-9a-f]{64}$/.test(payload.sha256) ? null : s.badHash;
    const [listed, given] = payload.kind === 'core'
        ? [own(lists.core, payload.version), payload.sha256]
        : [own(own(own(lists.firmware, payload.fw_kind), payload.model), payload.version), payload.hash];
    if (listed === undefined) return s.notListed(title(payload));
    return listed === given ? null : s.otherHash(title(payload));
}

export function title(payload) {
    if (payload.kind === 'core') return `core ${payload.version}`;
    if (payload.kind === 'firmware') return s.firmware(payload.fw_kind, payload.model, payload.version);
    return s.manifest;
}

// What the operator reads before signing, from the payload alone: never from what the server says beside it.
export function facts(payload) {
    if (payload.kind === 'manifest') {
        return [
            [s.house, payload.user_id],
            // in fours, as the onboarding app shows it (onboarding#495)
            [s.compare(PREFIX), payload.sha256.slice(0, PREFIX).match(/.{1,4}/g).join(' ')],
            [s.hash, `sha256:${payload.sha256}`],
            [s.replaces, `sha256:${payload.previous_sha256}`],
        ];
    }
    const rows = payload.kind === 'core'
        ? [[s.what, 'Minordomo core'], [s.version, payload.version], [s.hash, `sha256:${payload.sha256}`]]
        : [[s.what, s.firmwareOf(payload.fw_kind, payload.model)], [s.version, payload.version], [s.hash, payload.hash]];
    return Object.hasOwn(payload, 'from') ? [...rows, [s.from, payload.from]] : rows;
}
