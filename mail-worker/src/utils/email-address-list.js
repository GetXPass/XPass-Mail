export function parseEmailAddressList(value, isValidEmail) {
	const values = Array.isArray(value)
		? value
		: (typeof value === 'string' ? value.split(/[;,]/) : []);
	const seen = new Set();
	const addresses = [];

	for (const item of values) {
		const address = String(item || '').trim().toLowerCase();
		if (!address || seen.has(address)) continue;
		if (!isValidEmail(address)) return { addresses: [], invalid: address };
		seen.add(address);
		addresses.push(address);
	}

	return { addresses, invalid: null };
}

export default parseEmailAddressList;
