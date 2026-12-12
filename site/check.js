// What the page checks before it offers to sign: that the challenge is its own item's, as minordomo-core's
// approvals.py builds it, and that the item's hash is on the lists only core's and minordomo-vps's CI write.
import { strings } from './strings.js';

const s = strings.check;
// the fields each kind signs, `from` only in a rollback; a payload with any other is not shown, so not signed
const FIELDS = {
    core: { needed: ['kind', 'version', 'sha256'], optional: ['from'] },
    firmware: { needed: ['kind', 'fw_kind', 'model', 'version', 'hash'], optional: ['from'] },
    manifest: { needed: ['kind', 'user_id', 'sha256', 'previous_sha256'], optional: [] },
    retire: { needed: ['kind', 'user_id', 'hub_token_sha256', 'retired_at'], optional: [] },
    // our router image: `published`, when it reached the VPS, orders images of one OpenWrt release; `from`, the sha256 it leaves
    router_image: { needed: ['kind', 'board', 'version', 'sha256', 'published'], optional: ['from'] },
    // our routers' network bundle: `from`, the version it leaves
    router_net: { needed: ['kind', 'version', 'sha256'], optional: ['from'] },
};
const SHA256 = /^[0-9a-f]{64}$/;
const RETIRE = [['user_id', /^[a-z0-9-]+$/], ['hub_token_sha256', /^[0-9a-f]{64}$/], ['retired_at', /^[1-9][0-9]*$/]];
// a retirement approved is one made just now: from a day before the browser's clock to an hour past it, for clocks that drift
const HOUR = 3600e3;
const OLDEST = 24 * HOUR;

// a router's jump to a new OpenWrt branch: OpenWrt signs its own build, so it names no hash (minordomo-core#780)
const RELEASE = 'openwrt_release';
// OpenWrt's list holds its release candidates too: a house jumps only to a final release
const FINAL = /^\d+\.\d+\.\d+$/;
const JUMP = { needed: ['kind', 'fw_kind', 'model', 'version'], optional: [] };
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

export const jump = (payload) => own(payload, 'kind') === 'firmware' && own(payload, 'fw_kind') === RELEASE;

// Why the page will not offer to sign `payload` under `asked` (the server's challenge), or null; `item` is the rest of what
// the server sent with it, whose `ref` a jump or a retirement must name; `now` is the browser's clock, in ms.
export async function refusal(payload, asked, lists, item = {}, now = Date.now()) {
    const shape = jump(payload) ? JUMP : FIELDS[own(payload, 'kind')];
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
    if (!named(payload, item)) return s.otherRef;
    return unlisted(payload, lists) ?? stale(payload, now);
}

// the item a jump or a retirement is, as minordomo-vps builds its ref; the other kinds' refs are not checked
function named(payload, item) {
    if (jump(payload)) return item.kind === 'release' && item.ref === `${payload.model}/${payload.version}` && item.hash === null;
    if (payload.kind === 'retire') return item.kind === 'retire' && item.ref === payload.user_id && item.hash === null;
    return true;
}

function unlisted(payload, lists) {
    // nothing outside the VPS holds a house's hub token: the house checks the hash against its own
    if (payload.kind === 'retire') return RETIRE.every(([key, form]) => form.test(payload[key])) ? null : s.badRetire;
    if (jump(payload)) return FINAL.test(payload.version) && (lists.openwrt ?? []).includes(payload.version) ? null : s.notOpenwrt(payload.version);
    if (payload.kind === 'manifest') return SHA256.test(payload.sha256) ? null : s.badHash;
    if (payload.kind === 'router_image' && !/^[1-9][0-9]*$/.test(payload.published)) return s.badPublished;
    const [listed, given] = LISTED[payload.kind](payload, lists);
    if (listed === undefined) return s.notListed(title(payload));
    return listed === given ? null : s.otherHash(title(payload));
}

// what a list holds for the payload's item, and what the payload names in its place
const LISTED = {
    core: (payload, lists) => [own(lists.core, payload.version), payload.sha256],
    firmware: (payload, lists) => [own(own(own(lists.firmware, payload.fw_kind), payload.model), payload.version), payload.hash],
    // one OpenWrt release may have several of our images: listed by board, then by hash
    router_image: (payload, lists) => [own(own(lists.router, payload.board), payload.sha256), payload.version],
    router_net: (payload, lists) => [own(lists.net, payload.version), payload.sha256],
};

function stale(payload, now) {
    if (payload.kind !== 'retire') return null;
    const at = Number(payload.retired_at) * 1000;
    return at > now + HOUR || at < now - OLDEST ? s.staleRetire(when(payload.retired_at)) : null;
}

// a retirement's `retired_at`, as the operator's browser shows a date and time
export const when = (seconds) => new Date(Number(seconds) * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export function title(payload) {
    if (payload.kind === 'core') return `core ${payload.version}`;
    if (jump(payload)) return s.jump(payload.model, payload.version);
    if (payload.kind === 'retire') return s.retire(payload.user_id);
    if (payload.kind === 'firmware') return s.firmware(payload.fw_kind, payload.model, payload.version);
    if (payload.kind === 'router_image') return s.routerImage(payload.board, payload.version);
    if (payload.kind === 'router_net') return s.routerNet(payload.version);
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
    if (payload.kind === 'retire') return [[s.house, payload.user_id], [s.retiredAt, when(payload.retired_at)], [s.hubToken, `sha256:${payload.hub_token_sha256}`]];
    if (jump(payload)) return [[s.what, s.router(payload.model)], [s.version, s.openwrt(payload.version)], [s.hash, s.ownBuild]];
    const rows = ROWS[payload.kind](payload);
    return Object.hasOwn(payload, 'from') ? [...rows, [s.from, leaving(payload)]] : rows;
}

const ROWS = {
    core: (payload) => [[s.what, 'Minordomo core'], [s.version, payload.version], [s.hash, `sha256:${payload.sha256}`]],
    firmware: (payload) => [[s.what, s.firmwareOf(payload.fw_kind, payload.model)], [s.version, payload.version], [s.hash, payload.hash]],
    router_image: (payload) => [[s.what, s.router(payload.board)], [s.version, s.ourImage(payload.version)],
        [s.published, when(payload.published)], [s.hash, `sha256:${payload.sha256}`]],
    router_net: (payload) => [[s.what, s.netBundle], [s.version, payload.version], [s.hash, `sha256:${payload.sha256}`]],
};

// what a rollback leaves: a router image's hash, any other item's version
export const leaving = (payload) => (payload.kind === 'router_image' ? `sha256:${payload.from}` : payload.from);
