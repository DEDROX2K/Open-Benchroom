// A note as a picture, for the wall: its words drawn the way the card looks, in the colours and type the page is using.
import { WIDE, inkOn, isColour } from './notes-model.js';

const PAD = 16, TALL = 280, MARK = /(\*\*[^*]+\*\*)/;
const plain = s => s.replace(/!\[[^\]]*\]\([^)]*\)/g, '(picture)').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/<[^>]+>|\\(?=\W)|`|~~/g, '').replace(/(^|\W)[*_](?=\S)([^*_]+)[*_](?=\W|$)/g, '$1$2');

/** Lines of runs ({ text, bold }) that fit `width`, from a note's Markdown. */
function lines(ctx, text, fonts, width) {
  const out = [];
  for (const raw of text.split('\n')) {
    if (!raw.trim()) { if (out.length && !out.at(-1).space) out.push({ space: true }); continue; }
    const head = /^\s*#{1,6}\s+/.exec(raw), item = /^\s*(?:[-*+]|\d+[.)])\s+(\[[ xX]\]\s*)?/.exec(raw), quote = /^\s*>\s?/.exec(raw);
    const cut = head || item || quote, indent = item || quote ? 16 : 0, size = head ? 'head' : 'body';
    const mark = item ? (item[1] ? (/x/i.test(item[1]) ? '☑' : '☐') : '•') : quote ? '|' : '';
    let line = { runs: [], size, indent, mark }, used = 0;
    for (const part of (cut ? raw.slice(cut[0].length) : raw).split(MARK)) {
      const bold = MARK.test(part), words = plain(bold ? part.slice(2, -2) : part).split(/(\s+)/);
      ctx.font = head ? fonts.head : bold ? fonts.bold : fonts.body;
      for (let word of words) {
        if (!word) continue;
        let w = ctx.measureText(word).width;
        if (used + w > width - indent && used && word.trim()) { out.push(line); line = { runs: [], size, indent, mark: '' }; used = 0; }
        while (w > width - indent && word.length > 1) { // one word longer than the card: broken where it has to be
          let n = word.length - 1;
          while (n > 1 && ctx.measureText(word.slice(0, n)).width > width - indent) n--;
          out.push({ ...line, runs: [{ text: word.slice(0, n), bold }] }); line.mark = ''; word = word.slice(n); w = ctx.measureText(word).width;
        }
        if (!used && !word.trim()) continue;
        line.runs.push({ text: word, bold }); used += w;
      }
    }
    out.push(line);
  }
  return out;
}

/** At most `max` lines of `text` that fit `width`, the last one ending in … if there was more. */
function fit(ctx, text, width, max) {
  const out = [''];
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    const next = out.at(-1) ? `${out.at(-1)} ${word}` : word;
    if (ctx.measureText(next).width <= width) out[out.length - 1] = next;
    else if (out.length < max && out.at(-1)) out.push(word);
    else { out[out.length - 1] = `${out.at(-1) || word}…`; break; }
  }
  return out.map(l => { let s = l; while (s.length > 1 && ctx.measureText(s).width > width) s = `${s.slice(0, -2)}…`; return s; });
}

/** A link tile: the page's picture right across the top, then its name and where it is from. */
function drawLink(note, date, look, scale, picture) {
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d'), link = note.link;
  const tall = picture ? Math.round(Math.max(90, Math.min(300, WIDE * picture.naturalHeight / picture.naturalWidth))) : 0;
  const bold = `700 14px ${look.mono}`, small = `400 12px ${look.mono}`;
  ctx.font = bold;
  const title = fit(ctx, link.title || note.text.replace(/^https?:\/\/(www\.)?/, ''), WIDE - PAD * 2, 3);
  const height = tall + PAD + title.length * 20 + 8 + 16 + PAD;
  canvas.width = Math.round(WIDE * scale); canvas.height = Math.round(height * scale);
  ctx.scale(scale, scale);
  const tint = isColour(note.color) ? note.color : '', ink = tint ? inkOn(tint) : look.ink;
  ctx.beginPath(); ctx.roundRect(0, 0, WIDE, height, 4); ctx.clip();
  ctx.fillStyle = tint || look.back; ctx.fillRect(0, 0, WIDE, height);
  if (picture) { // fills the space, trimmed evenly where its shape differs
    const k = Math.max(WIDE / picture.naturalWidth, tall / picture.naturalHeight), w = WIDE / k, h = tall / k;
    ctx.drawImage(picture, (picture.naturalWidth - w) / 2, (picture.naturalHeight - h) / 2, w, h, 0, 0, WIDE, tall);
    if (link.kind === 'video') {
      ctx.fillStyle = '#0F0F0A'; ctx.beginPath(); ctx.roundRect(WIDE / 2 - 22, tall / 2 - 16, 44, 32, 4); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(WIDE / 2 - 6, tall / 2 - 8); ctx.lineTo(WIDE / 2 + 8, tall / 2); ctx.lineTo(WIDE / 2 - 6, tall / 2 + 8); ctx.fill();
    }
  }
  ctx.textBaseline = 'middle';
  let y = tall + PAD;
  ctx.fillStyle = ink; ctx.font = bold;
  for (const l of title) { ctx.fillText(l, PAD, y + 10); y += 20; }
  ctx.fillStyle = tint ? ink : look.mute; ctx.font = small;
  ctx.fillText(fit(ctx, `${link.site || ''}${link.site ? ' · ' : ''}${date}`, WIDE - PAD * 2, 1)[0], PAD, y + 16);
  return { canvas, height };
}

/** { canvas, height }: the card `WIDE` wide, drawn `scale` times that for sharpness. look: { back, ink, mute, mono, head }. */
export function drawCard(note, date, look, scale, picture) {
  if (note.link) return drawLink(note, date, look, scale, picture);
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
  const fonts = { body: `400 14px ${look.mono}`, bold: `700 14px ${look.mono}`, head: `400 20px ${look.head}`, date: `400 12px ${look.mono}` };
  const all = lines(ctx, note.text.slice(0, 900), fonts, WIDE - PAD * 2);
  const tall = l => (l.space ? 8 : l.size === 'head' ? 24 : 20);
  let height = 0, shown = 0;
  while (shown < all.length && height + tall(all[shown]) <= TALL) height += tall(all[shown++]);
  const more = shown < all.length;
  height += PAD * 2 + 24 + (more ? 20 : 0);
  canvas.width = Math.round(WIDE * scale); canvas.height = Math.round(height * scale);
  ctx.scale(scale, scale);
  const tint = isColour(note.color) ? note.color : '', ink = tint ? inkOn(tint) : look.ink;
  ctx.fillStyle = tint || look.back; ctx.beginPath(); ctx.roundRect(0, 0, WIDE, height, 4); ctx.fill();
  ctx.textBaseline = 'middle';
  let y = PAD;
  for (const l of all.slice(0, shown)) {
    if (!l.space) {
      let x = PAD + l.indent;
      ctx.fillStyle = ink;
      if (l.mark) { ctx.font = fonts.body; ctx.fillText(l.mark, PAD, y + 10); }
      for (const r of l.runs) {
        ctx.font = l.size === 'head' ? fonts.head : r.bold ? fonts.bold : fonts.body;
        ctx.fillText(r.text, x, y + tall(l) / 2); x += ctx.measureText(r.text).width;
      }
    }
    y += tall(l);
  }
  ctx.fillStyle = tint ? ink : look.mute;
  if (tint) ctx.globalAlpha = 0.75;
  if (more) { ctx.font = fonts.body; ctx.fillText('…', PAD, y + 10); }
  ctx.font = fonts.date; ctx.fillText(date, PAD, height - PAD - 6);
  return { canvas, height };
}
