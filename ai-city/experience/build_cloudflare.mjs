import {mkdirSync,writeFileSync,copyFileSync,rmSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
const here=path.dirname(fileURLToPath(import.meta.url));
const out=path.join(here,'cf-public');
rmSync(out,{recursive:true,force:true});mkdirSync(out,{recursive:true});
// Use only the pinned measured GenRank dataset; never make API calls or include secrets at build time.
execFileSync(process.execPath,[path.join(here,'build_experience.mjs'),'--pinned',path.join(out,'index.html')],{stdio:'inherit',cwd:here});
copyFileSync(path.join(out,'index.html'),path.join(out,'preview.html'));
writeFileSync(path.join(out,'_headers'),`/*
  Cache-Control: no-cache
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  X-Frame-Options: DENY
  Content-Security-Policy: default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data: https:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
`);
console.log('Cloudflare static assets ready.');
