// Child process for the crash test: writes the .tmp file, says READY, then hangs before the rename.
import { atomicWrite } from '../../server/core/vault.js';
const [file, text] = process.argv.slice(2);
await atomicWrite(file, text, { beforeRename: () => { process.stdout.write('READY\n'); return new Promise(() => {}); } });
