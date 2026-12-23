import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { canonical, challenge, facts, integrationsNote, integrationsOf, leaving, parseIntegrations, refusal, when } from '../site/check.js';
import { strings } from '../site/strings.js';

const vectors = JSON.parse(readFileSync(new URL('./vectors.json', import.meta.url))).payloads;
const s = strings.check;
const CORE = { kind: 'core', version: '0.20.0', sha256: 'a'.repeat(64) };
const FIRMWARE = { kind: 'firmware', fw_kind: 'shelly', model: 'Plus1PM', version: '1.7.1', hash: `sha256:${'b'.repeat(64)}` };
const MANIFEST = { kind: 'manifest', user_id: 'u', sha256: 'c'.repeat(64), previous_sha256: 'd'.repeat(64) };
const SCHEDULER = 'scheduler@265402315:nielsfaber/scheduler-component';
const MOVED = 'scheduler@265402316:minordomo-tech/scheduler-component';
const TAPO = 'tapo_control@203385658:JurajNyiri/HomeAssistant-Tapo-Control';
const JUMP = { kind: 'firmware', fw_kind: 'openwrt_release', model: 'glinet_gl-mt6000', version: '26.03.0' };
const ITEM = { kind: 'release', ref: 'glinet_gl-mt6000/26.03.0', hash: null };
const NOW = 1796774400e3;
const RETIRE = { kind: 'retire', user_id: 'c0ffee00-0000-4000-8000-000000000001', hub_token_sha256: 'e'.repeat(64), retired_at: '1796774400' };
const RETIRING = { kind: 'retire', ref: RETIRE.user_id, hash: null };
const CLEAR = { kind: 'clear_hold', user_id: RETIRE.user_id, hub_token_sha256: 'e'.repeat(64), at: '1796774400' };
const CLEARING = { kind: 'clear_hold', ref: CLEAR.user_id, hash: null };
const IMAGE = { kind: 'router_image', board: 'glinet_gl-mt6000', version: '25.12.6', sha256: '8'.repeat(64), published: '1796774400' };
const NET = { kind: 'router_net', version: '0.7.0', sha256: 'b'.repeat(64) };
const LISTS = {
    core: { '0.20.0': 'a'.repeat(64) }, openwrt: ['26.03.0', '25.12.6'], firmware: { shelly: { Plus1PM: { '1.7.1': `sha256:${'b'.repeat(64)}` } } },
    router: { 'glinet_gl-mt6000': { ['8'.repeat(64)]: '25.12.6', ['7'.repeat(64)]: '25.12.6' } }, net: { '0.7.0': 'b'.repeat(64) },
};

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

for (const [name, payload, lists, expected, item, now] of [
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
    ['manifest with its integrations', { ...MANIFEST, custom_integrations: `${MOVED};${TAPO}`, previous_custom_integrations: SCHEDULER }, LISTS, null],
    ['manifest with no integration', { ...MANIFEST, custom_integrations: '', previous_custom_integrations: '' }, LISTS, null],
    ['manifest whose house set is unknown', { ...MANIFEST, custom_integrations: TAPO }, LISTS, null],
    ['manifest with a house set and no new one', { ...MANIFEST, previous_custom_integrations: SCHEDULER }, LISTS, s.badIntegrations],
    ['manifest with integrations unsorted', { ...MANIFEST, custom_integrations: `${TAPO};${SCHEDULER}` }, LISTS, s.badIntegrations],
    ['manifest with a domain twice', { ...MANIFEST, custom_integrations: `${SCHEDULER};${MOVED}` }, LISTS, s.badIntegrations],
    ['manifest with a bad previous set', { ...MANIFEST, custom_integrations: '', previous_custom_integrations: 'x@0:a/b' }, LISTS, s.badIntegrations],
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
    ['retirement', RETIRE, {}, null, RETIRING],
    ['retirement of another house than its ref', { ...RETIRE, user_id: 'c0ffee00-0000-4000-8000-000000000002' }, {}, s.otherRef, RETIRING],
    ['retirement with no ref', RETIRE, {}, s.otherRef, undefined],
    ['retirement as another kind', RETIRE, {}, s.otherRef, { ...RETIRING, kind: 'manifest' }],
    ['retirement with a hash beside it', RETIRE, {}, s.otherRef, { ...RETIRING, hash: 'sha256:00' }],
    ['retirement of a house no house is', { ...RETIRE, user_id: 'C0FFEE' }, {}, s.badRetire, { ...RETIRING, ref: 'C0FFEE' }],
    ['retirement with a bad hash', { ...RETIRE, hub_token_sha256: 'E'.repeat(64) }, {}, s.badRetire, RETIRING],
    ['retirement with a leading zero', { ...RETIRE, retired_at: '01796774400' }, {}, s.badRetire, RETIRING],
    ['retirement at no time', { ...RETIRE, retired_at: '1.5e9' }, {}, s.badRetire, RETIRING],
    ['retirement missing its time', { kind: 'retire', user_id: RETIRE.user_id, hub_token_sha256: RETIRE.hub_token_sha256 }, {}, s.unknownFields, RETIRING],
    ['retirement a day old', RETIRE, {}, null, RETIRING, NOW + 24 * 3600e3],
    ['retirement past a day old', RETIRE, {}, s.staleRetire(when(RETIRE.retired_at)), RETIRING, NOW + 24 * 3600e3 + 1000],
    ['retirement an hour ahead', RETIRE, {}, null, RETIRING, NOW - 3600e3],
    ['retirement past an hour ahead', RETIRE, {}, s.staleRetire(when(RETIRE.retired_at)), RETIRING, NOW - 3600e3 - 1000],
    ['retirement rolled back', { ...RETIRE, from: 'x' }, {}, s.unknownFields, RETIRING],
    ['hold\'s clear', CLEAR, {}, null, CLEARING],
    ['hold\'s clear a month old', CLEAR, {}, null, CLEARING, NOW + 30 * 24 * 3600e3],
    ['hold\'s clear of another house than its ref', { ...CLEAR, user_id: 'c0ffee00-0000-4000-8000-000000000002' }, {}, s.otherRef, CLEARING],
    ['hold\'s clear with no ref', CLEAR, {}, s.otherRef, undefined],
    ['hold\'s clear as a retirement', CLEAR, {}, s.otherRef, { ...CLEARING, kind: 'retire' }],
    ['hold\'s clear with a hash beside it', CLEAR, {}, s.otherRef, { ...CLEARING, hash: 'sha256:00' }],
    ['hold\'s clear of a house no house is', { ...CLEAR, user_id: 'C0FFEE' }, {}, s.badClearHold, { ...CLEARING, ref: 'C0FFEE' }],
    ['hold\'s clear with a bad hash', { ...CLEAR, hub_token_sha256: 'E'.repeat(64) }, {}, s.badClearHold, CLEARING],
    ['hold\'s clear at no time', { ...CLEAR, at: '1.5e9' }, {}, s.badClearHold, CLEARING],
    ['hold\'s clear missing its hold', { kind: 'clear_hold', user_id: CLEAR.user_id, hub_token_sha256: CLEAR.hub_token_sha256 }, {}, s.unknownFields, CLEARING],
    ['hold\'s clear rolled back', { ...CLEAR, from: 'x' }, {}, s.unknownFields, CLEARING],
    ['retirement missing its hash', { kind: 'retire', user_id: RETIRE.user_id }, {}, s.unknownFields, RETIRING],
    ['router image listed', IMAGE, LISTS, null],
    ['router image rebuilt on the same release, listed', { ...IMAGE, sha256: '7'.repeat(64) }, LISTS, null],
    ['router image rollback listed', { ...IMAGE, from: '9'.repeat(64) }, LISTS, null],
    ['router image not listed', { ...IMAGE, sha256: '9'.repeat(64) }, LISTS, s.notListed('router image 25.12.6 for glinet_gl-mt6000')],
    ['router image listed for another release', { ...IMAGE, version: '25.12.5' }, LISTS, s.otherHash('router image 25.12.5 for glinet_gl-mt6000')],
    ['router image for another board', { ...IMAGE, board: 'glinet_gl-mt3000' }, LISTS, s.notListed('router image 25.12.6 for glinet_gl-mt3000')],
    ['router image through an inherited key', { ...IMAGE, board: 'constructor', sha256: 'name' }, LISTS, s.notListed('router image 25.12.6 for constructor')],
    ['router image with no upload time', { ...IMAGE, published: 'yesterday' }, LISTS, s.badPublished],
    ['router image missing its upload time', { kind: 'router_image', board: IMAGE.board, version: IMAGE.version, sha256: IMAGE.sha256 }, LISTS, s.unknownFields],
    ['router image with no list loaded', IMAGE, {}, s.notListed('router image 25.12.6 for glinet_gl-mt6000')],
    ['network bundle listed', NET, LISTS, null],
    ['network bundle rollback listed', { ...NET, from: '0.8.0' }, LISTS, null],
    ['network bundle with another hash', { ...NET, sha256: 'c'.repeat(64) }, LISTS, s.otherHash('network bundle 0.7.0')],
    ['network bundle not listed', { ...NET, version: '0.8.0' }, LISTS, s.notListed('network bundle 0.8.0')],
    ['network bundle naming a board', { ...NET, board: 'glinet_gl-mt6000' }, LISTS, s.unknownFields],
    ['firmware without a hash', { kind: 'firmware', fw_kind: 'shelly', model: 'Plus1PM', version: '1.7.1' }, LISTS, s.unknownFields],
]) {
    test(`refusal: ${name}`, async () => {
        assert.equal(await refusal(payload, await challenge(payload), lists, item, now ?? NOW), expected);
    });
}

test('refusal: a challenge other than its own item’s', async () => {
    assert.equal(await refusal(CORE, await challenge({ ...CORE, version: '0.19.0' }), LISTS), s.otherChallenge);
});

test('facts: a manifest shows the digits to compare first, in fours', () => {
    assert.deepEqual(facts({ ...MANIFEST, sha256: '0123456789abcdef0123'.padEnd(64, 'f') })[1], [s.compare(20), '0123 4567 89ab cdef 0123']);
});

test('facts: a hold\'s clear shows its house, when its updates stopped and its hub token', () => {
    assert.deepEqual(facts(CLEAR), [[s.house, CLEAR.user_id], [s.heldSince, when('1796774400')], [s.hubToken, `sha256:${'e'.repeat(64)}`]]);
});

test('facts: a rollback shows what it leaves', () => {
    assert.deepEqual(facts({ ...CORE, from: '0.21.0' }).at(-1), [s.from, '0.21.0']);
});

test('facts: a router image shows its board, release, upload time and hash', () => {
    assert.deepEqual(facts(IMAGE), [[s.what, s.router('glinet_gl-mt6000')], [s.version, s.ourImage('25.12.6')], [s.published, when('1796774400')], [s.hash, `sha256:${'8'.repeat(64)}`]]);
});

test('facts: a router image\'s rollback shows the hash it leaves', () => {
    assert.deepEqual(facts({ ...IMAGE, from: '9'.repeat(64) }).at(-1), [s.from, `sha256:${'9'.repeat(64)}`]);
});

test('leaving: a network bundle\'s rollback leaves a version', () => {
    assert.equal(leaving({ ...NET, from: '0.8.0' }), '0.8.0');
});

test('facts: a jump shows its router and OpenWrt\'s own build, with no hash', () => {
    assert.deepEqual(facts(JUMP), [[s.what, s.router('glinet_gl-mt6000')], [s.version, s.openwrt('26.03.0')], [s.hash, s.ownBuild]]);
});

test('facts: a retirement shows its house and its hub token\'s hash', () => {
    assert.deepEqual(facts(RETIRE), [[s.house, RETIRE.user_id], [s.retiredAt, when('1796774400')], [s.hubToken, `sha256:${'e'.repeat(64)}`]]);
});

test('when: a retirement\'s time is the instant its seconds name', () => {
    assert.equal(when('1796774400'), new Date(Date.UTC(2026, 11, 9)).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }));
});

for (const [name, text, expected] of [
    ['none', '', []],
    ['one', TAPO, [{ domain: 'tapo_control', id: '203385658', repository: 'JurajNyiri/HomeAssistant-Tapo-Control' }]],
    ['a trailing separator', `${TAPO};`, null],
    ['an id with a leading zero', 'a@0123:o/r', null],
    ['no repository', 'a@1:', null],
    ['a markup domain', '<b>@1:o/r', null],
    ['a path in the repository', 'a@1:o/r/../x', null],
]) {
    test(`parseIntegrations: ${name}`, () => {
        assert.deepEqual(parseIntegrations(text), expected);
    });
}

test('integrationsOf: a push that names none shows none', () => {
    assert.equal(integrationsOf(MANIFEST), null);
});

test('integrationsOf: new, changed and removed against what the house runs', () => {
    const shown = integrationsOf({ ...MANIFEST, custom_integrations: `a@1:o/a;${MOVED};${TAPO}`, previous_custom_integrations: `a@1:o/a;b@2:o/b;${SCHEDULER}` });
    assert.equal(shown.compared, true);
    assert.deepEqual(shown.rows.map(({ domain, mark }) => [domain, mark]), [['a', null], ['b', 'removed'], ['scheduler', 'changed'], ['tapo_control', 'new']]);
    assert.deepEqual(shown.rows[2].was, { domain: 'scheduler', id: '265402315', repository: 'nielsfaber/scheduler-component' });
    assert.deepEqual(integrationsNote(shown), { text: s.installsCode, warn: true });
});

for (const [name, now, before, expected] of [
    ['unknown house set', TAPO, undefined, { text: s.cannotCompare, warn: true }],
    ['unchanged', SCHEDULER, SCHEDULER, { text: s.unchanged, warn: false }],
    ['only a removal', '', SCHEDULER, { text: s.onlyRemoves, warn: false }],
    ['a repository renamed', 'scheduler@265402315:nielsfaber/scheduler', SCHEDULER, { text: s.installsCode, warn: true }],
]) {
    test(`integrationsNote: ${name}`, () => {
        const payload = { ...MANIFEST, custom_integrations: now, ...(before === undefined ? {} : { previous_custom_integrations: before }) };
        assert.deepEqual(integrationsNote(integrationsOf(payload)), expected);
    });
}
