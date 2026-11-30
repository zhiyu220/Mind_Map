import { useEffect, useRef, useState } from 'react';
import { saveSettings } from '../db';
import { makeBackup, recordExport, shareOrDownload } from '../lib/backup';
import { makePostcard } from '../lib/postcard';
import { useToast } from './Toast';

/**
 * 把這段路交給自己保管: asked once every few sessions, right after one is saved.
 * Yes → the usual locked backup goes to 檔案, and if you like, a picture of the road with no words.
 */
export function KeepSheet({ count, saved, onClose }: { count: number; saved?: string; onClose: () => void }) {
  const say = useToast();
  const [step, setStep] = useState<'ask' | 'form' | 'picture'>('ask');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [withPicture, setWithPicture] = useState(true);
  const [busy, setBusy] = useState(false);
  const [picture, setPicture] = useState<{ file: File; url: string } | null>(null);
  const making = useRef<Promise<File | null> | null>(null);

  // asking counts as asked, whatever the answer: the next time is a few sessions away
  useEffect(() => {
    saveSettings({ keepAsked: count }).catch(() => {});
  }, [count]);
  useEffect(() => () => (picture ? URL.revokeObjectURL(picture.url) : undefined), [picture]);

  // start drawing the picture while the password is typed, so it's ready by the time the backup is saved
  const draw = () => (making.current ??= makePostcard().catch(() => null));

  const save = async () => {
    if (pw.length < 6) return say('密碼至少 6 個字');
    if (pw !== pw2) return say('兩次輸入的密碼不一樣');
    setBusy(true);
    try {
      navigator.storage?.persist?.().catch(() => {});
      if (!(await shareOrDownload(await makeBackup(pw)))) return;
      await recordExport();
      const file = withPicture ? await draw() : null;
      if (file) {
        setPicture({ file, url: URL.createObjectURL(file) });
        setStep('picture');
      } else {
        if (withPicture) say('備份存好了，風景圖這次沒畫出來');
        else say('交給你了');
        onClose();
      }
    } catch {
      say('沒有存成功，紀錄都還在手機裡，可以再試一次');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="ask keep" role="dialog" aria-label="把這段路交給自己保管">
        {step === 'ask' && (
          <>
            {saved && <small className="saved-note">{saved}</small>}
            <h3>要不要把這段路交給自己保管？</h3>
            <p className="tiny keep-why">存一份上鎖的備份檔到「檔案」，也可以順便存一張這段路的風景。</p>
            <div className="row-buttons even">
              <button className="pill" type="button" onClick={() => (setStep('form'), draw())}>好，存一份</button>
            </div>
            <button className="ghost" type="button" onClick={onClose}>下次再說</button>
          </>
        )}
        {step === 'form' && (
          <>
            <h3>交給自己保管</h3>
            <p className="tiny">備份檔裡是到今天為止全部的紀錄，用你設的密碼鎖起來。開 App 的密碼和 Face ID 不會放進去。</p>
            <input id="keep-pw" className="field" type="password" autoComplete="new-password" placeholder="備份密碼（至少 6 個字）" value={pw} onChange={e => setPw(e.target.value)} />
            <input id="keep-pw2" className="field" type="password" autoComplete="new-password" placeholder="再輸入一次" value={pw2} onChange={e => setPw2(e.target.value)} />
            <p className="tiny">忘記這組密碼，這份備份就打不開了。</p>
            <label className="toggle">
              <input id="keep-picture" type="checkbox" checked={withPicture} onChange={e => setWithPicture(e.target.checked)} />
              <span>也存一張這段路的風景<small>沒有任何字，只有小路、圓點、天氣和小人。</small></span>
            </label>
            <div className="row-buttons even">
              <button className="pill" type="button" disabled={busy} onClick={save}>{busy ? '加密中…' : '存到「檔案」'}</button>
            </div>
            <button className="ghost" type="button" onClick={onClose}>算了</button>
          </>
        )}
        {step === 'picture' && picture && (
          <>
            <h3>備份存好了</h3>
            <img className="keep-picture" src={picture.url} alt="這段路的風景，沒有字" />
            <p className="tiny">風景圖可以存到「檔案」或「照片」。存到「照片」的話，可能會同步到 iCloud，也會出現在「回憶」裡。</p>
            <div className="row-buttons even">
              <button className="pill" type="button" onClick={async () => (await shareOrDownload(picture.file)) && (say('交給你了'), onClose())}>存風景圖</button>
            </div>
            <button className="ghost" type="button" onClick={onClose}>不用了</button>
          </>
        )}
      </div>
    </>
  );
}
