export type Weather = 'sun' | 'partly' | 'cloud' | 'rain' | 'storm';

export const WEATHERS: Weather[] = ['sun', 'partly', 'cloud', 'rain', 'storm'];

export const WEATHER_NAME: Record<Weather, string> = {
  sun: '晴朗',
  partly: '有點雲',
  cloud: '陰天',
  rain: '下雨',
  storm: '雷雨'
};

/** The twelve moods the app started with: still in the wheel (src/lib/moods.ts), so old records read as picked. */
export const FIRST_MOODS = ['平靜', '輕鬆', '感謝', '有希望', '疲累', '焦慮', '難過', '生氣', '委屈', '困惑', '空空的', '說不出來'];
export const TOPICS = ['家庭', '感情', '朋友', '工作／學業', '自己', '身體／睡眠', '過去的事'];

export interface Song {
  id: string; // Spotify track id
  name: string;
  artists: string;
  image?: string;
}

/** A session day: one solid dot on the path. */
export interface Session {
  id: string;
  date: string; // YYYY-MM-DD, local
  weather: Weather;
  moods: string[];
  topics: string[];
  quote: string;
  notes: string;
  song?: Song;
  /** 剛走出來的感受: written right after, as it was, before thinking it over */
  raw?: string;
  /** 今天想帶回家的一句 */
  takeHome?: string;
  /** 今天先留在諮商室的; it stays there unless bringLeave says to take it to the next one */
  leave?: string;
  bringLeave?: boolean;
  /** 後來我發現: sentences added days later, after thinking it over */
  found?: Found[];
  /** false when saved early with "先存起來" */
  done: boolean;
  createdAt: number;
  updatedAt: number;
}

/** One 「後來我發現……」 sentence on a session, with the day it was written. */
export interface Found {
  id: string;
  text: string;
  date: string; // YYYY-MM-DD
  createdAt: number;
}

/**
 * A day on the road between two sessions (the dashed dot): one diary page a day.
 * Before 2.2 there could be several notes a day, each with a star; they're merged into one page (store.ts).
 */
export interface RoadNote {
  id: string;
  /** the session this note comes after; null = before the first session */
  after: string | null;
  date: string; // YYYY-MM-DD
  weather?: Weather;
  moods?: string[];
  /** 今天發生了什麼 */
  happened?: string;
  /** 心裡的感覺 */
  felt?: string;
  /** 其他想寫的 (and everything written before the diary had sections) */
  text: string;
  /** 想帶去說, from before 2.2; no longer used */
  star?: boolean;
  song?: Song;
  createdAt: number;
  /** when the page was last written on; pages from before 2.2.0 have none */
  updatedAt?: number;
}

/** The parts of a day's page you write. */
export type DayFields = Pick<RoadNote, 'weather' | 'moods' | 'happened' | 'felt' | 'text' | 'song'>;

/** Everything written on a day's page, in order, for lists and look-backs. */
export const dayWords = (n: RoadNote) => [n.happened, n.felt, n.text].map(t => t?.trim()).filter(Boolean).join('\n');

/** 想練習的事: a small thing to try between sessions. No checkbox, just a mark each day you tried. */
export interface Practice {
  id: string;
  text: string;
  /** YYYY-MM-DD of each day you tried it, oldest first */
  tries: string[];
  /** put away for now; kept so it can come back */
  archived?: boolean;
  createdAt: number;
}

/**
 * 想帶去說: a sentence in the backpack, to bring to the next session.
 * Picked out of a diary page or a 後來我發現, or written in the backpack itself.
 */
export interface PackItem {
  id: string;
  text: string;
  from: 'diary' | 'found' | 'own';
  /** the day it was written (the diary page's, or the 後來我發現's) */
  date: string;
  /** which part of the diary page it came from */
  part?: 'happened' | 'felt' | 'text';
  /** the group it sits in: a mood family's name (lib/moods.ts), 'lamp', or none yet */
  group?: string;
  /** its place when the backpack is arranged by hand (自己排), from 0; none: after those, in the order they went in */
  order?: number;
  /** ticked in 去說說話之前, to bring this time */
  chosen?: boolean;
  /** the session day it was brought to: then it's put away, out of the backpack */
  brought?: string;
  createdAt: number;
  updatedAt?: number;
}

export interface Settings {
  nextSession?: string; // YYYY-MM-DD
  customTopics: string[];
  pinHash?: string;
  /** id of this phone's Face ID key (WebAuthn); never goes into a backup */
  faceId?: string;
  spotifyClientId?: string;
  /** keep a private 「Mind Map」 playlist of every session's song; off unless turned on (Spotify can see it) */
  spotifyPlaylist?: boolean;
  /** night sky after dark ('time', the default), with the phone's dark mode, or always day */
  sky?: 'time' | 'phone' | 'day';
  /** the season's picture: follows the calendar ('auto', the default) or stays on one season */
  season?: 'auto' | 'spring' | 'summer' | 'autumn' | 'winter';
  /** 先休息一陣子: sessions are paused, so the home screen counts no days */
  resting?: boolean;
  /** 字體大小: steps from the usual size, -3 (smallest) to 1 (bigger), 0 by default; the road's date labels stay as they are */
  fontStep?: number;
  /** the walker on the road */
  walker?: 'girl' | 'boy';
  /** 時間鎖: opens only from `from` to `to` (HH:MM; 00:00 as the end is midnight), except on session days */
  timeLock?: { on: boolean; from: string; to: string };
  /** 把這段路交給自己保管: how many sessions there were when it last asked (keep.ts) */
  keepAsked?: number;
  /** how the backpack is arranged: by mood (the default), by time, or by hand; 去說說話之前 follows it too */
  packOrder?: 'mood' | 'time' | 'own';
}
