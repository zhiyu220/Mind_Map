import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, DEFAULT_SETTINGS, getSettings, saveSettings } from './db';
import type { Session, Song } from './types';
import { DEFS, SEASON_FX, SKY } from './drawings';
import { countdown, daysBetween, guessNext, headerDate, long, short, todayKey, upcoming, weekday } from './lib/dates';
import { homeLines, lineOfTheDay } from './lib/lines';
import { followSky } from './lib/sky';
import { addSession, byDate, deleteNote, packNow, saveDay, tidyRoad, updateSession } from './lib/store';
import { getLockbox } from './lib/lockbox';
import { closedNow } from './lib/timelock';
import { TimeClosed, TimeLockSheet } from './components/TimeLock';
import { playlistUris, quietPlaylist, syncPlaylist } from './lib/spotify';
import Landscape from './components/Landscape';
import SessionFlow, { emptyDraft, type Draft } from './components/SessionFlow';
import { clearDraft, loadDraft, moveOldDraft } from './lib/draft';
import RoadSheet from './components/RoadSheet';
import { Book, Detail, type BookTab } from './components/Book';
import { SongPlayer } from './components/SongPicker';
import { WeatherPicker } from './components/Weather';
import Settings, { NextSessionField } from './components/Settings';
import Lock from './components/Lock';
import Prep from './components/Prep';
import { JarSheet, LampSheet } from './components/Lamp';
import { ToastProvider, useToast } from './components/Toast';
import { PackSheet, ShowSheet } from './components/Pack';
import { KeepSheet } from './components/Keep';
import { keepDue } from './lib/keep';

type View =
  | { kind: 'ask' }
  // draft: what was half written for today, picked up where it was left
  | { kind: 'flow'; edit?: Session; past?: boolean; draft?: Draft }
  // quick: opened to write one thing; the sheet closes once it's saved. write: starts with the text box open
  | { kind: 'road'; after: string | null; quick?: boolean; write?: boolean }
  // after recording today: "下次是 10/28（週二）嗎？"
  | { kind: 'askNext'; date: string; done: boolean; keep?: number }
  // 把這段路交給自己保管, every few sessions (keep.ts); count is how many sessions there are now
  | { kind: 'keep'; count: number; saved?: string }
  // the lamp (write down what just made sense) and the jar at the start (where those are kept)
  | { kind: 'lamp' }
  | { kind: 'jar' }
  | { kind: 'book' }
  | { kind: 'detail'; id: string }
  | { kind: 'settings' }
  | { kind: 'next' }
  | { kind: 'prep' }
  // 想帶去說: the backpack, and the ticked sentences shown large to the therapist
  | { kind: 'pack'; back: View | null }
  | { kind: 'show'; lines: string[] }
  | { kind: 'song'; song: Song; back: View | null };

const RELOCK_AFTER = 60_000;

export default function App() {
  return (
    <ToastProvider>
      <div dangerouslySetInnerHTML={{ __html: DEFS }} />
      <Gate />
    </ToastProvider>
  );
}

/**
 * The lock in front of everything. With a PIN set, nothing is read until it's entered: that's when
 * the key that opens the records is there. Locking again later keeps what's open underneath.
 */
function Gate() {
  const say = useToast();
  const settings = useLiveQuery(getSettings, []);
  const box = useLiveQuery(getLockbox, []);
  const [unlocked, setUnlocked] = useState(false);
  const [opened, setOpened] = useState(false);
  // 時間鎖: checked on opening and on coming back, never while you're in the middle of something
  const [closed, setClosed] = useState<boolean | null>(null);
  const [adjusting, setAdjusting] = useState(false);
  const latest = useRef(settings);
  latest.current = settings;
  const check = useCallback(() => {
    if (latest.current) closedNow(latest.current).then(setClosed, () => setClosed(false));
  }, []);
  const locked = !!box || !!settings?.pinHash;
  const ready = settings !== undefined && box !== undefined && (!locked || unlocked);

  // lock again after the app has been in the background for a while
  useEffect(() => {
    let hiddenAt = 0;
    const onVis = () => {
      if (document.hidden) hiddenAt = Date.now();
      else {
        if (hiddenAt && Date.now() - hiddenAt > RELOCK_AFTER) setUnlocked(false);
        check();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [check]);

  useEffect(() => {
    if (settings !== undefined && closed === null) check();
  }, [settings, closed, check]);

  // with no lock set, stay open (setting a PIN now locks from the next time on)
  useEffect(() => {
    if (settings !== undefined && box !== undefined && !locked) setUnlocked(true);
  }, [settings, box, locked]);

  useEffect(() => {
    if (!ready) return;
    setOpened(true);
    // mend road notes an earlier version left on the wrong stretch (it changes nothing when all is in order)
    tidyRoad().catch(() => {});
    // a half-written session from before 2.2.0 sat in localStorage in plain text: into the database, sealed
    moveOldDraft().catch(() => {});
  }, [ready]);

  if (settings === undefined || box === undefined || closed === null) return <div className="page" />;
  const lock = !ready && (
    <Lock
      digits={box?.digits ?? 4}
      face={box ? !!box.face : !!settings.faceId}
      onUnlock={how => {
        setUnlocked(true);
        if (how === 'faceAgain') say('紀錄加密好了。Face ID 要到設定裡再開一次');
      }}
    />
  );
  // closed by the time lock: before the PIN. 調整時間鎖 asks for the PIN (if set), then shows only the time lock
  const front = closed
    ? adjusting
      ? lock || (
          <div className="page">
            <TimeLockSheet settings={settings} onDone={() => (setAdjusting(false), check())} />
          </div>
        )
      : <TimeClosed settings={settings} onAdjust={() => setAdjusting(true)} />
    : lock;
  if (!opened) return front || <div className="page" />;
  return (
    <>
      <div hidden={!ready || closed}>
        <Main />
      </div>
      {front}
    </>
  );
}

function Main() {
  const say = useToast();
  const sessions = useLiveQuery(async () => (await db.sessions.toArray()).sort(byDate), []);
  const notes = useLiveQuery(() => db.notes.toArray(), []);
  const practices = useLiveQuery(() => db.practices.toArray(), []);
  const pack = useLiveQuery(packNow, []);
  const loaded = useLiveQuery(getSettings, []);
  const settings = loaded ?? DEFAULT_SETTINGS;
  const [view, setView] = useState<View | null>(null);
  const [lineIdx, setLineIdx] = useState<number | null>(null);
  const [lampLit, setLampLit] = useState(false);
  const [today, setToday] = useState(todayKey);
  // 全部紀錄 remembers which tab and topic you were on while you look at one session
  const [bookTab, setBookTab] = useState<BookTab>('all');
  const [topic, setTopic] = useState<string | null>(null);

  // notice a new day
  useEffect(() => {
    const onVis = () => {
      if (!document.hidden) setToday(todayKey());
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  // night sky after dark, and the meadow's season
  useEffect(() => followSky(settings.sky ?? 'time', settings.season), [settings.sky, settings.season]);

  // 字體大小: <html data-font> scales every text size in styles.css
  useEffect(() => {
    const root = document.documentElement;
    if (settings.fontStep) root.dataset.font = String(settings.fontStep);
    else delete root.dataset.font;
  }, [settings.fontStep]);

  // the 「Mind Map」 playlist follows the road: any added, changed or removed song updates it
  const songKey = useMemo(() => (sessions ? playlistUris(sessions).join(',') : null), [sessions]);
  useEffect(() => {
    if (songKey === null) return;
    // off: still take 諮商 out of the description of a playlist an earlier version made
    if (loaded?.spotifyPlaylist !== true) return void quietPlaylist().catch(() => {});
    const t = setTimeout(() => syncPlaylist(songKey ? songKey.split(',') : []).catch(() => {}), 1500);
    return () => clearTimeout(t);
  }, [songKey, loaded?.spotifyPlaylist]);

  // a next-session date long gone isn't counted down to or shown on the sign
  const next = upcoming(settings.nextSession, today);
  const lines = useMemo(() => homeLines(sessions ?? [], notes ?? [], today, next, settings.resting), [sessions, notes, today, next, settings.resting]);

  if (!sessions || !notes || !practices || !pack || !loaded) return <div className="page" />;

  const current = sessions.length ? sessions[sessions.length - 1].id : null;
  const roadOf = (after: string | null) => notes.filter(n => n.after === after);
  const line = lines[(lineIdx ?? lineOfTheDay(lines, today)) % Math.max(1, lines.length)];
  const close = () => setView(null);
  const play = (song: Song) => setView({ kind: 'song', song, back: view });
  const todaySession = sessions.find(s => s.date === today);
  // the day before a session (and the day itself, until it's recorded): a card to get ready
  const until = next ? daysBetween(today, next) : -1;
  const prepCard = (until === 0 || until === 1) && !todaySession;

  const saveFlow = async (d: Draft & { weather: NonNullable<Draft['weather']> }, done: boolean, edit?: Session, past?: boolean) => {
    const { weather, moods, topics, quote, notes: text, song, date, raw, takeHome, leave, bringLeave } = d;
    const more = { raw: raw?.trim() || undefined, takeHome: takeHome?.trim() || undefined, leave: leave?.trim() || undefined, bringLeave: leave?.trim() ? bringLeave : undefined };
    if (edit) {
      await updateSession(edit.id, { weather, moods, topics, quote, notes: text, song, ...more, date: date ?? edit.date, done: edit.done || done });
      setView({ kind: 'detail', id: edit.id });
      say('改好了');
    } else if (past && date) {
      const s = await addSession({ weather, moods, topics, quote, notes: text, song, ...more }, done, date);
      setLineIdx(null);
      setView({ kind: 'detail', id: s.id });
      say(`補記好了，放在 ${short(date)} 的位置`);
    } else {
      const s = await addSession({ weather, moods, topics, quote, notes: text, song, ...more }, done);
      clearDraft().catch(() => {});
      setLineIdx(null);
      // ask once whether the next one keeps the same gap; nothing is saved unless you say so
      const guess = settings.resting || upcoming(settings.nextSession, today) ? null : guessNext([...sessions, s].sort(byDate).map(x => x.date), today);
      const count = sessions.length + 1;
      const keep = done && keepDue(count, settings.keepAsked) ? count : undefined;
      if (guess) setView({ kind: 'askNext', date: guess, done, keep });
      else if (keep) setView({ kind: 'keep', count: keep, saved: '存好了。' });
      else {
        close();
        say(done ? '存好了' : '先存起來了，想補的時候再點那個點');
      }
    }
  };

  let sheet = null;
  if (view?.kind === 'ask') {
    const wroteToday = roadOf(current).some(n => n.date === today);
    sheet = (
      <>
        <div className="scrim" onClick={close} />
        <div className="ask" role="dialog" aria-label="記下今天">
          <h3>今天有去諮商嗎？</h3>
          {todaySession ? (
            <button className="big" type="button" onClick={() => setView({ kind: 'flow', edit: todaySession })}>
              <svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="13" fill={`var(--w-${todaySession.weather})`} stroke="var(--ink)" strokeWidth="2.5" /></svg>
              <span>今天已經記了一次<small>回去修改或補一點</small></span>
            </button>
          ) : (
            <button className="big" type="button" onClick={async () => setView({ kind: 'flow', draft: (await loadDraft().catch(() => null)) ?? undefined })}>
              <svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="13" fill="var(--w-partly)" stroke="var(--ink)" strokeWidth="2.5" /></svg>
              <span>有，今天去了<small>在路上放一個新的點</small></span>
            </button>
          )}
          <button className="big" type="button" onClick={() => setView({ kind: 'road', after: current, quick: true })}>
            <svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="13" fill="none" stroke="var(--sheet-ink)" strokeWidth="2.5" strokeDasharray="5 5" /></svg>
            <span>沒有，寫今天的日記<small>{wroteToday ? '今天寫過了，可以接著寫' : '兩次諮商之間的事'}</small></span>
          </button>
          {/* one tap: today's weather goes on the road, and 收回 takes it back */}
          <div className="ask-weather">
            <small>或只點一下今天的天氣</small>
            <WeatherPicker small value={null} onChange={async w => {
              if (!w) return;
              const { note, was } = await saveDay({ weather: w });
              close();
              say('記在今天的日記了', () => (was ? db.notes.put(was) : deleteNote(note.id)));
            }} />
          </div>
        </div>
      </>
    );
  } else if (view?.kind === 'askNext') {
    const d = view.date, keep = view.keep;
    // then, every few sessions, 把這段路交給自己保管
    const afterAsk = () => (keep ? setView({ kind: 'keep', count: keep }) : close());
    sheet = (
      <>
        <div className="scrim" onClick={afterAsk} />
        <div className="ask" role="dialog" aria-label="下次諮商">
          <small className="saved-note">{view.done ? '存好了。' : '先存起來了，想補的時候再點那個點。'}</small>
          <h3>下次是 {long(d)}（{weekday(d)}）嗎？</h3>
          <div className="row-buttons even">
            <button className="pill" type="button" onClick={async () => (await saveSettings({ nextSession: d }), afterAsk(), say('記住了'))}>對</button>
            <button className="pill" type="button" onClick={afterAsk}>還不知道</button>
          </div>
        </div>
      </>
    );
  } else if (view?.kind === 'flow') {
    const { edit: e, past } = view;
    sheet = (
      <SessionFlow
        initial={
          e
            ? { weather: e.weather, moods: e.moods, topics: e.topics, quote: e.quote, notes: e.notes, song: e.song, date: e.date, raw: e.raw, takeHome: e.takeHome, leave: e.leave, bringLeave: e.bringLeave }
            : past
              ? emptyDraft()
              : (view.draft ?? emptyDraft())
        }
        mode={e ? 'edit' : past ? 'past' : 'today'}
        takenDates={sessions.map(s => s.date)}
        editId={e?.id}
        customTopics={settings.customTopics}
        onAddTopic={t => saveSettings({ customTopics: [...settings.customTopics, t] })}
        onSave={(d, done) => saveFlow(d, done, e, past)}
        onClose={() => (e ? setView({ kind: 'detail', id: e.id }) : past ? setView({ kind: 'book' }) : (clearDraft().catch(() => {}), close()))}
      />
    );
  } else if (view?.kind === 'road') {
    const i = sessions.findIndex(s => s.id === view.after);
    const title = view.after ? `路上 · ${short(sessions[i].date)} 之後` : sessions.length ? '路上 · 第一次之前' : '路上 · 出發之前';
    sheet = <RoadSheet title={title} after={view.after} notes={roadOf(view.after)} writable={view.after === current} quick={view.quick} write={view.write} practices={practices} onPlay={play} onPack={() => setView({ kind: 'pack', back: view })} onClose={close} />;
  } else if (view?.kind === 'book') {
    sheet = (
      <Book
        sessions={sessions}
        notes={notes}
        tab={bookTab}
        topic={topic}
        onTab={setBookTab}
        onTopic={setTopic}
        onPlay={play}
        onOpen={s => setView({ kind: 'detail', id: s.id })}
        onBackfill={() => setView({ kind: 'flow', past: true })}
        onBackfillRoad={() => setView({ kind: 'road', after: current, write: true })}
        onSettings={() => setView({ kind: 'settings' })}
        onClose={() => (setTopic(null), close())}
      />
    );
  } else if (view?.kind === 'detail') {
    const i = sessions.findIndex(s => s.id === view.id);
    if (i >= 0)
      sheet = (
        <Detail
          session={sessions[i]}
          n={i + 1}
          roadBefore={roadOf(i ? sessions[i - 1].id : null)}
          onEdit={() => setView({ kind: 'flow', edit: sessions[i] })}
          onTopic={t => (setBookTab('all'), setTopic(t), setView({ kind: 'book' }))}
          onClose={() => setView({ kind: 'book' })}
        />
      );
  } else if (view?.kind === 'settings') {
    sheet = <Settings settings={settings} onClose={() => setView({ kind: 'book' })} />;
  } else if (view?.kind === 'song') {
    const { song, back } = view;
    sheet = (
      <>
        <div className="scrim" onClick={() => setView(back)} />
        <div className="ask" role="dialog" aria-label={`聽聽看：${song.name}`}>
          <h3>{song.name}</h3>
          {song.artists && <p className="sub center">{song.artists}</p>}
          <SongPlayer song={song} />
          <button className="ghost" type="button" onClick={() => setView(back)}>關閉</button>
        </div>
      </>
    );
  } else if (view?.kind === 'next') {
    sheet = (
      <>
        <div className="scrim" onClick={close} />
        <div className="ask" role="dialog" aria-label="下次諮商">
          {(() => {
            const c = countdown(today, settings.nextSession);
            // countdown, then the card to get ready, then the date field with its own label right above it
            return c ? (
              <>
                <div className="countdown">
                  <b>{c.big}</b>
                  <span>{c.small}</span>
                </div>
                <button className="big" type="button" onClick={() => setView({ kind: 'prep' })}>
                  <svg viewBox="0 0 40 40" aria-hidden="true"><path d="M8 10h24v22H8z" fill="var(--paper)" stroke="var(--ink)" strokeWidth="2.5" strokeLinejoin="round" /><path d="M13 17h14M13 23h10" stroke="var(--ink)" strokeWidth="2.2" strokeLinecap="round" /></svg>
                  <span>去說說話之前<small>打開背包，勾想帶去說的</small></span>
                </button>
                <small className="change-date">要改日期的話：</small>
              </>
            ) : (
              <h3>下次諮商是哪一天？</h3>
            );
          })()}
          <NextSessionField value={settings.nextSession} onDone={close} />
        </div>
      </>
    );
  } else if (view?.kind === 'lamp') {
    sheet = (
      <LampSheet
        sessions={sessions}
        onClose={close}
        onSaved={() => {
          close();
          setLampLit(true);
          setTimeout(() => setLampLit(false), 1600);
          say('放進罐子了');
        }}
      />
    );
  } else if (view?.kind === 'jar') {
    sheet = <JarSheet sessions={sessions} onPack={() => setView({ kind: 'pack', back: view })} onClose={close} />;
  } else if (view?.kind === 'keep') {
    sheet = <KeepSheet count={view.count} saved={view.saved} onClose={close} />;
  } else if (view?.kind === 'prep') {
    sheet = (
      <Prep
        sessions={sessions}
        road={roadOf(current)}
        practices={practices}
        today={today}
        nextSession={settings.nextSession}
        pack={pack}
        byHand={settings.packOrder === 'own'}
        onOpenRoad={() => setView({ kind: 'road', after: current })}
        onOpenPack={() => setView({ kind: 'pack', back: view })}
        onShow={lines => setView({ kind: 'show', lines })}
        onClose={close}
      />
    );
  } else if (view?.kind === 'pack') {
    const back = view.back;
    sheet = <PackSheet items={pack} todayMoods={notes.find(n => n.date === today)?.moods} arranged={settings.packOrder} onClose={() => setView(back)} />;
  } else if (view?.kind === 'show') {
    sheet = <ShowSheet lines={view.lines} last={sessions[sessions.length - 1]} road={roadOf(current)} onClose={() => setView({ kind: 'prep' })} />;
  }

  return (
    <div className="page">
      {/* hidden and still under a full-page sheet, so typing doesn't compete with the landscape */}
      <div className={`home${sheet && view?.kind !== 'ask' && view?.kind !== 'askNext' && view?.kind !== 'next' && view?.kind !== 'song' && view?.kind !== 'keep' ? ' covered' : ''}`} inert={!!sheet}>
      <div dangerouslySetInnerHTML={{ __html: SKY }} style={{ display: 'contents' }} />
      <Landscape
        sessions={sessions}
        notes={notes}
        nextSession={next}
        onOpenSession={s => setView({ kind: 'detail', id: s.id })}
        onPlay={play}
        onOpenRoad={after => setView({ kind: 'road', after })}
        onNextSign={() => setView({ kind: 'next' })}
        look={settings.walker ?? 'girl'}
        onLamp={() => setView({ kind: 'lamp' })}
        lampLit={lampLit}
        onJar={() => setView({ kind: 'jar' })}
      />
      {/* snow, petals, leaves or fireflies, in front of the land; they let taps through */}
      <div dangerouslySetInnerHTML={{ __html: SEASON_FX }} style={{ display: 'contents' }} />
      <Grain />

      <header className="top">
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="date">{headerDate(today)}</div>
          {line && (
            <button className="line" type="button" aria-label="首頁的話，點一下換一句" onClick={() => setLineIdx((lineIdx ?? lineOfTheDay(lines, today)) + 1)}>
              {line.text.split('|').map((t, i) => (
                <span key={i}>
                  {i > 0 && <br />}
                  {t}
                </span>
              ))}
              {line.small && <small>{line.small}</small>}
            </button>
          )}
          {line?.song && (
            <button className="listen" type="button" onClick={() => play(line.song!)}>♪ 聽聽看</button>
          )}
          {prepCard && (
            <button className="prep-card" type="button" onClick={() => setView({ kind: 'prep' })}>
              <b>{until === 0 ? '今天要去說說話' : '明天要去說說話了'}</b>
              <small>看看上次的話、想帶去說的事 ›</small>
            </button>
          )}
        </div>
        <button className="book" type="button" aria-label="全部紀錄" onClick={() => setView({ kind: 'book' })}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 5c3-1 6-1 8 1 2-2 5-2 8-1v14c-3-1-6-1-8 1-2-2-5-2-8-1z" />
            <path d="M12 6v14" />
          </svg>
        </button>
      </header>

      <div className="bottom">
        <Hint />
        <button className="pill" type="button" onClick={() => setView({ kind: 'ask' })}>記下今天</button>
      </div>
      </div>

      {sheet}
    </div>
  );
}

/** 「滑一滑」 shows when the app opens, then fades: after a few seconds, or as soon as you swipe. */
function Hint() {
  const [gone, setGone] = useState(false);
  useEffect(() => {
    const hide = () => setGone(true);
    const t = setTimeout(hide, 5000);
    window.addEventListener('touchmove', hide, { once: true, passive: true });
    window.addEventListener('wheel', hide, { once: true, passive: true });
    return () => {
      clearTimeout(t);
      window.removeEventListener('touchmove', hide);
      window.removeEventListener('wheel', hide);
    };
  }, []);
  return <div className={`hint${gone ? ' gone' : ''}`} aria-hidden={gone}>滑一滑，看看走過的路</div>;
}

/** Paper grain: a small noise tile drawn once, not a live filter. */
function Grain() {
  const url = useMemo(() => {
    try {
      const c = document.createElement('canvas');
      c.width = c.height = 160;
      const g = c.getContext('2d')!, img = g.createImageData(160, 160);
      for (let i = 0; i < img.data.length; i += 4) {
        const v = Math.random();
        img.data[i] = img.data[i + 1] = 40;
        img.data[i + 2] = 60;
        img.data[i + 3] = v > 0.55 ? (v - 0.55) * 120 : 0;
      }
      g.putImageData(img, 0, 0);
      return c.toDataURL();
    } catch {
      return '';
    }
  }, []);
  return <div className="grain" aria-hidden="true" style={url ? { backgroundImage: `url(${url})` } : undefined} />;
}
