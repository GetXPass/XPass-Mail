import { Hono } from 'hono';
const app = new Hono();

import result from '../model/result';
import { cors } from 'hono/cors';
import { createErrorReference, publicErrorPayload } from '../error/public-error';

app.use('*', cors());

app.onError((err, c) => {
	if (err.name === 'BizError') {
		console.log(err.message);
		return c.json(result.fail(err.message, err.code, err.data));
	}

	// Technical details belong in Worker logs, never in a customer-facing toast.
	// The short reference lets support correlate the friendly UI message with
	// the complete stack trace without exposing SQL, bindings, or source names.
	const reference = createErrorReference();
	console.error(`[${reference}]`, err);
	const failure = publicErrorPayload(reference);
	return c.json(result.fail(failure.message, failure.code, failure.data));
});

export default app;

