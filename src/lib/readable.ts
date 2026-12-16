// 可以直接看的一份: everything written, as a page any phone or computer opens, in the order it happened.
// Unlike the backup it isn't locked, and it can't be restored from: it's for reading, printing, or bringing along.

import { db } from '../db';
import type { PackItem, Practice, RoadNote, Session } from '../types';
import { WEATHER_NAME } from '../types';
import { headerDate, long, toKey } from './dates';

export const READABLE_NAME = 'MindMap-紀錄.html';

export interface Readable {
  sessions: Session[];
  notes: RoadNote[];
  practices: Practice[];
  pack: PackItem[];
  /** when it was made, for the line at the top */
  at: Date;
}

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
/** A labelled piece of writing; nothing when it's empty. Line breaks stay as written. */
const part = (label: string, text?: string) => (text?.trim() ? `<h4>${esc(label)}</h4><p>${esc(text.trim())}</p>` : '');
const chips = (words?: string[]) => (words?.length ? `<p class="chips">${words.map(w => `<span>${esc(w)}</span>`).join('')}</p>` : '');
const song = (s?: { name: string; artists: string }) => (s ? `<p class="song">♪ ${esc(s.name)} · ${esc(s.artists)}</p>` : '');

function sessionHtml(s: Session) {
  const found = (s.found ?? []).map(f => `<li><small>${esc(long(f.date))}</small> ${esc(f.text)}</li>`).join('');
  return `<article class="session">
<h3>${esc(headerDate(s.date))} · 諮商</h3>
<p class="meta">${esc(WEATHER_NAME[s.weather] ?? '')}${s.done ? '' : ' · 還沒寫完'}</p>
${part('剛走出來，現在的感受', s.raw)}
${s.moods.length ? `<h4>心情</h4>${chips(s.moods)}` : ''}
${s.topics.length ? `<h4>談了什麼</h4>${chips(s.topics)}` : ''}
${part('印象最深的一句話', s.quote)}
${part('還想寫的', s.notes)}
${song(s.song)}
${part('帶回家的一句', s.takeHome)}
${part('先留在諮商室的', s.leave)}
${found ? `<h4>後來我發現</h4><ul>${found}</ul>` : ''}
</article>`;
}

function noteHtml(n: RoadNote) {
  return `<article class="day">
<h3>${esc(headerDate(n.date))}</h3>
${n.weather ? `<p class="meta">${esc(WEATHER_NAME[n.weather])}</p>` : ''}
${chips(n.moods)}
${part('今天發生了什麼', n.happened)}
${part('心裡的感覺', n.felt)}
${part(n.happened || n.felt ? '其他想寫的' : '日記', n.text)}
${song(n.song)}
</article>`;
}

/** The whole page. Sessions and diary days are mixed by date, oldest first; a session comes before a diary page on the same day. */
export function readableHtml({ sessions, notes, practices, pack, at }: Readable): string {
  const days = [
    ...sessions.map(s => ({ date: s.date, first: 0, by: s.createdAt, html: sessionHtml(s) })),
    ...notes.map(n => ({ date: n.date, first: 1, by: n.createdAt, html: noteHtml(n) }))
  ].sort((a, b) => a.date.localeCompare(b.date) || a.first - b.first || a.by - b.by);
  const trying = practices.filter(p => !p.archived);
  const inPack = pack.filter(p => !p.brought).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);
  const [from, to] = [days[0]?.date, days[days.length - 1]?.date];
  /** 2026年9月5日 */
  const full = (key: string) => `${key.slice(0, 4)}年${long(key)}`;
  const range = from ? `${full(from)}${to !== from ? ` 到 ${full(to)}` : ''}` : '';

  return `<!DOCTYPE html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Mind Map 的紀錄</title>
<style>
body { font-family: -apple-system, "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif; max-width: 40em; margin: 0 auto; padding: 1.5em 1.2em 4em; line-height: 1.7; color: #33302c; background: #fbf8f3; }
h1 { font-size: 1.5em; margin: 0; }
h2 { font-size: 1.15em; margin: 2.2em 0 .6em; padding-bottom: .3em; border-bottom: 1px solid #e3ddd3; }
h3 { font-size: 1.05em; margin: 0 0 .1em; }
h4 { font-size: .8em; color: #8a8178; font-weight: normal; margin: .9em 0 .1em; }
p { margin: 0; white-space: pre-wrap; }
.sub, .meta { color: #8a8178; font-size: .85em; }
article { background: #fff; border-radius: 0 12px 12px 0; padding: 1em 1.1em; margin: 0 0 1em; break-inside: avoid; }
article.session { border-left: 4px solid #7a9bb8; }
article.day { border-left: 4px dashed #c9bfb2; }
.chips span { display: inline-block; font-size: .85em; background: #f1ece4; border-radius: 99px; padding: 0 .7em; margin: .15em .3em .15em 0; }
.song { margin-top: .6em; color: #6b7f6a; font-size: .9em; }
ul { margin: .2em 0 0; padding-left: 1.2em; }
li small { color: #8a8178; }
@media print { body { background: #fff; } article { border: 1px solid #e3ddd3; } }
</style>
</head>
<body>
<h1>Mind Map 的紀錄</h1>
<p class="sub">${esc(long(toKey(at)))} 匯出${range ? ` · ${esc(range)}` : ''} · ${sessions.length} 次諮商、${notes.length} 天日記</p>
<p class="sub">這份沒有上鎖，拿到檔案的人都看得到。要還原到 App 裡，請用備份檔。</p>
${days.length ? days.map((d, i) => (d.date.slice(0, 4) !== days[i - 1]?.date.slice(0, 4) ? `<h2>${d.date.slice(0, 4)} 年</h2>\n` : '') + d.html).join('\n') : '<p class="sub">還沒有紀錄。</p>'}
${trying.length ? `<h2>想練習的事</h2><ul>${trying.map(p => `<li>${esc(p.text)}<small>${p.tries.length ? ` · 試了 ${p.tries.length} 天` : ''}</small></li>`).join('')}</ul>` : ''}
${inPack.length ? `<h2>背包裡想帶去說的</h2><ul>${inPack.map(p => `<li><small>${esc(long(p.date))}</small> ${esc(p.text)}</li>`).join('')}</ul>` : ''}
</body>
</html>
`;
}

/** The page as a file, from what's on this phone now. */
export async function makeReadable(): Promise<File> {
  const html = readableHtml({ sessions: await db.sessions.toArray(), notes: await db.notes.toArray(), practices: await db.practices.toArray(), pack: await db.pack.toArray(), at: new Date() });
  return new File([html], READABLE_NAME, { type: 'text/html' });
}
