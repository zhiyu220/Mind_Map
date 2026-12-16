import { expect, test, type Page } from '@playwright/test';

// What matters most: what you write is kept, can be locked away, and comes back from a backup.

const today = () => {
  const d = new Date();
  return `${d.getMonth() + 1}/${d.getDate()}`;
};

/** Everything in the app's database as it sits on the phone, without the app opening anything. */
const onDisk = (page: Page) =>
  page.evaluate(async () => {
    const req = indexedDB.open('my-sky');
    const db = await new Promise<IDBDatabase>(r => (req.onsuccess = () => r(req.result)));
    const all = (st: string) => new Promise<unknown[]>(r => { const q = db.transaction(st).objectStore(st).getAll(); q.onsuccess = () => r(q.result); });
    const text = JSON.stringify({ s: await all('sessions'), n: await all('notes'), p: await all('practices'), b: await all('pack'), kv: await all('kv') });
    db.close();
    return text;
  });

/** How many bytes the sealed half-written session takes in the database (0 when there's none). */
const sealedDraftSize = (page: Page) =>
  page.evaluate(async () => {
    const req = indexedDB.open('my-sky');
    const db = await new Promise<IDBDatabase>(r => (req.onsuccess = () => r(req.result)));
    const row = await new Promise<{ $?: Uint8Array } | undefined>(r => { const q = db.transaction('kv').objectStore('kv').get('draft'); q.onsuccess = () => r(q.result); });
    db.close();
    return row?.$?.length ?? 0;
  });

async function recordToday(page: Page) {
  await page.getByRole('button', { name: '記下今天' }).click();
  await page.getByRole('button', { name: '有，今天去了' }).click();
  await page.locator('.weathers .wbtn').first().click();
  await page.getByRole('button', { name: '這樣就好' }).click();
  // the first session: no guess yet at when the next one is, so nothing is asked
  await expect(page.getByRole('button', { name: /^第 1 次諮商/ })).toBeVisible();
}

async function writeOnTheRoad(page: Page, text: string) {
  await page.locator('[aria-label^="現在這段路上"]').click();
  // looking first: the text box (and the keyboard) only once you ask to write
  await expect(page.locator('#road-text')).toHaveCount(0);
  await page.getByRole('button', { name: '寫今天' }).click();
  await expect(page.locator('#road-text')).toBeFocused();
  await page.locator('#road-text').fill(text);
  await page.getByRole('button', { name: '記下來' }).click();
  await expect(page.locator('.toast')).toContainText('記下來了');
  await page.getByRole('button', { name: '關閉' }).click();
  await expect(page.locator('section[aria-label="路上"]')).toHaveCount(0);
}

async function openSettings(page: Page) {
  await page.getByRole('button', { name: '全部紀錄' }).click();
  await page.getByRole('button', { name: '設定' }).click();
}

async function closeSettings(page: Page) {
  await page.getByRole('button', { name: '返回' }).click();
  await page.getByRole('button', { name: '回到小路' }).click();
}

const lockGroup = (page: Page) => page.locator('.group', { has: page.locator('h3', { hasText: '密碼鎖' }) });

async function setPin(page: Page, pin: string) {
  await openSettings(page);
  await lockGroup(page).getByRole('button', { name: '設定密碼' }).click();
  await page.locator('#pin-new').pressSequentially(pin, { delay: 30 });
  await expect(page.getByText('再輸入一次')).toBeVisible();
  await page.locator('#pin-new').pressSequentially(pin, { delay: 30 });
  await expect(page.locator('.toast')).toContainText('設好了');
  await closeSettings(page);
}

const typePin = async (page: Page, pin: string) => {
  for (const k of pin) await page.locator('.keypad button', { hasText: new RegExp(`^${k}$`) }).click();
};

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: '記下今天' })).toBeVisible();
});

test('a session and a note on the road are still there after reopening', async ({ page }) => {
  await recordToday(page);
  await expect(page.getByText(today(), { exact: true })).toBeVisible();
  await writeOnTheRoad(page, '路上想到媽媽');

  await page.reload();
  await expect(page.getByText(today(), { exact: true })).toBeVisible();
  await page.locator('[aria-label^="現在這段路上"]').click();
  await expect(page.getByText('路上想到媽媽')).toBeVisible();
});

test('with a PIN, what you wrote is sealed on the phone and opens with the right PIN only', async ({ page }) => {
  await writeOnTheRoad(page, '其實我很害怕');
  expect(await onDisk(page)).toContain('其實我很害怕');

  await setPin(page, '135790');
  expect(await onDisk(page)).not.toContain('其實我很害怕');

  await page.reload();
  await expect(page.locator('.pin-dots i')).toHaveCount(6);
  await typePin(page, '123456');
  await expect(page.getByRole('heading', { name: '再試一次' })).toBeVisible();
  // the dots empty a moment after a wrong PIN; keys pressed before that don't count
  await expect(page.locator('.pin-dots i.on')).toHaveCount(0);
  await typePin(page, '135790');
  await expect(page.locator('.lock')).toHaveCount(0);
  await page.locator('[aria-label^="現在這段路上"]').click();
  await expect(page.getByText('其實我很害怕')).toBeVisible();
});

test('a backup made with a PIN set restores what was written', async ({ page }) => {
  await recordToday(page);
  await writeOnTheRoad(page, '要帶去說的事');
  await setPin(page, '135790');

  // export
  await openSettings(page);
  await page.getByRole('button', { name: '匯出備份' }).click();
  await page.locator('#backup-pw').fill('my backup');
  await page.locator('#backup-pw2').fill('my backup');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: '匯出', exact: true }).click();
  const file = await (await download).path();
  expect(await (await import('node:fs/promises')).readFile(file, 'utf8')).not.toContain('要帶去說的事');

  // something written after the backup goes away when it's restored
  await closeSettings(page);
  await writeOnTheRoad(page, '備份之後寫的');
  await openSettings(page);
  await page.locator('input[type=file]').setInputFiles(file);
  await page.locator('#backup-open').fill('my backup');
  await page.getByRole('button', { name: '打開' }).click();
  await page.getByRole('button', { name: '取代' }).click();
  await expect(page.locator('.toast')).toContainText('還原好了');
  await closeSettings(page);

  await page.locator('[aria-label^="現在這段路上"]').click();
  await expect(page.getByText('要帶去說的事')).toBeVisible();
  await expect(page.getByText('備份之後寫的')).toHaveCount(0);
  // still sealed on the phone after the restore
  expect(await onDisk(page)).not.toContain('要帶去說的事');
});

test('the readable export opens as plain text, even with a PIN set', async ({ page }) => {
  await recordToday(page);
  await writeOnTheRoad(page, '想讀回來的一天');
  await setPin(page, '135790');

  await openSettings(page);
  await page.getByRole('button', { name: '匯出成可以直接看的檔案' }).click();
  await expect(page.getByText('沒有上鎖', { exact: false }).first()).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: '匯出', exact: true }).click();
  const got = await download;
  const html = await (await import('node:fs/promises')).readFile(await got.path(), 'utf8');
  expect(html).toContain('想讀回來的一天');
  expect(html).toContain('1 次諮商、1 天日記');
  // still sealed on the phone
  expect(await onDisk(page)).not.toContain('想讀回來的一天');
});

test('with a PIN, a session closed halfway is sealed too, and picked up again', async ({ page }) => {
  await setPin(page, '135790');
  await page.getByRole('button', { name: '記下今天' }).click();
  await page.getByRole('button', { name: '有，今天去了' }).click();
  await page.locator('.weathers .wbtn').first().click();
  await expect.poll(() => sealedDraftSize(page)).toBeGreaterThan(0);
  const before = await sealedDraftSize(page);
  await page.locator('#raw').fill('剛走出來眼睛還是熱的');
  // the draft reaches the database a moment after typing (sealed, so only its size shows): let it land before closing
  await expect.poll(() => sealedDraftSize(page)).toBeGreaterThan(before + 25);

  // the app closed halfway through
  await page.reload();
  await typePin(page, '135790');
  await expect(page.locator('.lock')).toHaveCount(0);
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage }))).not.toContain('剛走出來');
  expect(await onDisk(page)).not.toContain('剛走出來');

  await page.getByRole('button', { name: '記下今天' }).click();
  await page.getByRole('button', { name: '有，今天去了' }).click();
  await expect(page.locator('#raw')).toHaveValue('剛走出來眼睛還是熱的');
});

test('with the keyboard up, the whole text box stays above the buttons', async ({ page }) => {
  await page.getByRole('button', { name: '記下今天' }).click();
  await page.getByRole('button', { name: '有，今天去了' }).click();
  await page.locator('.weathers .wbtn').first().click();
  await page.evaluate(() => document.getElementById('raw')!.focus({ preventScroll: true }));
  // an iPhone keyboard: the part you can see shrinks, the page itself does not
  await page.evaluate(() => {
    const vv = window.visualViewport!;
    Object.defineProperty(vv, 'height', { get: () => 300, configurable: true });
    vv.dispatchEvent(new Event('resize'));
  });
  await page.keyboard.insertText('今天談到很多小時候的事，說著說著就哭了。諮商師說那不是我的錯，我一直記得這句話。回家的路上想了很久。');
  await expect(page.locator('html')).toHaveClass(/typing/);
  await expect(page.locator('html')).toHaveClass(/keyboard-up/);
  // the top bar folds away while typing; the box sits fully between the top of the screen and the buttons
  await expect(page.locator('.sheet-head')).toBeHidden();
  await page.waitForTimeout(400);
  const box = await page.locator('#raw').boundingBox();
  const foot = await page.locator('.sheet-foot').boundingBox();
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height).toBeLessThanOrEqual(foot!.y);
  // and 下一題 still works with the keyboard up
  await page.getByRole('button', { name: '下一題' }).click();
  await expect(page.getByRole('heading', { name: /心情/ })).toBeVisible();
});

test('the mood wheel: a word from a family, one of your own, and the same as last time on the road', async ({ page }) => {
  await page.getByRole('button', { name: '記下今天' }).click();
  await page.getByRole('button', { name: '有，今天去了' }).click();
  await page.locator('.weathers .wbtn').first().click();
  await page.getByRole('button', { name: '下一題' }).click();
  await expect(page.getByRole('heading', { name: '現在的心情' })).toBeVisible();
  await page.getByRole('tab', { name: '緊緊的' }).click();
  await page.getByRole('button', { name: '擔心', exact: true }).click();
  await page.getByRole('searchbox', { name: '找一個詞，或自己寫' }).fill('搬家好累');
  await page.getByRole('button', { name: '＋ 加上「搬家好累」' }).click();
  await expect(page.getByRole('button', { name: '不選「擔心」' })).toBeVisible();
  await expect(page.getByRole('button', { name: '不選「搬家好累」' })).toBeVisible();
  await page.getByRole('button', { name: '先存起來' }).click();
  await expect(page.getByRole('button', { name: /^第 1 次諮商/ })).toBeVisible();

  await page.locator('[aria-label^="現在這段路上"]').click();
  await page.getByRole('button', { name: '寫今天' }).click();
  // the page opens in the text box; stepping out of it brings back the rest of the page
  await page.locator('#road-text').blur();
  await page.getByRole('button', { name: '＋ 選心情' }).click();
  await expect(page.locator('.mood-recent')).toContainText('搬家好累');
  await page.getByRole('button', { name: '跟上次一樣' }).click();
  await page.getByRole('button', { name: '收起來' }).click();
  await page.getByRole('button', { name: '記下來' }).click();
  await expect(page.locator('.toast')).toContainText('記下來了');
  await expect(page.locator('.dr-moods')).toContainText('擔心');
  await expect(page.locator('.dr-moods')).toContainText('搬家好累');
  // one day opens as its own page, with its moods
  await page.locator('.diary-row').first().click();
  await expect(page.locator('.diary-page .chips.static')).toContainText('搬家好累');
});

/** Selects some of the words shown on a page, as a finger would. */
const selectWords = (page: Page, words: string) =>
  page.evaluate(w => {
    const el = [...document.querySelectorAll('[data-pack]')].find(e => e.textContent?.includes(w))!;
    const node = el.firstChild!;
    const at = node.textContent!.indexOf(w);
    const r = document.createRange();
    r.setStart(node, at);
    r.setEnd(node, at + w.length);
    document.getSelection()!.removeAllRanges();
    document.getSelection()!.addRange(r);
  }, words);

test('想帶去說: words from the diary go in the backpack, sealed, and only the ticked ones are shown', async ({ page }) => {
  await page.locator('[aria-label^="現在這段路上"]').click();
  await page.getByRole('button', { name: '寫今天' }).click();
  await page.locator('#road-text').fill('開會時先道歉了。是一直在想別人會不會不高興。');
  await page.locator('#road-text').blur();
  await page.getByRole('button', { name: '＋ 選心情' }).click();
  await page.getByRole('tab', { name: '沉沉的' }).click();
  await page.getByRole('button', { name: '疲累', exact: true }).click();
  await page.getByRole('button', { name: '收起來' }).click();
  await page.getByRole('button', { name: '記下來' }).click();
  await expect(page.locator('.toast')).toContainText('記下來了');
  // the diary lists the days; the words can be picked on the day's own page
  await page.locator('.diary-row', { hasText: '開會時先道歉了' }).click();
  await selectWords(page, '是一直在想別人會不會不高興。');
  await page.getByRole('button', { name: '放進背包' }).click();
  await expect(page.locator('.toast')).toContainText('放進背包了，放在「沉沉的」');

  await page.getByRole('button', { name: '回到這段路上' }).click();
  await page.getByRole('button', { name: '想帶去說的背包' }).click();
  await expect(page.locator('.pack-group', { hasText: '沉沉的' })).toContainText('是一直在想別人會不會不高興。');
  await page.getByRole('button', { name: '＋ 自己寫一句' }).click();
  await page.locator('#pack-text').fill('媽媽那通電話');
  await page.getByRole('button', { name: '放進去' }).click();
  await page.getByRole('radio', { name: '依時間' }).click();
  await expect(page.locator('.pack-item')).toHaveCount(2);
  // 自己排: move the newer one up
  await page.getByRole('radio', { name: '自己排' }).click();
  await expect(page.locator('.pack-item').first()).toContainText('是一直在想別人會不會不高興');
  await page.locator('.pack-item', { hasText: '媽媽那通電話' }).getByRole('button', { name: '往上移' }).click();
  await expect(page.locator('.pack-item').first()).toContainText('媽媽那通電話');
  await expect(page.locator('.pack-item').first().getByRole('button', { name: '往上移' })).toBeDisabled();
  await page.getByRole('button', { name: '關閉' }).click();
  await page.getByRole('button', { name: '關閉' }).click();

  await setPin(page, '135790');
  expect(await onDisk(page)).not.toContain('媽媽那通電話');

  // the day before: 去說說話之前, tick one, show it
  await page.getByRole('button', { name: /點一下設定下次諮商/ }).click();
  const d = new Date(Date.now() + 86400000);
  await page.locator('#next-session').fill(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
  await page.getByRole('button', { name: '好' }).click();
  await page.getByRole('button', { name: /明天要去說說話了/ }).click();
  // listed in the order arranged by hand
  await expect(page.locator('.pack-check li').first()).toContainText('媽媽那通電話');
  await page.getByRole('checkbox', { name: /媽媽那通電話/ }).check();
  await page.getByRole('button', { name: '拿給諮商師看（1 則）' }).click();
  const shown = page.locator('section[aria-label="這次想說的"]');
  await expect(shown).toContainText('媽媽那通電話');
  await expect(shown).not.toContainText('是一直在想別人會不會不高興');
  await page.getByRole('button', { name: '看完了，還給我' }).click();
  await expect(page.locator('section[aria-label="去說說話之前"]')).toBeVisible();
});

test('字體大小: the text grows, stays after reopening, and the road\'s dates stay put', async ({ page }) => {
  await recordToday(page);
  const size = (sel: string) => page.locator(sel).first().evaluate(el => parseFloat(getComputedStyle(el).fontSize));
  await page.getByRole('button', { name: '全部紀錄' }).click();
  const before = await size('.book-row b');
  await page.getByRole('button', { name: '設定' }).click();
  const slider = page.getByRole('slider', { name: '字體大小' });
  await slider.fill('-3');
  await expect(page.locator('html')).toHaveAttribute('data-font', '-3');
  await slider.fill('1');
  await expect(page.locator('html')).toHaveAttribute('data-font', '1');
  await page.getByRole('button', { name: '返回' }).click();
  expect(await size('.book-row b')).toBeCloseTo(before * 1.15, 1);
  // nothing in the sheet is wider than the phone
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-font', '1');
  expect(await size('.lbl')).toBe(13);
});

test('every third session, it offers to keep a backup and a picture of the road with no words', async ({ page }) => {
  // two sessions already on the road
  await page.evaluate(async () => {
    const req = indexedDB.open('my-sky');
    const db = await new Promise<IDBDatabase>(r => (req.onsuccess = () => r(req.result)));
    const st = db.transaction('sessions', 'readwrite').objectStore('sessions');
    for (const [id, days] of [['s1', 42], ['s2', 35]] as const) {
      const d = new Date(Date.now() - days * 864e5);
      const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      st.put({ id, date, weather: 'sun', moods: [], topics: [], quote: '', notes: '只在手機裡的話', done: true, createdAt: +d, updatedAt: +d });
    }
    await new Promise(r => (st.transaction.oncomplete = r));
    db.close();
  });
  await page.reload();

  await page.getByRole('button', { name: '記下今天' }).click();
  await page.getByRole('button', { name: '有，今天去了' }).click();
  await page.locator('.weathers .wbtn').first().click();
  await page.getByRole('button', { name: '這樣就好' }).click();
  // with a guess at the next session, that's asked first
  await expect(page.getByText(/要不要把這段路交給自己保管|下次是/)).toBeVisible();
  const notYet = page.getByRole('button', { name: '還不知道' });
  if (await notYet.isVisible()) await notYet.click();

  await expect(page.getByText('要不要把這段路交給自己保管？')).toBeVisible();
  await page.getByRole('button', { name: '好，存一份' }).click();
  await page.locator('#keep-pw').fill('my backup');
  await page.locator('#keep-pw2').fill('my backup');
  const backup = page.waitForEvent('download');
  await page.getByRole('button', { name: '存到「檔案」' }).click();
  const fs = await import('node:fs/promises');
  expect(await fs.readFile(await (await backup).path(), 'utf8')).not.toContain('只在手機裡的話');

  await expect(page.locator('.keep-picture')).toBeVisible();
  const picture = page.waitForEvent('download');
  await page.getByRole('button', { name: '存風景圖' }).click();
  const jpg = await fs.readFile(await (await picture).path());
  expect(jpg.subarray(0, 2).toString('hex')).toBe('ffd8');
  expect(jpg.length).toBeGreaterThan(30_000);

  // asked once: the next session doesn't ask again
  await page.reload();
  expect(await page.evaluate(async () => {
    const req = indexedDB.open('my-sky');
    const db = await new Promise<IDBDatabase>(r => (req.onsuccess = () => r(req.result)));
    const row = await new Promise<{ value: { keepAsked?: number } }>(r => { const q = db.transaction('kv').objectStore('kv').get('settings'); q.onsuccess = () => r(q.result); });
    db.close();
    return row.value.keepAsked;
  })).toBe(3);
});

test('貼上整理好的: a tidied-up paste is sorted into the pages, sealed, and a sentence can be tapped as the one to keep', async ({ page }) => {
  await setPin(page, '135790');
  await page.getByRole('button', { name: '記下今天' }).click();
  await page.getByRole('button', { name: '有，今天去了' }).click();
  await page.getByRole('button', { name: /貼上來/ }).click();
  await page.locator('#paste').fill('【天氣】下雨\n【心情】焦慮、被理解\n【談了什麼】家庭\n【印象最深的一句話】\n【筆記】\n我很怕讓媽媽失望。諮商師說可以先照顧自己。');
  await page.getByRole('button', { name: '分好格' }).click();
  await expect(page.locator('.pasted')).toContainText('下雨');
  await page.getByRole('button', { name: '照這樣填進去' }).click();

  // on to the mood page, filled in, to look it over
  await expect(page.getByRole('heading', { name: '現在的心情' })).toBeVisible();
  await page.getByRole('button', { name: '下一題' }).click();
  await expect(page.getByRole('button', { name: '家庭' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: '下一題' }).click();

  // 點一句
  await page.locator('.pick-lines').getByRole('button', { name: '諮商師說可以先照顧自己。' }).click();
  await expect(page.locator('#quote')).toHaveValue('諮商師說可以先照顧自己。');
  await page.getByRole('button', { name: '存起來' }).or(page.getByRole('button', { name: '先存起來' })).click();
  await expect(page.locator('section[aria-label="記錄今天的諮商"]')).toHaveCount(0);
  expect(await onDisk(page)).not.toContain('照顧自己');
});

test('貼上整理好的 on the road: a tidied-up day is sorted into the diary page, what was typed stays, and it is sealed', async ({ page }) => {
  await setPin(page, '135790');
  await page.locator('[aria-label^="現在這段路上"]').click();
  await page.getByRole('button', { name: '寫今天' }).click();
  // the page opens in the text box; stepping out of it brings back the rest of the page
  await page.locator('#road-text').blur();
  await page.locator('#day-text').fill('先寫的一句。');
  await page.locator('#day-text').blur();
  await page.getByRole('button', { name: /貼上來/ }).click();
  await page.locator('#paste').fill('好的，幫你整理成這樣：\n【天氣】有點雲\n【心情】焦慮、五味雜陳\n【今天發生了什麼】\n開會時被主管點名。\n【心裡的感覺】一直在想別人會不會不高興。\n【其他想寫的】晚上有去散步。');
  await page.getByRole('button', { name: '分好格' }).click();
  await expect(page.locator('.pasted')).toContainText('有點雲');
  await expect(page.locator('.pasted')).toContainText('開會時被主管點名。');
  await expect(page.getByText('「五味雜陳」心情輪裡沒有')).toBeVisible();
  await page.getByRole('button', { name: '照這樣填進去' }).click();

  // back on the page being written, filled in, with what was typed before still there
  await expect(page.locator('#road-text')).toHaveValue('開會時被主管點名。');
  await expect(page.locator('#day-felt')).toHaveValue('一直在想別人會不會不高興。');
  await expect(page.locator('#day-text')).toHaveValue('先寫的一句。\n\n晚上有去散步。');
  await expect(page.locator('.compose .chips .chip.picked')).toHaveText(['焦慮']);
  await page.getByRole('button', { name: '記下來' }).click();
  await expect(page.locator('.toast')).toContainText('記下來了');
  await expect(page.locator('.dr-dot.w-partly')).toHaveCount(1);
  expect(await onDisk(page)).not.toContain('主管');
});
