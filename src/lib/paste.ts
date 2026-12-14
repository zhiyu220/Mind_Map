// 貼上整理好的: the app doesn't talk to any AI. You ask your own chat app (e.g. the free GPT) to tidy up
// what you said, in the shape below, and paste the whole thing back; it's sorted into the pages here, on the phone.
import type { Weather } from '../types';
import { TOPICS, WEATHER_NAME } from '../types';
import { ALL_MOODS } from './moods';

/** The headings the pasted text is split by, in the order they're asked for. */
const FIELDS = {
  weather: ['天氣', '心裡的天氣', '今天的天氣', '那天的天氣'],
  moods: ['心情', '情緒', '感覺', '感受'],
  topics: ['談了什麼', '今天談了什麼', '那天談了什麼', '主題', '話題'],
  quote: ['印象最深的一句話', '印象最深的一句', '那句話', '一句話'],
  notes: ['筆記', '還想寫的', '其他', '內容', '重點', '摘要', '整理'],
  takeHome: ['想帶回家的一句', '今天想帶回家的一句', '帶回家的一句', '帶走的一句'],
  leave: ['先留在諮商室的', '今天先留在諮商室的', '留在諮商室的', '留下的一句']
} as const;

/** What to copy to the chat app, so it answers in a shape this can read. */
export function pastePrompt(customTopics: string[] = []): string {
  const topics = [...TOPICS, ...customTopics].join('、');
  return [
    '請幫我把剛剛聊的諮商內容，照下面的格式整理。',
    '每個標題照抄、放在一行的開頭，內容寫在標題後面或下一行；沒有的就空著，不要加別的標題，也不要用表格。',
    '',
    `【天氣】從「${Object.values(WEATHER_NAME).join('、')}」選一個，代表我心裡的天氣`,
    '【心情】幾個詞，用頓號分開，例如：焦慮、疲累、被理解',
    `【談了什麼】幾個主題，用頓號分開，可以從這些選：${topics}，也可以自己寫短短的詞`,
    '【印象最深的一句話】一句，最好是原話',
    '【筆記】其他想記下來的，用我的口吻，一句一行',
    '【想帶回家的一句】',
    '【先留在諮商室的】'
  ].join('\n');
}

export interface Pasted {
  weather?: Weather;
  /** the words found in the mood wheel */
  moods: string[];
  /** mood words that aren't in the wheel: left for you to pick */
  otherMoods: string[];
  topics: string[];
  quote?: string;
  notes?: string;
  takeHome?: string;
  leave?: string;
}

/** What a chat app says around the answer (「好的，幫你整理成這樣：」「希望對你有幫助」): not yours, so left out. */
const CHATTER = /^(好的|好，|當然|沒問題|以下是|以下為|幫你整理|這是.{0,8}整理|希望(這|對你)|如果(你)?(還)?(需要|想要?)(調整|修改|補充|改|再)|有需要的話)/;

const EMPTY = /^[（(]?(無|沒有|空|空白|略|n\/?a|none|-|—)[）)]?[。.]?$/i;

/** Takes the markdown a chat app likes to add off a line. */
const bare = (line: string) => line.replace(/^\s*(?:#{1,6}\s*|>\s*|[-*•・]\s+|\d+[.、)]\s*)*/, '').replace(/\*\*|__/g, '').trim();

type Table<F extends string> = Record<F, readonly string[]>;

const fieldIn = <F extends string>(table: Table<F>, label: string): F | undefined => {
  const l = label.replace(/\s/g, '');
  return (Object.keys(table) as F[]).find(f => table[f].includes(l));
};

/** A heading at the start of a line: 【心情】…, [心情]…, or 心情：… (the last only for a known heading). */
function headingIn<F extends string>(table: Table<F>, line: string): { label: string; field?: F; rest: string } | null {
  const b = bare(line);
  const m = b.match(/^【([^】]{1,16})】\s*[:：]?\s*(.*)$/) || b.match(/^\[([^\]]{1,16})\]\s*[:：]?\s*(.*)$/);
  if (m) return { label: m[1].trim(), field: fieldIn(table, m[1]), rest: m[2] };
  const c = b.match(/^([^:：]{1,10})[:：]\s*(.*)$/);
  if (c && fieldIn(table, c[1])) return { label: c[1].trim(), field: fieldIn(table, c[1]), rest: c[2] };
  return null;
}
const heading = (line: string) => headingIn(FIELDS, line);

/**
 * Cuts pasted text at its headings: what's under each known heading, and the rest (no heading, or one this
 * doesn't know) kept as it was, so nothing pasted is lost. Empty answers (「無」「（空白）」) come back as ''.
 */
function splitIn<F extends string>(table: Table<F>, text: string): { get: (f: F) => string; rest: string } {
  const parts: Partial<Record<F, string[]>> = {};
  const extra: string[] = [];
  let cur: F | null = null;
  for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
    if (CHATTER.test(bare(line))) continue;
    const h = headingIn(table, line);
    if (h) {
      cur = h.field ?? null;
      if (h.field) (parts[h.field] ??= []).push(h.rest);
      else extra.push(`${h.label}：${h.rest}`.replace(/：$/, ''));
      continue;
    }
    if (cur) parts[cur]!.push(line);
    else extra.push(line);
  }
  const get = (f: F) => {
    const v = clean((parts[f] ?? []).join('\n'));
    return EMPTY.test(v) ? '' : v;
  };
  return { get, rest: clean(extra.join('\n')) };
}

/** Mood words: the ones in the wheel, and the ones that aren't (left for you to pick). */
function moodsIn(text: string): { moods: string[]; otherMoods: string[] } {
  const out = { moods: [] as string[], otherMoods: [] as string[] };
  for (const word of words(text)) {
    const m = moodOf(word);
    if (m) {
      if (!out.moods.includes(m)) out.moods.push(m);
    } else if (!out.otherMoods.includes(word)) out.otherMoods.push(word);
  }
  return out;
}

const clean = (text: string) =>
  text
    .split('\n')
    .map(l => l.replace(/\*\*|__/g, '').trimEnd())
    .join('\n')
    .replace(/^\n+|\n+$/g, '')
    .trim();

const unquote = (s: string) => s.replace(/^[「『“"]+|[」』”"]+$/g, '').trim();
const words = (s: string) => s.split(/[、,，/;；\n]+|\s{2,}/).map(w => bare(w).replace(/[。.]$/, '').trim()).filter(Boolean);

export function weatherOf(text: string): Weather | undefined {
  const t = text.replace(/\s/g, '');
  if (!t) return undefined;
  if (/雷/.test(t)) return 'storm';
  if (/雨/.test(t)) return 'rain';
  if (/有點雲|多雲|晴時|局部/.test(t)) return 'partly';
  if (/陰|雲|霧/.test(t)) return 'cloud';
  if (/晴|太陽|陽光|sun/i.test(t)) return 'sun';
  return undefined;
}

/** A mood word: one in the wheel, or the longest wheel word inside it (「有點焦慮」 is 焦慮). */
function moodOf(word: string): string | undefined {
  if (ALL_MOODS.includes(word)) return word;
  return ALL_MOODS.filter(m => word.includes(m)).sort((a, b) => b.length - a.length)[0];
}

const norm = (s: string) => s.replace(/[/／、\s]/g, '');

/**
 * Splits pasted text by its headings. Whatever has no heading (or one this doesn't know) goes to the notes,
 * so nothing pasted is lost.
 */
export function parsePasted(text: string, customTopics: string[] = []): Pasted {
  const { get, rest } = splitIn(FIELDS, text);
  const out: Pasted = { ...moodsIn(get('moods')), topics: [] };
  const notes: string[] = [];
  out.weather = weatherOf(get('weather'));

  const t = get('topics');
  if (t) {
    const options = [...TOPICS, ...customTopics];
    const tokens = words(t);
    const prose = tokens.some(x => x.length > 12);
    const add = (x: string) => { if (!out.topics.includes(x)) out.topics.push(x); };
    if (prose) {
      // a few sentences instead of a few words: pick out the topics in it, and keep the sentences
      for (const o of options) if (o.split(/[/／]/).some(p => p.length > 1 && t.includes(p))) add(o);
      notes.push(`談了什麼：${t}`);
    } else {
      for (const x of tokens) {
        const o = options.find(o => norm(o) === norm(x)) ?? options.find(o => o.split(/[/／]/).some(p => p.length > 1 && (x.includes(p) || p.includes(x))));
        add(o ?? x);
      }
    }
  }

  const quote = unquote(get('quote').split('\n').map(unquote).filter(Boolean).join(' '));
  if (quote) out.quote = quote;
  const n = get('notes');
  if (n) notes.unshift(n);
  if (rest) notes.push(rest);
  if (notes.length) out.notes = notes.join('\n\n');
  const take = unquote(get('takeHome').replace(/\n/g, ' '));
  if (take) out.takeHome = take;
  const leave = unquote(get('leave').replace(/\n/g, ' '));
  if (leave) out.leave = leave;
  return out;
}

/** 路上的一天: the headings of a diary page, in the order they're asked for. */
const DAY_FIELDS = {
  weather: ['天氣', '心裡的天氣', '今天的天氣', '那天的天氣'],
  moods: ['心情', '情緒', '今天的心情'],
  happened: ['今天發生了什麼', '發生了什麼', '發生的事', '今天發生的事', '那天發生了什麼'],
  felt: ['心裡的感覺', '感覺', '感受', '心裡的感受', '心情感受'],
  text: ['其他想寫的', '其他', '還想寫的', '筆記', '內容', '重點', '摘要', '整理']
} as const;

/** What to copy to the chat app for a day on the road, so it answers in the shape of a diary page. */
export function dayPastePrompt(): string {
  return [
    '請幫我把剛剛說的今天的事，照下面的格式整理成一篇日記。',
    '每個標題照抄、放在一行的開頭，內容寫在標題後面或下一行；沒有的就空著，不要加別的標題，也不要用表格。',
    '',
    `【天氣】從「${Object.values(WEATHER_NAME).join('、')}」選一個，代表我今天心裡的天氣`,
    '【心情】幾個詞，用頓號分開，例如：焦慮、疲累、被理解',
    '【今天發生了什麼】用我的口吻，照發生的順序寫',
    '【心裡的感覺】用我的口吻，寫我當時和現在的感覺',
    '【其他想寫的】其他想記下來的，一句一行'
  ].join('\n');
}

export interface DayPasted {
  weather?: Weather;
  moods: string[];
  otherMoods: string[];
  happened?: string;
  felt?: string;
  text?: string;
}

/** Splits a pasted diary page by its headings; what has no heading goes to 其他想寫的. */
export function parseDayPasted(text: string): DayPasted {
  const { get, rest } = splitIn(DAY_FIELDS, text);
  const out: DayPasted = { weather: weatherOf(get('weather')), ...moodsIn(get('moods')) };
  if (!out.weather) delete out.weather;
  const happened = get('happened');
  if (happened) out.happened = happened;
  const felt = get('felt');
  if (felt) out.felt = felt;
  const other = [get('text'), rest].filter(Boolean).join('\n\n');
  if (other) out.text = other;
  return out;
}

/** True when the paste had nothing this could place. */
export const pastedNothing = (p: Pasted | DayPasted) =>
  'topics' in p ? sessionNothing(p) : !p.weather && !p.moods.length && !p.otherMoods.length && !p.happened && !p.felt && !p.text;
const sessionNothing = (p: Pasted) => !p.weather && !p.moods.length && !p.otherMoods.length && !p.topics.length && !p.quote && !p.notes && !p.takeHome && !p.leave;

/**
 * 點一句: what's already written, cut into sentences to tap one as 印象最深的一句話.
 * Each sentence once, in the order written; headings, list marks and quote marks taken off.
 */
export function sentencesOf(...texts: (string | undefined)[]): string[] {
  const out: string[] = [];
  for (const text of texts) {
    if (!text) continue;
    for (const line of text.split('\n')) {
      const h = heading(line);
      const body = bare(h ? h.rest : line);
      for (const piece of body.split(/(?<=[。！？!?；;…])\s*/)) {
        const s = unquote(piece.trim()).replace(/^[，,、]+/, '').trim();
        if ([...s].length < 2 || [...s].length > 120 || out.includes(s)) continue;
        out.push(s);
      }
    }
  }
  return out;
}
