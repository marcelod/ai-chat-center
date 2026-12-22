import { describe, expect, it } from 'vitest';
import { MAX_READ_PARAGRAPHS, matchOptions, normalize, speakableQuestion, speakableReply } from './voiceText';
import { chunkText, pickVoice } from './speechSynthesis';

const say = { code: 'There is a code block, see the screen', table: 'There is a table, see the screen', image: 'an image', link: 'a link', more: 'The rest is on screen' };

describe('speakableReply', () => {
  it('strips Markdown to plain sentences', () => {
    const md = '## Done\n\nI **fixed** the _footer_ and the `Composer` test.\n\n- first point\n- second point\n\n> quoted';
    expect(speakableReply(md, say)).toBe('Done. I fixed the footer and the Composer test. first point. second point. quoted.');
  });

  it('says a short phrase for a code block, a table and an image', () => {
    const md = 'Look:\n\n```ts\nconst a = 1;\n```\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n![chart](x.png) here';
    expect(speakableReply(md, say)).toBe('Look: There is a code block, see the screen. There is a table, see the screen. an image here.');
  });

  it('reads one phrase for code blocks in a row', () => {
    expect(speakableReply('```\na\n```\n```\nb\n```', say)).toBe('There is a code block, see the screen.');
  });

  it('reads a link by its text, a bare URL as "a link" and a long path as its file name', () => {
    const md = 'See [the docs](https://x.dev/a) or https://example.com/page and /home/me/project/src/Composer.tsx now.';
    expect(speakableReply(md, say)).toBe('See the docs or a link and Composer.tsx now.');
  });

  it('cuts a long reply after a few paragraphs and says the rest is on screen', () => {
    const md = Array.from({ length: 8 }, (_, i) => `Paragraph ${i + 1}.`).join('\n\n');
    const read = speakableReply(md, say);
    expect(read).toContain(`Paragraph ${MAX_READ_PARAGRAPHS}.`);
    expect(read).not.toContain(`Paragraph ${MAX_READ_PARAGRAPHS + 1}.`);
    expect(read.endsWith('The rest is on screen.')).toBe(true);
  });

  it('cuts by length too, inside one long paragraph at a sentence end', () => {
    const read = speakableReply(`${'word '.repeat(300).trim()}\n\nSecond.`, say);
    expect(read.startsWith('word word')).toBe(true);
    expect(read.length).toBeLessThan(760);
    expect(read).toMatch(/word… The rest is on screen\.$/);
    const sentences = speakableReply('This is one sentence of the reply. '.repeat(40), say);
    expect(sentences).toMatch(/reply\. The rest is on screen\.$/);
    expect(speakableReply(`Short.\n\n${'more words '.repeat(80)}`, say)).toBe('Short. The rest is on screen.');
  });

  it('is empty when there is nothing to read', () => {
    expect(speakableReply('\n\n---\n', say)).toBe('');
  });
});

describe('matchOptions', () => {
  const q = { options: [{ label: 'Revisar primeiro' }, { label: 'Fazer o commit' }, { label: 'Não' }] };

  it('matches by digit or by number word, in both languages', () => {
    expect(matchOptions('2', q)).toEqual(['Fazer o commit']);
    expect(matchOptions('opção 3', q)).toEqual(['Não']);
    expect(matchOptions('a segunda', q)).toEqual(['Fazer o commit']);
    expect(matchOptions('option two', q)).toEqual(['Fazer o commit']);
    expect(matchOptions('the first one', q)).toEqual(['Revisar primeiro']);
    expect(matchOptions('um', q)).toEqual(['Revisar primeiro']);
  });

  it('matches by label, ignoring case and accents', () => {
    expect(matchOptions('FAZER O COMMIT', q)).toEqual(['Fazer o commit']);
    expect(matchOptions('nao', q)).toEqual(['Não']);
    expect(matchOptions('quero fazer o commit agora', q)).toEqual(['Fazer o commit']);
    expect(matchOptions('revisar', q)).toEqual(['Revisar primeiro']);
  });

  it('gives null when nothing or more than one option fits a single choice', () => {
    expect(matchOptions('banana', q)).toBeNull();
    expect(matchOptions('', q)).toBeNull();
    expect(matchOptions('1 e 2', q)).toBeNull();
    expect(matchOptions('9', q)).toBeNull();
  });

  it('a longer label wins over a shorter one inside it', () => {
    expect(matchOptions('sim sempre', { options: [{ label: 'Sim' }, { label: 'Sim, sempre' }] })).toEqual(['Sim, sempre']);
  });

  it('takes several options for a multiple choice', () => {
    expect(matchOptions('um e três', { ...q, multiSelect: true })).toEqual(['Revisar primeiro', 'Não']);
    expect(matchOptions('1 and 2', { ...q, multiSelect: true })).toEqual(['Revisar primeiro', 'Fazer o commit']);
  });

  it('normalises like the comparison does', () => {
    expect(normalize('  Ação, já!  ')).toBe('acao ja');
  });
});

describe('speakableQuestion', () => {
  it('reads the question, each option with its number and how to answer', () => {
    const text = speakableQuestion(
      { question: 'Which one?', options: [{ label: 'A' }, { label: 'B' }] },
      { options: (n) => `${n} options.`, option: (n, l) => `Option ${n}: ${l}`, howTo: (m) => (m ? 'Say them.' : 'Say one.') },
    );
    expect(text).toBe('Which one? 2 options. Option 1: A. Option 2: B. Say one.');
  });
});

describe('speech synthesis helpers', () => {
  const v = (name: string, lang: string, def = false) => ({ name, lang, default: def, localService: true, voiceURI: name }) as SpeechSynthesisVoice;

  it('picks a voice for the language: same tag, then same language, default then Google first', () => {
    const voices = [v('Alex', 'en-US'), v('Google US English', 'en-US'), v('Luciana', 'pt-PT'), v('Google português do Brasil', 'pt-BR')];
    expect(pickVoice(voices, 'pt-BR')?.name).toBe('Google português do Brasil');
    expect(pickVoice(voices, 'en-US')?.name).toBe('Google US English');
    expect(pickVoice([v('A', 'en-US'), v('B', 'en-US', true)], 'en-US')?.name).toBe('B');
    expect(pickVoice([v('Luciana', 'pt_PT')], 'pt-BR')?.name).toBe('Luciana');
    expect(pickVoice([v('Alex', 'en-US')], 'pt-BR')).toBeUndefined();
  });

  it('splits long text at sentence ends, then at spaces', () => {
    expect(chunkText('One. Two. Three.', 10)).toEqual(['One. Two.', 'Three.']);
    const parts = chunkText('word '.repeat(100), 50);
    expect(parts.every((p) => p.length <= 50)).toBe(true);
    expect(parts.join(' ').split(' ').length).toBe(100);
    expect(chunkText('   ')).toEqual([]);
  });
});
