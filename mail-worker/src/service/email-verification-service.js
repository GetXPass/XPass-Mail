import BizError from '../error/biz-error';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export async function verifyEmailAddress(env, email) {
	const address = String(email || '').trim().toLowerCase();
	if (!EMAIL.test(address) || address.length > 254) throw new BizError('Enter a valid email address.', 400);
	const base = String(env?.REACHER_URL || '').trim().replace(/\/$/, '');
	if (!base) return {configured: false, email: address, status: 'not_checked', message: 'Email verification is not configured yet.'};
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), 10000);
	try {
		const response = await fetch(`${base}/v0/check_email`, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({to_email: address}), signal: controller.signal});
		if (!response.ok) throw new Error(`Reacher ${response.status}`);
		const data = await response.json();
		return {configured: true, email: address, status: data.is_reachable || 'unknown', syntaxValid: Boolean(data.syntax?.is_valid_syntax), acceptsMail: Boolean(data.mx?.accepts_mail), deliverable: Boolean(data.smtp?.is_deliverable), catchAll: Boolean(data.smtp?.is_catch_all), disposable: Boolean(data.misc?.is_disposable), suggestion: data.syntax?.suggestion || null};
	} catch (error) {
		console.error('Email verification failed', error?.message || error);
		throw new BizError('Email verification is temporarily unavailable. You can still save the lead.', 502);
	} finally { clearTimeout(timer); }
}
