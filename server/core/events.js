// Event bus. Listeners never break the emitter: a throwing listener is logged and skipped.
export class EventBus {
  constructor(log = console.error) { this.map = new Map(); this.any = new Set(); this.log = log; }

  on(name, fn) {
    if (name === '*') { this.any.add(fn); return () => this.any.delete(fn); }
    if (!this.map.has(name)) this.map.set(name, new Set());
    this.map.get(name).add(fn);
    return () => this.off(name, fn);
  }

  off(name, fn) { if (name === '*') this.any.delete(fn); else this.map.get(name)?.delete(fn); }

  once(name, fn) { const off = this.on(name, p => { off(); fn(p); }); return off; }

  emit(name, payload = {}) {
    for (const fn of [...(this.map.get(name) || [])]) this.call(fn, name, payload);
    for (const fn of [...this.any]) this.call(fn, name, payload, true);
  }

  call(fn, name, payload, any) {
    try {
      const r = any ? fn(name, payload) : fn(payload);
      if (r && typeof r.catch === 'function') r.catch(e => this.log(`Listener for "${name}" failed:`, e));
    } catch (e) { this.log(`Listener for "${name}" failed:`, e); }
  }
}
