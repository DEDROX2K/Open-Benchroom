// Telemetry: CPU and RAM every 250 ms; GPU from nvidia-smi once a second, and only while sound is on
// (each sample launches a process). Emits telemetry.sample on the event bus.
import os from 'node:os';
import { execFile } from 'node:child_process';

function cpuTimes() {
  let idle = 0, total = 0;
  for (const c of os.cpus()) { for (const v of Object.values(c.times)) total += v; idle += c.times.idle; }
  return { idle, total };
}

export class Telemetry {
  constructor({ events, settings, gateway }) {
    this.events = events; this.settings = settings; this.gateway = gateway;
    this.last = cpuTimes();
    this.gpu = { gpuUtil: null, vramUsedGb: null, vramTotalGb: null, gpuTempC: null };
    this.tokensPerSec = null;
    this.sample = null;
  }

  start(ms = 250) {
    this.timer = setInterval(() => this.tick(), ms); this.timer.unref?.();
    this.gpuTimer = setInterval(() => { if (this.settings().sound?.enabled) this.pollGpu(); }, 1000); this.gpuTimer.unref?.();
  }

  stop() { clearInterval(this.timer); clearInterval(this.gpuTimer); }

  tick() {
    const now = cpuTimes();
    const dt = now.total - this.last.total, di = now.idle - this.last.idle;
    this.last = now;
    const cpu = dt > 0 ? Math.round((1 - di / dt) * 1000) / 10 : 0;
    const ramUsedGb = Math.round((os.totalmem() - os.freemem()) / 1e8) / 10;
    this.sample = { cpu, ramUsedGb, ramTotalGb: Math.round(os.totalmem() / 1e8) / 10, ...this.gpu, tokensPerSec: this.tokensPerSec, queueDepth: this.gateway?.queueDepth ?? 0, t: Date.now() };
    this.events.emit('telemetry.sample', this.sample);
  }

  pollGpu() {
    if (this.polling) return;
    this.polling = true;
    execFile('nvidia-smi', ['--query-gpu=utilization.gpu,memory.used,memory.total,temperature.gpu', '--format=csv,noheader,nounits'],
      { timeout: 2000, windowsHide: true }, (err, out) => {
        this.polling = false;
        if (err) return;
        const [util, used, total, temp] = String(out).split('\n')[0].split(',').map(s => Number(s.trim()));
        this.gpu = { gpuUtil: util, vramUsedGb: Math.round(used / 102.4) / 10, vramTotalGb: Math.round(total / 102.4) / 10, gpuTempC: temp };
      });
  }
}
