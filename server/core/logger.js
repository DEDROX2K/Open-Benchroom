// Logs: the app log, request logs (logs/YYYY-MM-DD/<requestId>.json), context packets and run records.
// Anything private goes under private/logs/ instead, with message content redacted unless the user opts in.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import util from 'node:util';
import { atomicWriteJson, localDate } from './vault.js';

export class Logger {
  constructor(vault) { this.vault = vault; this.appLog = vault.path('logs', 'app.log'); }

  // Plain server log, also printed to the console.
  log(...args) {
    const line = `[${new Date().toISOString()}] ` + args.map(a => typeof a === 'string' ? a : util.inspect(a, { depth: 4 })).join(' ');
    console.log(line);
    try { fs.appendFileSync(this.appLog, line + '\n'); } catch { /* the console still has it */ }
  }

  dir(isPrivate, date = localDate()) {
    return isPrivate ? this.vault.path('private', 'logs', date) : this.vault.path('logs', date);
  }

  async writeRequest(record, { isPrivate = false, keepPrivateContent = false } = {}) {
    const out = isPrivate && !keepPrivateContent ? redactRequest(record) : record;
    const file = path.join(this.dir(isPrivate), `${record.requestId}.json`);
    await atomicWriteJson(file, out);
    return file;
  }

  async writeContextPacket(packet, { isPrivate = false, keepPrivateContent = false } = {}) {
    const out = isPrivate && !keepPrivateContent ? { ...packet, finalMessages: redactMessages(packet.finalMessages) } : packet;
    const file = path.join(this.dir(isPrivate), `${packet.requestId}.context.json`);
    await atomicWriteJson(file, out);
    return file;
  }

  async writeRun(run, { isPrivate = false } = {}) {
    const file = path.join(this.dir(isPrivate), `${run.runId}.run.json`);
    await atomicWriteJson(file, isPrivate ? redactRun(run) : run);
    return file;
  }

  async readRun(runId) {
    for (const isPrivate of [false, true]) {
      const base = isPrivate ? this.vault.path('private', 'logs') : this.vault.path('logs');
      let days = [];
      try { days = (await fsp.readdir(base)).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort().reverse(); } catch { continue; }
      for (const d of days) {
        try { return JSON.parse(await fsp.readFile(path.join(base, d, `${runId}.run.json`), 'utf8')); } catch { /* next */ }
      }
    }
    return null;
  }

  // Delete day folders older than retentionDays, in logs/ and private/logs/.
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

export const redactMessages = msgs => (msgs || []).map(m => ({ ...m, content: '[private]' }));

export function redactRequest(r) {
  return {
    ...r,
    requestBody: r.requestBody ? { ...r.requestBody, messages: redactMessages(r.requestBody.messages) } : r.requestBody,
    responseText: r.responseText == null ? r.responseText : '[private]',
    thinkingText: r.thinkingText == null ? r.thinkingText : '[private]',
  };
}

function redactRun(run) {
  return { ...run, stages: run.stages.map(s => ({ ...s, input: '[private]', output: '[private]' })) };
}
