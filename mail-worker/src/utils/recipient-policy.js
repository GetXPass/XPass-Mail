export function recipientEnvelope(to = [], cc = [], bcc = []) {
	return [...to, ...cc, ...bcc];
}

export function allRecipientsAreInternal(to, cc, bcc, domainList, getDomain) {
	return recipientEnvelope(to, cc, bcc).every(address => domainList.includes(`@${getDomain(address)}`));
}
