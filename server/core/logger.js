// The app log: what the app itself is doing, for development. Nothing the user says to the local AI, or it says back,
// is ever written here or anywhere else (CLAUDE.md, "Conversations with the local AI belong to the user").
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import util from 'node:util';
import { localDate } from './vault.js';

// A model or parsing error can quote the conversation in its message and fields, so only its kind is written.
const safe = a => a?.name === 'SyntaxError' ? 'SyntaxError' : a?.constructor?.name === 'GatewayError' ? `GatewayError ${a.code}` : a;

export class Logger {
  constructor(vault) { this.vault = vault; this.appLog = vault.path('logs', 'app.log'); }

  // Plain server log, also printed to the console.
  log(...args) {
    const line = `[${new Date().toISOString()}] ` + args.map(safe).map(a => typeof a === 'string' ? a : util.inspect(a, { depth: 4 })).join(' ');
    console.log(line);
    try { fs.appendFileSync(this.appLog, line + '\n'); } catch { /* the console still has it */ }
  }

  // Delete day folders (conversation logs written by earlier versions) older than retentionDays, in logs/ and private/logs/.
  async prune(retentionDays, now = new Date()) {
    const cutoff = localDate(new Date(now.getTime() - retentionDays * 86400000));
    const removed = [];
    for (const base of [this.vault.path('logs'), this.vault.path('private', 'logs')]) {
      let days = [];
      try { days = await fsp.readdir(base); } catch { continue; }
      for (const d of days) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(d) && d < cutoff) { await fsp.rm(path.join(base, d), { recursive: true, force: true }); removed.push(d); }
      }
    }
    return removed;
  }
}
