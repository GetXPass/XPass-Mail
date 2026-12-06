const PUBLIC_ERROR_MESSAGE = 'We could not complete that action. Please try again.';

export function createErrorReference() {
	const value = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
	return String(value).replace(/[^a-z0-9]/gi, '').slice(0, 10).toUpperCase();
}

export function publicErrorPayload(reference = createErrorReference()) {
	return {
		message: `${PUBLIC_ERROR_MESSAGE} Reference: ${reference}.`,
		code: 500,
		data: { reference }
	};
}

export { PUBLIC_ERROR_MESSAGE };
