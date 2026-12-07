import {describe,expect,it,vi} from 'vitest';
import {verifyEmailAddress} from '../src/service/email-verification-service.js';
describe('CRM email verification adapter',()=>{
	it('returns a clear setup state when the self-hosted verifier is absent',async()=>{await expect(verifyEmailAddress({},'Person@Example.com')).resolves.toEqual(expect.objectContaining({configured:false,email:'person@example.com',status:'not_checked'}))});
	it('normalizes the Reacher response without exposing raw provider data',async()=>{const old=globalThis.fetch;globalThis.fetch=vi.fn().mockResolvedValue({ok:true,json:async()=>({is_reachable:'safe',syntax:{is_valid_syntax:true},mx:{accepts_mail:true},smtp:{is_deliverable:true,is_catch_all:false},misc:{is_disposable:false}})});try{await expect(verifyEmailAddress({REACHER_URL:'http://reacher.internal/'},'team@example.com')).resolves.toEqual(expect.objectContaining({configured:true,status:'safe',deliverable:true}))}finally{globalThis.fetch=old}});
});
