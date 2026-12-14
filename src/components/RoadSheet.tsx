import { useEffect, useRef, useState } from 'react';
import type { DayFields, Practice, RoadNote, Song } from '../types';
import { WEATHER_NAME } from '../types';
import { long, short, todayKey, weekday } from '../lib/dates';
import { deleteNote, getDay, saveDay } from '../lib/store';
import { focusInPlace } from '../lib/viewport';
import { WeatherIcon, WeatherPicker } from './Weather';
import { useToast } from './Toast';
import SongPicker, { SongChip } from './SongPicker';
import Practices from './Practices';
import MoodPicker from './MoodPicker';
import { PackPicker, packable } from './Pack';
import PasteIn from './PasteIn';
import type { DayPasted } from '../lib/paste';

/** Fills the open page with what was pasted. */
type Fill = (p: DayPasted) => void;

interface Props {
  title: string;
  after: string | null;
  notes: RoadNote[];
  /** only the stretch you're walking now takes new pages */
  writable: boolean;
  /** opened to write today: start in the page, and close quietly once it's saved */
  quick?: boolean;
  /** start with a page open (but no keyboard yet); otherwise it opens with 寫今天, so looking doesn't bring up the keyboard */
  write?: boolean;
  practices: Practice[];
  onPlay: (s: Song) => void;
  /** opens 想帶去說, the backpack */
  onPack?: () => void;
  onClose: () => void;
}

/** The parts of a day's page, in the order they're written and shown. */
const PARTS = [
  ['happened', '今天發生了什麼'],
  ['felt', '心裡的感覺'],
  ['text', '其他想寫的']
] as const;

/** The first words of a day's page, for the list. */
const preview = (n: RoadNote) => PARTS.map(([k]) => n[k]?.trim()).find(Boolean) ?? (n.weather ? `只記了天氣：${WEATHER_NAME[n.weather]}` : '');

/**
 * The dashed dot: the days between two sessions, one diary page a day. It reads like a diary:
 * a list of days strung on a dashed line, newest first; one day opens as its own page.
 */
export default function RoadSheet({ title, after, notes, writable, quick, write, practices, onPlay, onPack, onClose }: Props) {
  const say = useToast();
  const body = useRef<HTMLDivElement>(null);
  const [confirm, setConfirm] = useState(false);
  const [menu, setMenu] = useState(false);
  // the page open for writing: a day (today, or one being changed), or none while just looking
  const [open, setOpen] = useState<{ date: string; fixed: boolean; focus: boolean } | null>(
    quick || write ? { date: todayKey(), fixed: false, focus: !!quick } : null
  );
  // the day being read, by its date
  const [reading, setReading] = useState<string | null>(null);
  // 貼上整理好的: the page being written stays open underneath (hidden), so nothing typed is lost
  const [pasting, setPasting] = useState<{ fill: Fill } | null>(null);
  const paste = (fill: Fill) => setPasting({ fill });
  const pasteIn = pasting && (
    <PasteIn kind="day" onApply={p => { pasting.fill(p); setPasting(null); }} onCancel={() => setPasting(null)} />
  );
  const hide = pasting ? { display: 'none' } : undefined;
  // newest first, like turning back through a diary
  const days = [...notes].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  const today = days.find(n => n.date === todayKey());
  const at = reading ? days.findIndex(n => n.date === reading) : -1;
  const page = at >= 0 ? days[at] : undefined;

  useEffect(() => {
    body.current?.scrollTo?.(0, 0);
    setMenu(false);
    setConfirm(false);
  }, [reading]);

  const saved = (landed: string | null, date: string) => {
    // written for today from 記下今天: back to the road, with no count and no comfort, just a quiet end
    if (quick && landed === after) {
      onClose();
      return say('先放在這裡');
    }
    say(landed === after ? '記下來了' : `記在 ${short(date)} 那段路上了`);
    setOpen(write ? { date: todayKey(), fixed: false, focus: false } : null);
  };

  const remove = async (n: RoadNote) => {
    await deleteNote(n.id);
    setReading(null);
  };

  const packButton = onPack && (
    <button className="round-btn" type="button" aria-label="想帶去說的背包" onClick={onPack}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9h12v10a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2z" /><path d="M9 9V7a3 3 0 0 1 6 0v2" /></svg>
    </button>
  );

  // one day, as its own page
  if (page) {
    const older = days[at + 1];
    const newer = days[at - 1];
    const editing = open?.fixed && open.date === page.date;
    const shown = PARTS.filter(([k]) => page[k]?.trim());
    return (
      <section className="sheet" role="dialog" aria-label="路上">
        <div className="sheet-head">
          <button className="round-btn" type="button" aria-label="回到這段路上" onClick={() => { setReading(null); setOpen(null); setPasting(null); }}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
          </button>
          {!editing && !pasting && (
            <div className="menu-wrap">
              <button className="round-btn" type="button" aria-label="更多" aria-expanded={menu} onClick={() => setMenu(m => !m)}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="12" r="1.2" /><circle cx="12" cy="12" r="1.2" /><circle cx="18" cy="12" r="1.2" /></svg>
              </button>
              {menu && (
                <div className="menu" role="menu">
                  <button type="button" role="menuitem" onClick={() => { setMenu(false); setOpen({ date: page.date, fixed: true, focus: false }); }}>修改</button>
                  <button type="button" role="menuitem" onClick={() => { setMenu(false); setConfirm(true); }}>刪除</button>
                </div>
              )}
            </div>
          )}
        </div>
        <div className="sheet-body" ref={body} style={hide}>
          <PackPicker root={body} />
          {editing ? (
            <DayEditor key={page.id} date={page.date} fixed focus={false} onSaved={saved} onCancel={() => setOpen(null)} onPaste={paste} />
          ) : (
            <article className="diary-page">
              <header>
                <span className="dp-day">{Number(page.date.slice(8))}</span>
                <span className="dp-when"><span>{Number(page.date.slice(5, 7))}月</span><span>{weekday(page.date)}</span></span>
                {page.weather && <WeatherIcon w={page.weather} className="dp-w" />}
              </header>
              {page.moods && page.moods.length > 0 && <div className="chips static">{page.moods.map(m => <span key={m} className="chip">{m}</span>)}</div>}
              {(shown.length > 0 || page.song) && <hr />}
              {shown.map(([k, label]) => (
                <div className="dp-part" key={k}>
                  {/* a page from before the diary had parts is just its words */}
                  {!(k === 'text' && shown.length === 1) && <div className="label">{label}</div>}
                  <p className="notes" {...packable('diary', page.date, k, page.moods)}>{page[k]}</p>
                </div>
              ))}
              {!shown.length && page.weather && <p className="tiny">只記了天氣：{WEATHER_NAME[page.weather]}</p>}
              {page.song && <SongChip song={page.song} onPlay={() => onPlay(page.song!)} />}
              {confirm && (
                <div className="confirm">
                  要刪掉 {short(page.date)} 這一篇嗎？
                  <button type="button" onClick={() => remove(page)}>刪掉</button>
                  <button type="button" onClick={() => setConfirm(false)}>不要</button>
                </div>
              )}
            </article>
          )}
          {!editing && (
            <nav className="dp-turn" aria-label="翻頁">
              {older ? <button className="ghost" type="button" onClick={() => setReading(older.date)}>‹ {short(older.date)}</button> : <span />}
              {newer ? <button className="ghost" type="button" onClick={() => setReading(newer.date)}>{short(newer.date)} ›</button> : <span />}
            </nav>
          )}
        </div>
        {pasteIn}
      </section>
    );
  }

  return (
    <section className="sheet" role="dialog" aria-label="路上">
      <div className="sheet-head">
        <button className="ghost" type="button" onClick={onClose}>關閉</button>
        {!pasting && packButton}
      </div>
      <div className="sheet-body" ref={body} style={hide}>
        <PackPicker root={body} />
        <h2 className="q">{title}</h2>
        {writable && open && !open.fixed && (
          <>
            <p className="sub">一天一篇，兩次諮商之間的日記。每一格都可以空著。以前的日子也能補寫，選那天的日期，就會放到那段路上。</p>
            <DayEditor date={open.date} focus={open.focus} onSaved={saved} onCancel={quick || write ? undefined : () => setOpen(null)} onPaste={paste} />
          </>
        )}
        {writable && <Practices practices={practices} />}
        {days.length > 0 && (
          <ol className="diary-list">
            {days.map(n => (
              <li key={n.id}>
                <button type="button" className="diary-row" onClick={() => { setOpen(null); setReading(n.date); }}>
                  <span className="dr-side">
                    <i className={n.weather ? `dr-dot w-${n.weather}` : 'dr-dot'} aria-hidden="true" />
                    <span className="dr-date">{short(n.date)}</span>
                  </span>
                  <span className="dr-card">
                    <span className="dr-text">{preview(n)}</span>
                    {n.moods && n.moods.length > 0 && <span className="dr-moods">{n.moods.join('、')}</span>}
                    <span className="sr-only">{long(n.date)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        )}
        {!days.length && <p className="sub">這段路上還沒有寫東西。</p>}
        {writable && !open && <div className="write-space" aria-hidden="true" />}
      </div>
      {pasteIn}
      {writable && !open && !pasting && (
        <button className="pill write-float" type="button" onClick={() => setOpen({ date: todayKey(), fixed: false, focus: true })}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z" /></svg>
          {today ? '繼續寫今天' : '寫今天'}
        </button>
      )}
    </section>
  );
}

/**
 * A day's page: weather, moods, the three parts and a song. Picking another date opens that day's page
 * (written before, it's there to go on with). fixed: changing a page already on the list, its date stays.
 */
function DayEditor({ date: start, fixed, focus, onSaved, onCancel, onPaste }: { date: string; fixed?: boolean; focus: boolean; onSaved: (landed: string | null, date: string) => void; onCancel?: () => void; onPaste?: (fill: Fill) => void }) {
  const say = useToast();
  const [date, setDate] = useState(start);
  const [d, setD] = useState<Partial<DayFields>>({});
  const [ready, setReady] = useState(false);
  const [moodsOpen, setMoodsOpen] = useState(false);
  const set = (patch: Partial<DayFields>) => setD(cur => ({ ...cur, ...patch }));

  useEffect(() => {
    let on = true;
    setReady(false);
    getDay(date).then(n => {
      if (!on) return;
      setD(n ? { weather: n.weather, moods: n.moods, happened: n.happened, felt: n.felt, text: n.text, song: n.song } : {});
      setReady(true);
    });
    return () => void (on = false);
  }, [date]);

  // 貼上整理好的: what was pasted fills the page; what was already written stays
  const fill: Fill = p => {
    const add = (had: string | undefined, more: string | undefined) => {
      const a = had?.trim() ?? '';
      if (!more || a.includes(more)) return had;
      return a ? `${a}\n\n${more}` : more;
    };
    setD(cur => {
      const moods = [...new Set([...(cur.moods ?? []), ...p.moods])];
      return {
        ...cur,
        weather: p.weather ?? cur.weather,
        moods: moods.length ? moods : undefined,
        happened: add(cur.happened, p.happened),
        felt: add(cur.felt, p.felt),
        text: add(cur.text, p.text)
      };
    });
  };

  const save = async () => {
    const page = { ...d, text: d.text?.trim() ?? '', happened: d.happened?.trim() || undefined, felt: d.felt?.trim() || undefined };
    if (!page.text && !page.happened && !page.felt && !page.weather && !page.moods?.length && !page.song) return say('寫一點、點一個天氣，或選一個心情');
    const { note } = await saveDay(page, date);
    onSaved(note.after, date);
  };

  return (
    <div className="compose diary">
      {!fixed ? (
        <label className="date-row">
          <span>日期</span>
          <input id="road-date" className="field" type="date" max={todayKey()} value={date} onChange={e => setDate(e.target.value || todayKey())} />
        </label>
      ) : (
        <div className="label">{long(date)}</div>
      )}
      {/* already told a chat app about the day: paste what it tidied up, and it's sorted into the parts */}
      {onPaste && <button className="paste-open" type="button" disabled={!ready} onClick={() => onPaste(fill)}>有整理好的？貼上來，自動分好格</button>}
      <div className="label">天氣</div>
      <WeatherPicker small value={d.weather ?? null} onChange={w => set({ weather: w ?? undefined })} />
      <div className="label">心情</div>
      {moodsOpen ? (
        <>
          <MoodPicker value={d.moods ?? []} onChange={moods => set({ moods: moods.length ? moods : undefined })} skip={{ day: date }} />
          <button className="linkish small" type="button" onClick={() => setMoodsOpen(false)}>收起來</button>
        </>
      ) : (
        <div className="chips small">
          {d.moods?.map(m => <span key={m} className="chip picked">{m}</span>)}
          <button className="chip add" type="button" onClick={() => setMoodsOpen(true)}>{d.moods?.length ? '改心情' : '＋ 選心情'}</button>
        </div>
      )}
      {PARTS.map(([k, label], i) => (
        <label key={k} className="part">
          <span className="label">{label}</span>
          <textarea
            id={k === 'happened' ? 'road-text' : `day-${k}`}
            className="field"
            value={d[k] ?? ''}
            onChange={e => set({ [k]: e.target.value })}
            ref={i === 0 && focus ? focusInPlace : undefined}
          />
        </label>
      ))}
      <NoteSong key={date + String(ready)} value={d.song} onChange={song => set({ song })} />
      <div className="compose-row">
        {onCancel ? <button className="ghost" type="button" onClick={onCancel}>{fixed ? '取消' : '先不寫'}</button> : <span />}
        <button className="pill sm" type="button" disabled={!ready} onClick={save}>記下來</button>
      </div>
    </div>
  );
}

/** "♪ 加一首歌" on a day's page: opens the same song picker as a session day. */
function NoteSong({ value, onChange }: { value?: Song; onChange: (s: Song | undefined) => void }) {
  const [open, setOpen] = useState(!!value);
  if (!open) {
    return (
      <button className="linkish" type="button" onClick={() => setOpen(true)}>
        ♪ 加一首歌
      </button>
    );
  }
  return (
    <div className="note-song">
      <SongPicker value={value} onChange={onChange} />
      <button className="linkish small" type="button" onClick={() => (onChange(undefined), setOpen(false))}>
        不加歌了
      </button>
    </div>
  );
}

