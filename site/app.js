// approve.minordomo.es: /#<token> approves one item with an approval passkey, once the page has checked it;
// /register#<grant> registers one (minordomo-vps#674). Every element is built with textContent, never markup.
import { challenge, facts, integrationsNote, integrationsOf, jump, leaving, refusal, title } from './check.js';
import { createPasskey, notUsed, passkeysWork, usePasskey } from './passkey.js';
import { strings } from './strings.js';

const API = 'https://api.minordomo.es';
const ADMIN = 'https://admin.minordomo.es';
// OpenWrt's own list of its releases, which the VPS cannot write
const OPENWRT = 'https://downloads.openwrt.org/.versions.json';
const r = strings.register;
const i = strings.item;
// as the server checks it: letters, digits, spaces and . ( ) ' + -, neither starting nor ending with a space
const NAME = /^[\p{L}\p{N}_.()'+-](?:[\p{L}\p{N}_ .()'+-]{0,38}[\p{L}\p{N}_.()'+-])?$/u;
const main = document.querySelector('main.approve');

function h(tag, props = {}, ...children) {
    const element = Object.assign(document.createElement(tag), props);
    element.append(...children.filter((child) => child !== null));
    return element;
}

function card(heading, ...children) {
    return shown('section', heading, ...children);
}

function shown(tag, heading, ...children) {
    const brand = h('div', { className: 'k-brand' }, h('img', { src: '/img/logo.svg', alt: '' }), h('span', { textContent: strings.appName }));
    const element = h(tag, { className: 'approve__card k-card' }, brand, h('h1', { className: 'approve__title', id: 'approve-title', textContent: heading }), ...children);
    element.setAttribute('aria-labelledby', 'approve-title');
    main.replaceChildren(element);
    return element;
}

const hint = (text) => h('p', { className: 'k-hint', textContent: text });
const link = (text, href, primary) => h('a', { className: primary ? 'k-btn k-btn--primary' : 'k-btn', href, textContent: text });
// Until the server says the link is live: the logo, and nothing that tells an outsider what this page is.
function bare(...children) {
    main.replaceChildren(h('section', { className: 'approve__card k-card' }, h('img', { className: 'approve__logo', src: '/img/logo.svg', alt: '' }), ...children));
}

const nothing = () => bare(h('p', { className: 'approve__title', textContent: strings.nothing }));

function alert() {
    const element = h('p', { className: 'k-error', id: 'approve-error', role: 'alert', hidden: true });
    return Object.assign(element, { say: (text) => Object.assign(element, { textContent: text, hidden: !text }) });
}

// The link's token has left the address bar, so reloading the page would lose it: this asks again with it.
function notLoaded(message, text, again) {
    const button = h('button', { type: 'button', id: 'retry', className: 'k-btn', textContent: strings.retry });
    button.addEventListener('click', async () => {
        await again();
        // the focus was on the button this one replaces
        document.getElementById('retry')?.focus();
    });
    message.say(text);
    message.after(button);
}

async function api(path, body) {
    let response;
    try {
        response = await fetch(`${API}${path}`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), credentials: 'omit',
        });
    } catch {
        throw { message: strings.unreachable };
    }
    const answer = await response.json().catch(() => ({}));
    if (!response.ok) throw { status: response.status, message: typeof answer.detail === 'string' ? answer.detail : `HTTP ${response.status}` };
    return answer;
}

async function list(path) {
    const response = await fetch(path, { cache: 'no-store' });
    if (!response.ok) throw { message: `HTTP ${response.status}` };
    return response.json();
}

async function busy(button, work) {
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    try {
        await work();
    } finally {
        button.disabled = false;
        button.removeAttribute('aria-busy');
    }
}

function device(agent) {
    const browser = [['Edg/', 'Edge'], ['Firefox/', 'Firefox'], ['Chrome/', 'Chrome'], ['Safari/', 'Safari']].find(([mark]) => agent.includes(mark))?.[1];
    const system = [['iPhone', 'iPhone'], ['iPad', 'iPad'], ['Android', 'Android'], ['Mac OS X', 'macOS'], ['Windows', 'Windows'], ['Linux', 'Linux']]
        .find(([mark]) => agent.includes(mark))?.[1];
    return browser ? r.device(browser, system) : r.unknownDevice;
}

async function register(grant) {
    const message = alert();
    bare(message);
    let offered;
    try {
        offered = await api('/api/v1/approve/register/options', { grant });
    } catch (e) {
        return e.status === 400 || e.status === 422 ? nothing() : notLoaded(message, strings.failed(strings.loadingWhat, e.message), () => register(grant));
    }
    const name = h('input', { className: 'k-input', type: 'text', id: 'name', name: 'name', required: true, maxLength: 40, value: device(navigator.userAgent) });
    name.setAttribute('aria-describedby', 'name-hint approve-error');
    const button = h('button', { type: 'submit', className: 'k-btn k-btn--primary', disabled: !passkeysWork(), textContent: r.create });
    const field = h('div', { className: 'k-field' }, h('label', { htmlFor: 'name', textContent: r.name }), name, h('p', { className: 'k-hint', id: 'name-hint', textContent: r.nameHint }));
    const form = shown('form', r.title, hint(r.body(offered.operator)), message, field, button, passkeysWork() ? null : hint(r.unsupported));
    form.noValidate = true;
    form.addEventListener('submit', (event) => {
        event.preventDefault();
        create(grant, offered, name, button, message);
    });
}

async function create(grant, offered, input, button, message) {
    const named = input.value.trim();
    message.say('');
    if (!NAME.test(named)) {
        message.say(r.nameInvalid);
        return input.focus();
    }
    await busy(button, async () => {
        try {
            const credential = await createPasskey(offered.options);
            await api('/api/v1/approve/register', { grant, credential, name: named });
            card(r.doneTitle, h('p', { textContent: r.doneBody(named) }), link(r.toPanel, `${ADMIN}/updates/approval-passkeys`, true));
        } catch (e) {
            if (notUsed(e)) message.say(r.notUsed);
            else if (e.status === 400) nothing();
            else message.say(strings.failed(r.creatingWhat, e.message));
        }
    });
}

async function approve(token) {
    const message = alert();
    bare(message);
    let asked;
    try {
        asked = await api('/api/v1/approve/item/options', { token });
    } catch (e) {
        return e.status === 404 || e.status === 422 ? nothing() : notLoaded(message, strings.failed(strings.loadingWhat, e.message), () => approve(token));
    }
    const { payload } = asked;
    let lists;
    try {
        lists = await listsFor(payload);
    } catch (e) {
        return notLoaded(message, strings.failed(jump(payload) ? i.openwrtWhat : i.listsWhat, e.message), () => approve(token));
    }
    const why = await refusal(payload, asked.options?.challenge, lists, asked);
    if (why) return card(i.heading, message.say(why));
    show(token, asked, message);
}

async function listsFor(payload) {
    if (jump(payload)) return { openwrt: await openwrt() };
    if (payload?.kind === 'core') return { core: await list('/h/c.json') };
    if (payload?.kind === 'firmware') return { firmware: await list('/h/f.json') };
    if (payload?.kind === 'router_image') return { router: await list('/h/r.json') };
    if (payload?.kind === 'router_net') return { net: await list('/h/n.json') };
    return {};
}

async function openwrt() {
    const { versions_list: versions } = await list(OPENWRT);
    if (!Array.isArray(versions)) throw { message: i.notAList };
    return versions;
}

function show(token, asked, message) {
    const { payload } = asked;
    const what = title(payload);
    const heading = Object.hasOwn(payload, 'from') ? i.rollback(what, leaving(payload).slice(0, 19)) : i.title(what);
    const rows = [...facts(payload), [i.approvals, String(asked.approvals || i.noApprovals)]];
    const dl = h('dl', { className: 'approve__facts' }, ...rows.map(([term, value]) => h('div', {},
        h('dt', { className: 'k-hint', textContent: term }), h('dd', { className: 'k-mono', textContent: value }))));
    const button = h('button', { type: 'button', className: 'k-btn k-btn--primary', disabled: !passkeysWork(), textContent: i.sign });
    card(heading, hint(bodyOf(payload)), dl, integrations(payload), message, button, passkeysWork() ? null : hint(i.unsupported));
    button.addEventListener('click', () => sign(token, asked, what, button, message));
}

const c = strings.check;
const warning = (text) => h('div', { className: 'k-notice' }, h('p', { textContent: text }));
const PILLS = { new: 'k-pill--warn', changed: 'k-pill--warn', removed: 'k-pill--unknown' };

// A manifest push's custom integrations, each marked against what the house runs now (minordomo-vps#779)
function integrations(payload) {
    if (payload.kind !== 'manifest') return null;
    const shown = integrationsOf(payload);
    const heading = h('h2', { className: 'approve__subtitle', id: 'approve-integrations', textContent: c.integrations });
    if (!shown) return h('section', { className: 'approve__section' }, heading, warning(c.unnamedIntegrations));
    const items = shown.rows.length ? shown.rows.map(integration) : [h('li', { className: 'k-hint', textContent: c.noIntegrations })];
    const note = integrationsNote(shown);
    const line = note.warn ? warning(note.text) : hint(note.text);
    const list = h('ul', { className: 'approve__integrations' }, ...items);
    list.setAttribute('aria-labelledby', 'approve-integrations');
    return h('section', { className: 'approve__section' }, heading, list, line);
}

function integration(row) {
    const what = h(row.mark === 'removed' ? 's' : 'span', { className: 'approve__integration' },
        h('span', { className: 'k-mono approve__domain', textContent: row.domain }),
        h('span', { className: 'k-mono k-hint', textContent: c.entry(row.repository, row.id) }));
    const pill = row.mark ? h('span', { className: `k-pill ${PILLS[row.mark]}`, textContent: c.marks[row.mark] }) : null;
    const was = row.was ? h('span', { className: 'k-mono k-hint', textContent: c.was(row.was.repository, row.was.id) }) : null;
    return h('li', {}, h('div', { className: 'approve__row' }, what, pill), was);
}

function bodyOf(payload) {
    if (payload.kind === 'manifest') return i.manifestBody;
    if (payload.kind === 'retire') return i.retireBody;
    if (payload.kind === 'clear_hold') return i.clearHoldBody;
    return jump(payload) ? i.jumpBody : i.body;
}

async function sign(token, asked, what, button, message) {
    message.say('');
    await busy(button, async () => {
        try {
            const credential = await usePasskey(asked.options, await challenge(asked.payload));
            const done = await api('/api/v1/approve/item', { token, credential });
            card(i.doneTitle(what), h('p', { textContent: i.doneBody(done.operator) }), link(i.toPanel, `${ADMIN}/updates`, true));
        } catch (e) {
            if (notUsed(e)) message.say(i.notUsed);
            else if (e.status === 400) message.say(i.refused);
            else if (e.status === 404) nothing();
            else message.say(strings.failed(i.approvingWhat, e.message));
        }
    });
}

// The fragment, which the browser never sends: read, then dropped from the address bar.
const secret = location.hash.slice(1);
history.replaceState(null, '', location.pathname);
// Another link opened in this tab changes only the fragment, which loads nothing by itself.
// Not while a passkey is being created or used, whose answer must still be shown: that link opens on a reload.
window.addEventListener('hashchange', () => {
    if (!main.querySelector('[aria-busy]')) location.reload();
});
// Framed, a page elsewhere could have the browser sign for it: this page shows nothing there.
if (window.top !== window.self) main.replaceChildren();
else if (!secret) nothing();
else if (location.pathname === '/register' || location.pathname === '/register/') register(secret);
else if (location.pathname === '/') approve(secret);
else nothing();
