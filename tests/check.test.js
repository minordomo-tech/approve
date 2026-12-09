import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { canonical, challenge, facts, refusal } from '../site/check.js';
import { strings } from '../site/strings.js';

const vectors = JSON.parse(readFileSync(new URL('./vectors.json', import.meta.url))).payloads;
const s = strings.check;
const CORE = { kind: 'core', version: '0.20.0', sha256: 'a'.repeat(64) };
const FIRMWARE = { kind: 'firmware', fw_kind: 'shelly', model: 'Plus1PM', version: '1.7.1', hash: `sha256:${'b'.repeat(64)}` };
const MANIFEST = { kind: 'manifest', user_id: 'u', sha256: 'c'.repeat(64), previous_sha256: 'd'.repeat(64) };
const JUMP = { kind: 'firmware', fw_kind: 'openwrt_release', model: 'glinet_gl-mt6000', version: '26.03.0' };
const ITEM = { kind: 'release', ref: 'glinet_gl-mt6000/26.03.0', hash: null };
const LISTS = { core: { '0.20.0': 'a'.repeat(64) }, openwrt: ['26.03.0', '25.12.6'], firmware: { shelly: { Plus1PM: { '1.7.1': `sha256:${'b'.repeat(64)}` } } } };

for (const vector of vectors) {
    test(`canonical and challenge as core builds them: ${vector.canonical.slice(0, 40)}`, async () => {
        assert.equal(canonical(vector.payload), vector.canonical);
        assert.equal(await challenge(vector.payload), vector.challenge);
    });
}

for (const [name, payload] of [['number', { kind: 'core', version: 1 }], ['array', ['kind']], ['lone surrogate', { kind: '\ud800' }], ['null', null]]) {
    test(`canonical refuses what core refuses: ${name}`, () => {
        assert.throws(() => canonical(payload), TypeError);
    });
}

for (const [name, payload, lists, expected, item] of [
    ['core listed', CORE, LISTS, null],
    ['core rollback listed', { ...CORE, from: '0.21.0' }, LISTS, null],
    ['core not listed', { ...CORE, version: '0.21.0' }, LISTS, s.notListed('core 0.21.0')],
    ['core with another hash', { ...CORE, sha256: 'e'.repeat(64) }, LISTS, s.otherHash('core 0.20.0')],
    ['core named as an inherited key', { ...CORE, version: 'constructor' }, LISTS, s.notListed('core constructor')],
    ['firmware listed', FIRMWARE, LISTS, null],
    ['firmware with another hash', { ...FIRMWARE, hash: `sha512:${'b'.repeat(128)}` }, LISTS, s.otherHash('shelly firmware 1.7.1 for Plus1PM')],
    ['firmware of an unlisted model', { ...FIRMWARE, model: 'Pro4PM' }, LISTS, s.notListed('shelly firmware 1.7.1 for Pro4PM')],
    ['firmware through an inherited key', { ...FIRMWARE, model: 'constructor', version: 'name' }, LISTS, s.notListed('shelly firmware name for constructor')],
    ['manifest', MANIFEST, LISTS, null],
    ['manifest with a bad hash', { ...MANIFEST, sha256: 'C'.repeat(64) }, LISTS, s.badHash],
    ['an unknown kind', { kind: 'other', version: '1' }, LISTS, s.unknownKind],
    ['a field it does not show', { ...CORE, note: 'x' }, LISTS, s.unknownFields],
    ['a field missing', { kind: 'core', version: '0.20.0' }, LISTS, s.unknownFields],
    ['no list loaded', CORE, {}, s.notListed('core 0.20.0')],
    ['jump on OpenWrt\'s list', JUMP, LISTS, null, ITEM],
    ['jump for a board with a comma', { ...JUMP, model: 'cudy,wr3000' }, LISTS, null, { ...ITEM, ref: 'cudy,wr3000/26.03.0' }],
    ['jump off OpenWrt\'s list', { ...JUMP, version: '26.04.0' }, LISTS, s.notOpenwrt('26.04.0'), { ...ITEM, ref: 'glinet_gl-mt6000/26.04.0' }],
    ['jump with no list loaded', JUMP, {}, s.notOpenwrt('26.03.0'), ITEM],
    ['jump to a release candidate', { ...JUMP, version: '26.03.0-rc1' }, { openwrt: ['26.03.0-rc1'] }, s.notOpenwrt('26.03.0-rc1'), { ...ITEM, ref: 'glinet_gl-mt6000/26.03.0-rc1' }],
    ['jump naming a hash', { ...JUMP, hash: `sha256:${'b'.repeat(64)}` }, LISTS, s.unknownFields, ITEM],
    ['jump missing its version', { kind: 'firmware', fw_kind: 'openwrt_release', model: 'glinet_gl-mt6000' }, LISTS, s.unknownFields, ITEM],
    ['jump for another board than its ref', { ...JUMP, model: 'glinet_gl-mt3000' }, LISTS, s.otherRef, ITEM],
    ['jump for another version than its ref', { ...JUMP, version: '25.12.6' }, LISTS, s.otherRef, ITEM],
    ['jump with no ref', JUMP, LISTS, s.otherRef, undefined],
    ['jump as another kind', JUMP, LISTS, s.otherRef, { ...ITEM, kind: 'firmware' }],
    ['jump with a hash beside it', JUMP, LISTS, s.otherRef, { ...ITEM, hash: 'sha256:00' }],
    ['firmware without a hash', { kind: 'firmware', fw_kind: 'shelly', model: 'Plus1PM', version: '1.7.1' }, LISTS, s.unknownFields],
]) {
    test(`refusal: ${name}`, async () => {
        assert.equal(await refusal(payload, await challenge(payload), lists, item), expected);
    });
}

test('refusal: a challenge other than its own item’s', async () => {
    assert.equal(await refusal(CORE, await challenge({ ...CORE, version: '0.19.0' }), LISTS), s.otherChallenge);
});

test('facts: a manifest shows the digits to compare first, in fours', () => {
    assert.deepEqual(facts({ ...MANIFEST, sha256: '0123456789abcdef0123'.padEnd(64, 'f') })[1], [s.compare(20), '0123 4567 89ab cdef 0123']);
});

test('facts: a rollback shows what it leaves', () => {
    assert.deepEqual(facts({ ...CORE, from: '0.21.0' }).at(-1), [s.from, '0.21.0']);
});

test('facts: a jump shows its router and OpenWrt\'s own build, with no hash', () => {
    assert.deepEqual(facts(JUMP), [[s.what, s.router('glinet_gl-mt6000')], [s.version, s.openwrt('26.03.0')], [s.hash, s.ownBuild]]);
});
