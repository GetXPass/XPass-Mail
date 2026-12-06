import app from '../hono/hono';
import result from '../model/result';
import userContext from '../security/user-context';
import {deletePushSubscription, pushPublicConfig, savePushSubscription} from '../service/push-notification-service.js';

app.get('/push/config', c => c.json(result.ok(pushPublicConfig(c.env))));

app.post('/push/subscriptions', async c => {
	await savePushSubscription(c.env, userContext.getUserId(c), await c.req.json(), c.req.header('user-agent') || '');
	return c.json(result.ok());
});

app.delete('/push/subscriptions', async c => {
	const {endpoint} = await c.req.json().catch(() => ({}));
	await deletePushSubscription(c.env, userContext.getUserId(c), String(endpoint || ''));
	return c.json(result.ok());
});
