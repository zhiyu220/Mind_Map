import { describe, expect, it } from 'vitest';
import { dayPastePrompt, parseDayPasted, parsePasted, pastePrompt, pastedNothing, sentencesOf, weatherOf } from './paste';

describe('parsePasted', () => {
  it('reads back the shape the prompt asks for', () => {
    const p = parsePasted(`【天氣】陰天
【心情】焦慮、疲累、被理解
【談了什麼】家庭、工作
【印象最深的一句話】「你不用一直撐著。」
【筆記】
我發現我很怕讓媽媽失望。
諮商師說可以先照顧自己。
【想帶回家的一句】慢慢來也可以
【先留在諮商室的】無`);
    expect(p.weather).toBe('cloud');
    expect(p.moods).toEqual(['焦慮', '疲累', '被理解']);
    expect(p.topics).toEqual(['家庭', '工作／學業']);
    expect(p.quote).toBe('你不用一直撐著。');
    expect(p.notes).toBe('我發現我很怕讓媽媽失望。\n諮商師說可以先照顧自己。');
    expect(p.takeHome).toBe('慢慢來也可以');
    expect(p.leave).toBeUndefined();
  });

  it('takes the markdown chat apps add, and 標題：內容 lines', () => {
    const p = parsePasted(`好的，以下是整理：

### **【天氣】**
雷雨
**心情：** 有點焦慮, 想哭
- **談了什麼**：睡眠`);
    expect(p.weather).toBe('storm');
    expect(p.moods).toEqual(['焦慮', '想哭']);
    expect(p.topics).toEqual(['身體／睡眠']);
    expect(p.notes).toBeUndefined();
  });

  it('leaves out what the chat app says around the answer', () => {
    const p = parsePasted('好的，幫你整理成這樣：\n\n【筆記】\n我很累。\n\n希望對你有幫助！如果需要調整再跟我說。');
    expect(p.notes).toBe('我很累。');
  });

  it('leaves moods it cannot match for you to pick, and keeps own short topics', () => {
    const p = parsePasted('【心情】五味雜陳、平靜\n【談了什麼】搬家、朋友', ['搬家']);
    expect(p.moods).toEqual(['平靜']);
    expect(p.otherMoods).toEqual(['五味雜陳']);
    expect(p.topics).toEqual(['搬家', '朋友']);
  });

  it('keeps a whole paragraph under 談了什麼 in the notes, picking out the topics', () => {
    const p = parsePasted('【談了什麼】我們聊了跟媽媽在家庭裡的相處，還有最近工作的壓力。');
    expect(p.topics).toEqual(['家庭', '工作／學業']);
    expect(p.notes).toBe('談了什麼：我們聊了跟媽媽在家庭裡的相處，還有最近工作的壓力。');
  });

  it('puts unknown headings and text without headings into the notes', () => {
    const p = parsePasted('今天很累\n【作業】每天散步十分鐘');
    expect(p.notes).toBe('今天很累\n作業：每天散步十分鐘');
    expect(pastedNothing(parsePasted('   '))).toBe(true);
    expect(pastedNothing(p)).toBe(false);
  });

  it('asks for every heading it can read, with your own topics', () => {
    const text = pastePrompt(['搬家']);
    for (const h of ['【天氣】', '【心情】', '【談了什麼】', '【印象最深的一句話】', '【筆記】', '【想帶回家的一句】', '【先留在諮商室的】']) expect(text).toContain(h);
    expect(text).toContain('搬家');
  });
});

describe('weatherOf', () => {
  it('maps words to the five skies', () => {
    expect(weatherOf('晴朗')).toBe('sun');
    expect(weatherOf('晴時多雲')).toBe('partly');
    expect(weatherOf('有點雲')).toBe('partly');
    expect(weatherOf('陰天')).toBe('cloud');
    expect(weatherOf('小雨')).toBe('rain');
    expect(weatherOf('雷雨')).toBe('storm');
    expect(weatherOf('不知道')).toBeUndefined();
  });
});

describe('sentencesOf', () => {
  it('cuts what was written into sentences, each once', () => {
    expect(sentencesOf('我很累。可是有說出來！\n- 「你不用一直撐著。」', '我很累。', undefined)).toEqual(['我很累。', '可是有說出來！', '你不用一直撐著。']);
  });
  it('drops headings and bits too short to be a sentence', () => {
    expect(sentencesOf('【筆記】先照顧自己\n嗯\n談了什麼：家庭')).toEqual(['先照顧自己', '家庭']);
  });
});

describe('parseDayPasted', () => {
  it('reads back the shape of a diary page, with 感覺 as the feeling and not the moods', () => {
    const p = parseDayPasted(`好的，幫你整理成今天的日記：
**天氣：** 下雨
【心情】疲累、有點焦慮、五味雜陳
【今天發生了什麼】
早上跟媽媽吵架。
下午還是去上班了。
感覺：很委屈，但也有點鬆一口氣。
【其他想寫的】無
希望對你有幫助！`);
    expect(p.weather).toBe('rain');
    expect(p.moods).toEqual(['疲累', '焦慮']);
    expect(p.otherMoods).toEqual(['五味雜陳']);
    expect(p.happened).toBe('早上跟媽媽吵架。\n下午還是去上班了。');
    expect(p.felt).toBe('很委屈，但也有點鬆一口氣。');
    expect(p.text).toBeUndefined();
  });

  it('keeps text with no heading, or an unknown one, in 其他想寫的', () => {
    const p = parseDayPasted('今天很累\n【練習】睡前深呼吸\n【其他想寫的】想早點睡');
    expect(p.text).toBe('想早點睡\n\n今天很累\n練習：睡前深呼吸');
    expect(p.weather).toBeUndefined();
    expect(pastedNothing(p)).toBe(false);
    expect(pastedNothing(parseDayPasted('  \n'))).toBe(true);
  });

  it('asks for the headings it reads', () => {
    const prompt = dayPastePrompt();
    for (const h of ['【天氣】', '【心情】', '【今天發生了什麼】', '【心裡的感覺】', '【其他想寫的】']) expect(prompt).toContain(h);
    const p = parseDayPasted(prompt);
    expect(p.happened).toBeTruthy();
  });
});
