// The browser's passkey dialogs, from the options the server sends as JSON, and their answer as JSON.

const toBytes = (text) => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
const toText = (buffer) => btoa(String.fromCharCode(...new Uint8Array(buffer)))
    .replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const descriptors = (list = []) => list.map((each) => ({ ...each, id: toBytes(each.id) }));

export const passkeysWork = () => typeof window.PublicKeyCredential === 'function';

// Whether the person closed the browser's dialog, or it timed out, rather than a passkey failing.
export const notUsed = (error) => error?.name === 'NotAllowedError' || error?.name === 'AbortError';

export async function createPasskey(options) {
    const credential = await navigator.credentials.create({
        publicKey: {
            ...options,
            challenge: toBytes(options.challenge),
            user: { ...options.user, id: toBytes(options.user.id) },
            excludeCredentials: descriptors(options.excludeCredentials),
        },
    });
    const { response } = credential;
    return {
        id: credential.id, rawId: toText(credential.rawId), type: credential.type, clientExtensionResults: {},
        response: {
            clientDataJSON: toText(response.clientDataJSON),
            attestationObject: toText(response.attestationObject),
            transports: response.getTransports?.() ?? [],
        },
    };
}

// `challenge` is the page's own, base64url, never the server's.
export async function usePasskey(options, challenge) {
    const credential = await navigator.credentials.get({
        // only these from the server: an extension or hint it chose never reaches the passkey
        publicKey: {
            challenge: toBytes(challenge),
            timeout: options.timeout,
            allowCredentials: descriptors(options.allowCredentials),
            rpId: 'approve.minordomo.es',
            userVerification: 'required',
        },
    });
    const { response } = credential;
    return {
        id: credential.id, rawId: toText(credential.rawId), type: credential.type, clientExtensionResults: {},
        response: {
            clientDataJSON: toText(response.clientDataJSON),
            authenticatorData: toText(response.authenticatorData),
            signature: toText(response.signature),
            userHandle: response.userHandle ? toText(response.userHandle) : null,
        },
    };
}
