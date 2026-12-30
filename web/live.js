// Notices a change made on another computer. Drive can't push, so a screen asks what its files look like now and
// redraws only when the answer differs. app.js calls the returned function every LIVE_MS as `cleanup.onPoll`.
import * as drive from './drive.js';

export const stampOf = f => [f.id, f.name, f.md5Checksum, f.modifiedTime, JSON.stringify(f.appProperties || {})].join('|');

/** `pick` chooses the files a screen shows; `take(files)` draws them again, or returns false to be asked again. */
export function watching(pick, take) {
  let seen = null;
  const look = async () => {
    const files = (await drive.listFiles()).filter(pick);
    return [files, files.map(stampOf).sort().join('\n')];
  };
  look().then(([, now]) => { seen ??= now; }).catch(() => {});
  return async () => {
    const [files, now] = await look();
    if (seen === null) seen = now;
    else if (now !== seen && (await take(files)) !== false) seen = now;
  };
}
