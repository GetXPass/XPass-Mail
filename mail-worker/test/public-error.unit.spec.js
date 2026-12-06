import { describe, expect, it, vi } from 'vitest';
import { createErrorReference, publicErrorPayload } from '../src/error/public-error';
import app from '../src/hono/hono';

describe('public error responses', () => {
	it('returns a short support reference without technical details', () => {
		const payload = publicErrorPayload('ABC123');

		expect(payload).toEqual({
			message: 'We could not complete that action. Please try again. Reference: ABC123.',
			code: 500,
			data: { reference: 'ABC123' }
		});
		expect(payload.message).not.toMatch(/D1|SQL|binding|proxyService/i);
	});

	it('generates compact references suitable for a toast', () => {
		expect(createErrorReference()).toMatch(/^[A-Z0-9]{1,10}$/);
	});

	it('keeps SQL and JavaScript details out of HTTP responses', async () => {
		const log = vi.spyOn(console, 'error').mockImplementation(() => {});
		app.get('/__test-technical-error', () => {
			throw new Error('D1_ERROR: Wrong number of parameter bindings; proxyService is not defined');
		});

		try {
			const response = await app.request('/__test-technical-error');
			const body = await response.json();

			expect(body.code).toBe(500);
			expect(body.data.reference).toMatch(/^[A-Z0-9]{1,10}$/);
			expect(body.message).toContain(`Reference: ${body.data.reference}.`);
			expect(JSON.stringify(body)).not.toMatch(/D1|SQL|binding|proxyService/i);
			expect(log).toHaveBeenCalledOnce();
		} finally {
			log.mockRestore();
		}
	});
});
