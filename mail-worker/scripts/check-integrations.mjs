import fs from 'node:fs';
import path from 'node:path';

const fileArg = process.argv.find(arg => arg.startsWith('--env-file='));
const requested = fileArg ? fileArg.slice('--env-file='.length) : '.dev.vars';
const file = path.resolve(process.cwd(), requested);
const values = {...process.env};

if (fs.existsSync(file)) {
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const split = trimmed.indexOf('=');
    if (split < 1) continue;
    const key = trimmed.slice(0, split).trim();
    const value = trimmed.slice(split + 1).trim().replace(/^['"]|['"]$/g, '');
    if (!(key in values)) values[key] = value;
  }
}

const groups = [
  {
    name: 'WhatsApp Business',
    keys: ['WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_APP_SECRET', 'WHATSAPP_VERIFY_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID'],
    validate: () => /^v\d+\.\d+$/.test(values.WHATSAPP_API_VERSION || 'v22.0')
  },
  {
    name: 'Phone notifications',
    keys: ['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT'],
    validate: () => /^mailto:|^https:\/\//.test(values.VAPID_SUBJECT || '')
  },
  {
    name: 'CRM email verification',
    keys: ['REACHER_URL'],
    validate: () => {
      try { return ['http:', 'https:'].includes(new URL(values.REACHER_URL).protocol); } catch { return false; }
    }
  }
];

let ready = true;
console.log(`XPass integration readiness (${fs.existsSync(file) ? path.basename(file) : 'process environment'})`);
for (const group of groups) {
  const missing = group.keys.filter(key => !String(values[key] || '').trim());
  const valid = missing.length === 0 && group.validate();
  if (!valid) ready = false;
  console.log(`${valid ? 'READY' : 'MISSING'}  ${group.name}`);
  if (missing.length) console.log(`         ${missing.join(', ')}`);
  else if (!valid) console.log('         Values are present but the public format check failed.');
}

if (!ready) {
  console.error('\nNo secret values were printed. Follow docs/PRODUCTION_INTEGRATIONS_SETUP.md.');
  process.exitCode = 1;
}
