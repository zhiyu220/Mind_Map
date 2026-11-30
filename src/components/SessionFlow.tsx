import { useEffect, useState } from 'react';
import type { Session, Song, Weather } from '../types';
import { TOPICS } from '../types';
import { headerDate, todayKey } from '../lib/dates';
import { saveDraft } from '../lib/draft';
import { WeatherPicker } from './Weather';
import SongPicker from './SongPicker';
import MoodPicker from './MoodPicker';
import PasteIn from './PasteIn';
import { sentencesOf, type Pasted } from '../lib/paste';

export type Draft = Pick<Session, 'moods' | 'topics' | 'quote' | 'notes' | 'raw' | 'takeHome' | 'leave' | 'bringLeave'> & { weather: Weather | null; song?: Song; date?: string };

/** today: a new record for today; past: filling in an earlier session; edit: changing one */
export type FlowMode = 'today' | 'past' | 'edit';

const STEPS = ['weather', 'mood', 'topic', 'quote', 'notes', 'song', 'closing'] as const;
const DATED_STEPS = ['date', ...STEPS] as const;
export const emptyDraft = (): Draft => ({ weather: null, moods: [], topics: [], quote: '', notes: '' });

interface Props {
  initial: Draft;
  mode: FlowMode;
  /** dates that already have a session, to mention it when picking a day */
  takenDates?: string[];
  /** the session being changed, so 「跟上次一樣」 means the one before it */
  editId?: string;
  customTopics: string[];
  onAddTopic: (t: string) => void;
  onSave: (d: Draft & { weather: Weather }, done: boolean) => void;
  onClose: () => void;
}

/** Recording a session day: one question per page; only the weather is needed. */
export default function SessionFlow({ initial, mode, takenDates = [], editId, customTopics, onAddTopic, onSave, onClose }: Props) {
  const editing = mode === 'edit';
  const past = mode === 'past' || (editing && !!initial.date && initial.date !== todayKey());
  const steps: readonly string[] = mode === 'today' ? STEPS : DATED_STEPS;
  const [d, setD] = useState<Draft>(initial);
  const [step, setStep] = useState(0);
  const [adding, setAdding] = useState(false);
  const [newTopic, setNewTopic] = useState('');
  const [pasting, setPasting] = useState(false);
  const k = steps[step];
  const skip = editId ? { session: editId } : undefined;
  const today = todayKey();
  const set = (patch: Partial<Draft>) => setD(cur => ({ ...cur, ...patch }));
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter(x => x !== v) : [...list, v]);

  useEffect(() => {
    if (mode !== 'today') return;
    saveDraft(d).catch(() => {});
  }, [d, mode]);

  const save = (done: boolean) => {
    if (!d.weather || (steps.includes('date') && !d.date)) return onClose();
    onSave({ ...d, weather: d.weather }, done);
  };
  // 貼上整理好的: what was pasted fills the pages; what was already written stays
  const applyPaste = (p: Pasted) => {
    const add = (had: string | undefined, more: string | undefined) => {
      const a = had?.trim() ?? '';
      if (!more || a.includes(more)) return had ?? '';
      return a ? `${a}\n\n${more}` : more;
    };
    setD(cur => ({
      ...cur,
      weather: p.weather ?? cur.weather,
      moods: [...new Set([...cur.moods, ...p.moods])],
      topics: [...new Set([...cur.topics, ...p.topics])],
      quote: p.quote ?? cur.quote,
      notes: add(cur.notes, p.notes),
      takeHome: p.takeHome ?? cur.takeHome,
      leave: p.leave ?? cur.leave
    }));
    setPasting(false);
    // to the next page, to look it over; without a weather, it's still to be picked here
    if (p.weather ?? d.weather) setStep(steps.indexOf('mood'));
  };
  // 點一句: the sentences already written, to tap one as 印象最深的一句話
  const lines = k === 'quote' ? sentencesOf(d.raw, d.notes, d.takeHome, d.leave) : [];
  const last = step === steps.length - 1;
  const next = () => (last ? save(true) : setStep(step + 1));
  const canGo = k === 'date' ? !!d.date && d.date <= today : k === 'weather' ? !!d.weather : true;
  const topics = [...TOPICS, ...customTopics, ...d.topics.filter(t => !TOPICS.includes(t) && !customTopics.includes(t))];

  return (
    <section className="sheet" role="dialog" aria-label={mode === 'past' ? '補記以前的諮商' : editing ? '修改紀錄' : '記錄今天的諮商'}>
      <div className="sheet-head">
        <button className="ghost" type="button" onClick={() => save(editing || last)}>
          {d.weather ? (editing ? '存起來' : '先存起來') : '關閉'}
        </button>
        <div className="progress" aria-label={`第 ${step + 1} 題，共 ${steps.length} 題`}>
          {steps.map((_, i) => (
            <i key={i} className={i < step ? 'done' : i === step ? 'now' : ''} />
          ))}
        </div>
        <button className="ghost" type="button" onClick={() => { setPasting(false); setStep(step - 1); }} style={{ visibility: step ? 'visible' : 'hidden' }}>
          上一題
        </button>
      </div>

      {pasting ? (
        <PasteIn customTopics={customTopics} onApply={applyPaste} onCancel={() => setPasting(false)} />
      ) : (
      <>
      <div className="sheet-body" key={k}>
        {k === 'date' && (
          <>
            <h2 className="q">{editing ? '是哪一天？' : '是哪一天的諮商？'}</h2>
            <p className="sub">{editing ? '記錯天的話可以改。' : '記不太清楚也沒關係，只有天氣要選，其他都能跳過。'}</p>
            <input id="session-date" className="field" type="date" max={today} value={d.date ?? ''} onChange={e => set({ date: e.target.value || undefined })} />
            {d.date && <p className="tiny">{headerDate(d.date)}{d.date !== initial.date && takenDates.includes(d.date) ? '：這天已經有一筆紀錄了，還是可以再記一筆。' : ''}</p>}
          </>
        )}
        {k === 'weather' && (
          <>
            <h2 className="q">{past ? '那天的天氣是？' : '今天的天氣是？'}</h2>
            <p className="sub">選一個最接近的就好。</p>
            <WeatherPicker value={d.weather} onChange={w => set({ weather: w })} />
            {/* already talked it over with a chat app: paste what it tidied up, and it's sorted into the pages */}
            <button className="paste-open" type="button" onClick={() => setPasting(true)}>有整理好的？貼上來，自動分好格</button>
            {/* right after the session, before thinking it over: as it is, no tidying up */}
            {!past && (
              <label className="raw">
                <span>剛走出來，現在的感受</span>
                <textarea id="raw" className="field" placeholder="不用整理，想到什麼就寫。也可以按鍵盤的麥克風用說的。" value={d.raw ?? ''} onChange={e => set({ raw: e.target.value })} />
              </label>
            )}
          </>
        )}
        {k === 'mood' && (
          <>
            <h2 className="q">{past ? '那時的心情' : '現在的心情'}</h2>
            <p className="sub">可以選很多個，也可以用自己的話。</p>
            <MoodPicker value={d.moods} onChange={moods => set({ moods })} skip={skip} />
          </>
        )}
        {k === 'topic' && (
          <>
            <h2 className="q">{past ? '那天談了什麼？' : '今天談了什麼？'}</h2>
            <div className="chips">
              {topics.map(t => (
                <button key={t} className="chip" type="button" aria-pressed={d.topics.includes(t)} onClick={() => set({ topics: toggle(d.topics, t) })}>
                  {t}
                </button>
              ))}
              <button className="chip add" type="button" onClick={() => setAdding(true)}>＋ 自己寫</button>
            </div>
            {adding && (
              <form
                className="addrow"
                onSubmit={e => {
                  e.preventDefault();
                  const v = newTopic.trim();
                  if (v) {
                    if (!topics.includes(v)) onAddTopic(v);
                    if (!d.topics.includes(v)) set({ topics: [...d.topics, v] });
                  }
                  setNewTopic('');
                  setAdding(false);
                }}
              >
                <input id="topic-new" className="field" autoFocus maxLength={12} placeholder="例如：搬家" value={newTopic} onChange={e => setNewTopic(e.target.value)} />
                <button className="pill sm" type="submit">加入</button>
              </form>
            )}
          </>
        )}
        {k === 'quote' && (
          <>
            <h2 className="q">印象最深的一句話</h2>
            <textarea id="quote" className="field" placeholder="記得的那句話" value={d.quote} onChange={e => set({ quote: e.target.value })} />
            {lines.length > 0 && (
              <div className="pick-lines">
                <p className="tiny">想不起來的話，從寫過的裡面點一句：</p>
                <ul>
                  {lines.map(l => (
                    <li key={l}>
                      <button type="button" aria-pressed={d.quote.trim() === l} onClick={() => set({ quote: l })}>{l}</button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
        {k === 'notes' && (
          <>
            <h2 className="q">還想寫點什麼嗎？</h2>
            <textarea id="notes" className="field tall" value={d.notes} onChange={e => set({ notes: e.target.value })} />
          </>
        )}
        {k === 'song' && (
          <>
            <h2 className="q">這次的歌</h2>
            <SongPicker value={d.song} onChange={song => set({ song })} />
          </>
        )}
        {k === 'closing' && (
          <>
            <h2 className="q">帶走一句，留下一句</h2>
            <p className="sub">一句就好，也可以都不寫。</p>
            <label className="raw">
              <span>今天想帶回家的一句</span>
              <input id="take-home" className="field" value={d.takeHome ?? ''} onChange={e => set({ takeHome: e.target.value })} />
            </label>
            <label className="raw">
              <span>今天先留在諮商室的</span>
              <input id="leave" className="field" value={d.leave ?? ''} onChange={e => set({ leave: e.target.value })} />
            </label>
            {/* what stays in the room stays there, unless you choose to bring it next time */}
            {d.leave?.trim() && (
              <label className="toggle">
                <input type="checkbox" checked={!!d.bringLeave} onChange={e => set({ bringLeave: e.target.checked || undefined })} />
                <span>下次要帶去嗎？<small>勾了，下次「去說說話之前」會放這一句。</small></span>
              </label>
            )}
          </>
        )}
      </div>

      <div className="sheet-foot">
        {k === 'date' ? (
          <span />
        ) : k === 'weather' ? (
          // only the weather is needed: once it's chosen, that's a whole record, not an unfinished one
          d.weather && !editing ? <button className="ghost" type="button" onClick={() => save(true)}>這樣就好</button> : <span />
        ) : (
          <button className="ghost" type="button" onClick={next}>跳過</button>
        )}
        <button className="pill" type="button" disabled={!canGo} onClick={next}>
          {last ? '完成' : '下一題'}
        </button>
      </div>
      </>
      )}
    </section>
  );
}
