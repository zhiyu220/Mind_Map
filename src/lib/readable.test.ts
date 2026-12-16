import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../db';
import { addFound, addPractice, addSession, saveDay } from './store';
import { makeReadable, READABLE_NAME, readableHtml } from './readable';

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe('readable export', () => {
  it('is a plain page with everything written, oldest first', async () => {
    const s = await addSession({ weather: 'rain', moods: ['難過'], topics: ['家庭'], quote: '慢慢來就好', notes: '' }, true, '2026-09-10');
    await addFound(s.id, '其實我一直在等人問我');
    await saveDay({ happened: '去散步', felt: '有點累', text: '', weather: 'sun' }, '2026-09-05');
    await saveDay({ text: '第二天' }, '2026-09-12');
    await addPractice('睡前寫三件小事');

    const file = await makeReadable();
    expect(file.name).toBe(READABLE_NAME);
    expect(file.type).toBe('text/html');
    const html = await file.text();
    expect(html).not.toContain('"sealed"');
    for (const t of ['慢慢來就好', '難過', '家庭', '下雨', '其實我一直在等人問我', '去散步', '有點累', '第二天', '睡前寫三件小事'])
      expect(html).toContain(t);
    expect(html.indexOf('去散步')).toBeLessThan(html.indexOf('慢慢來就好'));
    expect(html.indexOf('慢慢來就好')).toBeLessThan(html.indexOf('第二天'));
    expect(html).toContain('<h2>2026 年</h2>');
    expect(html).toContain('2026年9月5日 到 2026年9月12日');
  });

  it('keeps what you wrote as text, not as markup', () => {
    const html = readableHtml({
      sessions: [],
      notes: [{ id: 'n', after: null, date: '2026-09-01', text: '<script>alert(1)</script> & 你', createdAt: 1 }],
      practices: [],
      pack: [],
      at: new Date(2026, 8, 2)
    });
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt; &amp; 你');
  });
});
