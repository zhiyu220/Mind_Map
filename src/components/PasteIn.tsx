import { useRef, useState } from 'react';
import { WEATHER_NAME } from '../types';
import { dayPastePrompt, parseDayPasted, parsePasted, pastePrompt, type DayPasted, type Pasted } from '../lib/paste';

type Props =
  | { kind?: 'session'; customTopics: string[]; onApply: (p: Pasted) => void; onCancel: () => void }
  /** 路上的一天: a diary page instead of a session day */
  | { kind: 'day'; onApply: (p: DayPasted) => void; onCancel: () => void };

const peek = (s: string, n = 60) => ([...s].length > n ? [...s].slice(0, n).join('') + '…' : s);

/**
 * 貼上整理好的: copy a few lines for your chat app, paste back what it tidied up, and see where it all goes
 * before it's filled in. Everything stays on the phone.
 */
export default function PasteIn(props: Props) {
  const { onCancel } = props;
  const day = props.kind === 'day';
  const [text, setText] = useState('');
  const [got, setGot] = useState<Pasted | DayPasted | null>(null);
  const [copied, setCopied] = useState(false);
  const promptBox = useRef<HTMLTextAreaElement>(null);
  const prompt = props.kind === 'day' ? dayPastePrompt() : pastePrompt(props.customTopics);
  const parse = () => setGot(props.kind === 'day' ? parseDayPasted(text) : parsePasted(text, props.customTopics));
  const apply = () => {
    if (!got) return;
    if (props.kind === 'day') props.onApply(got as DayPasted);
    else props.onApply(got as Pasted);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
    } catch {
      // older phones: select it and copy the old way
      const el = promptBox.current;
      if (!el) return;
      el.select();
      document.execCommand('copy');
    }
    setCopied(true);
  };

  if (got) {
    const top: [string, string][] = [
      ['天氣', got.weather ? WEATHER_NAME[got.weather] : ''],
      ['心情', got.moods.join('、')]
    ];
    const rows: [string, string][] =
      'topics' in got
        ? [
            ...top,
            ['談了什麼', got.topics.join('、')],
            ['印象最深的一句話', got.quote ? `「${got.quote}」` : ''],
            ['筆記', got.notes ? peek(got.notes) : ''],
            ['想帶回家的一句', got.takeHome ?? ''],
            ['先留在諮商室的', got.leave ?? '']
          ]
        : [
            ...top,
            ['今天發生了什麼', got.happened ? peek(got.happened) : ''],
            ['心裡的感覺', got.felt ? peek(got.felt) : ''],
            ['其他想寫的', got.text ? peek(got.text) : '']
          ];
    return (
      <>
        <div className="sheet-body" key="pasted">
        <h2 className="q">這樣分，可以嗎？</h2>
        <p className="sub">{day ? '填進去之後，每一格都還能改。' : '填進去之後，每一頁都還能改。'}</p>
        <dl className="pasted">
          {rows.map(([k, v]) => (
            <div key={k} className={v ? '' : 'none'}>
              <dt>{k}</dt>
              <dd>{v || '沒有，等一下可以自己選'}</dd>
            </div>
          ))}
        </dl>
        {got.otherMoods.length > 0 && <p className="tiny">「{got.otherMoods.join('、')}」心情輪裡沒有，{day ? '到心情那格' : '到心情那頁'}再選一個近的，或用自己的話寫。</p>}
        </div>
        <div className="sheet-foot">
          <button className="ghost" type="button" onClick={() => setGot(null)}>重新貼</button>
          <button className="pill" type="button" onClick={apply}>照這樣填進去</button>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="sheet-body" key="paste">
      <h2 className="q">貼上整理好的</h2>
      <p className="sub">先複製這段說明給 GPT，請它照著整理，再把整理好的整段貼回來。</p>
      <div className="paste-steps">
        <button className="pill sm" type="button" onClick={copy}>{copied ? '複製好了' : '複製說明'}</button>
        <details>
          <summary>看說明寫了什麼</summary>
          <pre className="paste-prompt">{prompt}</pre>
        </details>
      </div>
      <label className="raw">
        <span>整理好的，整段貼在這裡</span>
        <textarea id="paste" className="field tall" placeholder={day ? '【天氣】…\n【心情】…\n【今天發生了什麼】…' : '【天氣】…\n【心情】…'} value={text} onChange={e => setText(e.target.value)} />
      </label>
      </div>
      {/* outside the sheet's body, so selecting it to copy doesn't start the writing mode */}
      <textarea ref={promptBox} className="offscreen" readOnly value={prompt} aria-hidden="true" tabIndex={-1} />
      <div className="sheet-foot">
        <button className="ghost" type="button" onClick={onCancel}>不貼了</button>
        <button className="pill" type="button" disabled={!text.trim()} onClick={parse}>分好格</button>
      </div>
    </>
  );
}
