import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import type { PackItem, Practice, RoadNote, Session } from '../types';
import { chooseLeave, choosePack, leaveChosen, packByHand, packByTime } from '../lib/store';
import { fromLine, PackIcon, WeatherDots } from './Pack';
import { WEATHER_NAME } from '../types';
import { firstLine } from './Book';
import { countdown, long, short } from '../lib/dates';
import { Sprouts } from './Practices';

interface Props {
  sessions: Session[];
  /** the notes on the stretch you're walking now */
  road: RoadNote[];
  practices: Practice[];
  today: string;
  nextSession?: string;
  /** what's in the backpack now */
  pack: PackItem[];
  /** the backpack is arranged by hand (自己排): list it in that order */
  byHand?: boolean;
  onOpenRoad: () => void;
  onOpenPack: () => void;
  /** 拿給諮商師看, with the ticked sentences */
  onShow: (lines: string[]) => void;
  onClose: () => void;
}

/** 去說說話之前: a look back at this stretch of road, so you know what you'd like to say. */
export default function Prep({ sessions, road, practices, today, nextSession, pack, byHand, onOpenRoad, onOpenPack, onShow, onClose }: Props) {
  const last = sessions[sessions.length - 1];
  const quoted = [...sessions].reverse().find(s => s.quote.trim());
  const notes = [...road].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);
  const written = notes.filter(n => firstLine(n));
  const weathers = notes.filter(n => n.weather);
  const since = last?.date ?? '';
  const tried = practices.filter(p => !p.archived).map(p => ({ p, tries: p.tries.filter(d => d > since) }));
  const c = countdown(today, nextSession);
  const leave = last?.bringLeave && last.leave?.trim() ? last.leave.trim() : null;
  // ticks show at once; the database catches up a moment later
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  const tick = (id: string, on: boolean) => setTicks(t => ({ ...t, [id]: on }));
  const savedLeave = useLiveQuery(leaveChosen, []);
  const leaveOn = !!leave && (ticks.leave ?? savedLeave === last?.id);
  const items = byHand ? packByHand(pack) : packByTime(pack);
  const isOn = (p: PackItem) => ticks[p.id] ?? !!p.chosen;
  const chosen = [...(leaveOn ? [leave!] : []), ...items.filter(isOn).map(p => p.text)];

  return (
    <section className="sheet" role="dialog" aria-label="去說說話之前">
      <div className="sheet-head">
        <button className="ghost" type="button" onClick={onClose}>回到小路</button>
        {c && <span className="tiny">{c.big === '就是今天' ? '今天' : c.big} · {c.small}</span>}
      </div>
      <div className="sheet-body prep">
        <div className="pack-hero">
          <PackIcon />
          <div>
            <h2 className="q">去說說話之前</h2>
            <p className="sub">不用全部說，挑一個就好。</p>
          </div>
        </div>

        <div className="prep-sec">
          <div className="prep-sec-head">
            <span>想帶去說</span>
            <button className="linkish small" type="button" onClick={onOpenPack}>{leave || items.length ? '＋ 再放一句' : '打開背包'}</button>
          </div>
          {leave || items.length ? (
            <ul className="pack-check">
              {leave && (
                <li>
                  <label className="toggle">
                    <input type="checkbox" checked={leaveOn} onChange={e => (tick('leave', e.target.checked), chooseLeave(e.target.checked ? last!.id : null))} />
                    <span>{leave}<small>上次留在諮商室、說好要帶來的</small></span>
                  </label>
                </li>
              )}
              {items.map(p => (
                <li key={p.id}>
                  <label className="toggle">
                    <input type="checkbox" checked={isOn(p)} onChange={e => (tick(p.id, e.target.checked), choosePack(p.id, e.target.checked))} />
                    <span>{p.text}<small>{fromLine(p)}</small></span>
                  </label>
                </li>
              ))}
            </ul>
          ) : (
            <p className="tiny">背包還是空的。在日記裡選一段字，按「放進背包」。</p>
          )}
        </div>

        {(last || weathers.length > 0) && (
          <div className="prep-sec">
            <div className="prep-sec-head"><span>{last ? `${short(last.date)} 之後的天氣` : '這段日子的天氣'}</span></div>
            {weathers.length ? (
              <div className="prep-dots">
                {last && (
                  <span className="first" title={`${long(last.date)}，${WEATHER_NAME[last.weather]}`}>
                    <WeatherDots days={[{ key: last.id, w: last.weather }]} />
                    <small>{short(last.date)}</small>
                  </span>
                )}
                {weathers.map(n => (
                  <span key={n.id} title={`${long(n.date)}，${WEATHER_NAME[n.weather!]}`}>
                    <WeatherDots days={[{ key: n.id, w: n.weather! }]} />
                    <small>{short(n.date)}</small>
                  </span>
                ))}
              </div>
            ) : (
              <p className="tiny">路上還沒記天氣。</p>
            )}
          </div>
        )}

        {quoted && (
          <div className="prep-box">
            <div className="label">{quoted === last ? '上次記下的一句話' : `${short(quoted.date)} 記下的一句話`}</div>
            <blockquote className="quote">「{quoted.quote.trim()}」</blockquote>
          </div>
        )}


        <div className="prep-box">
          {/* no count: a number makes it feel like a list still to get through */}
          <div className="label">這段路上的日記</div>
          {written.length ? (
            <ul className="brought prep-list">
              {written.map(n => (
                <li key={n.id}>
                  <span className="tiny">{short(n.date)}</span>
                  <span>{firstLine(n)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="tiny">這段路上還沒有寫日記。</p>
          )}
          <button className="linkish small" type="button" onClick={onOpenRoad}>
            打開路上，看看每一天
          </button>
        </div>

        {tried.length > 0 && (
          <div className="prep-box">
            <div className="label">想練習的事 · 試的時候發生了什麼？</div>
            <ul className="brought">
              {tried.map(({ p, tries }) => (
                <li key={p.id} className="prep-practice">
                  <span>{p.text}</span>
                  {/* only the latest sprout: not a record of how often, just that you tried */}
                  <Sprouts tries={tries.slice(-1)} />
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      {chosen.length > 0 && (
        <div className="sheet-foot center">
          <button className="pill dark" type="button" onClick={() => onShow(chosen)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="3" width="12" height="18" rx="2.5" /><path d="M11 18h2" /></svg>
            拿給諮商師看（{chosen.length} 則）
          </button>
          <small className="tiny">只顯示勾起來的，不會存成檔案</small>
        </div>
      )}
    </section>
  );
}
