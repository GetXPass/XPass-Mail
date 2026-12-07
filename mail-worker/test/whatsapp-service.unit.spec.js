import {describe,expect,it,vi} from 'vitest';
import {extractWebhookEvents,sendWhatsAppText,validWebhookSignature,whatsappStatus} from '../src/service/whatsapp-service.js';

describe('WhatsApp Cloud API adapter',()=>{
	it('validates Meta webhook signatures against the untouched body',async()=>{
		const raw='{"entry":[]}';const key=await crypto.subtle.importKey('raw',new TextEncoder().encode('app-secret'),{name:'HMAC',hash:'SHA-256'},false,['sign']);const digest=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(raw));const signature='sha256='+[...new Uint8Array(digest)].map(v=>v.toString(16).padStart(2,'0')).join('');
		expect(await validWebhookSignature(raw,signature,'app-secret')).toBe(true);expect(await validWebhookSignature(raw+' ',signature,'app-secret')).toBe(false);
	});
	it('normalizes inbound text and delivery receipts',()=>{const events=extractWebhookEvents({entry:[{changes:[{value:{contacts:[{wa_id:'254700000000',profile:{name:'Amina'}}],messages:[{id:'wamid.1',from:'254700000000',timestamp:'1700000000',type:'text',text:{body:'Hello XPass'}}],statuses:[{id:'wamid.2',status:'delivered'}]}}]}]});expect(events).toEqual(expect.arrayContaining([expect.objectContaining({type:'message',contactName:'Amina',body:'Hello XPass'}),expect.objectContaining({type:'status',status:'delivered'})]))});
	it('never exposes credentials in status',()=>{const state=whatsappStatus({WHATSAPP_ACCESS_TOKEN:'secret',WHATSAPP_APP_SECRET:'app',WHATSAPP_VERIFY_TOKEN:'verify',WHATSAPP_PHONE_NUMBER_ID:'123456789'},'https://hq.example/api/whatsapp/status');expect(state.configured).toBe(true);expect(JSON.stringify(state)).not.toContain('secret');expect(state.webhookUrl).toBe('https://hq.example/api/whatsapp/webhook')});
	it('sends the approved text through the Graph API',async()=>{const old=globalThis.fetch;globalThis.fetch=vi.fn().mockResolvedValue({ok:true,json:async()=>({messages:[{id:'wamid.sent'}]})});try{const sent=await sendWhatsAppText({WHATSAPP_ACCESS_TOKEN:'token',WHATSAPP_PHONE_NUMBER_ID:'phone'},'+254 700 000 000','Approved reply');expect(sent.metaMessageId).toBe('wamid.sent');expect(globalThis.fetch).toHaveBeenCalledWith(expect.stringContaining('/phone/messages'),expect.objectContaining({method:'POST'}))}finally{globalThis.fetch=old}});
});
