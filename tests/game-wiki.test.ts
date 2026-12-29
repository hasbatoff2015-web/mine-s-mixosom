import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  GAME_WIKI_DOCUMENT,
  GAME_WIKI_MARKDOWN,
  GAME_WIKI_SECTION_COUNT,
  escapeWikiHtml,
  filterGameWikiSections,
  gameWikiArticleHtml,
  gameWikiSectionIdsAreUnique,
  gameWikiTocHtml,
  parseGameWiki,
  renderWikiInline,
} from '../src/ui/gameWiki';

const SOURCE = readFileSync('src/content/gameWiki.ru.md', 'utf8');
const SECTION_TITLES = [
  '1. Первые шаги',
  '2. Игровые режимы',
  '3. Выживание, добыча и крафт',
  '4. Руды и развитие экипировки',
  '5. Оружие, броня и бой',
  '6. Особые предметы и зелья',
  '7. Стол зачарования',
  '8. Животные, монстры и питомцы',
  '9. Пекло и портал',
  '10. Титановый мутант',
  '11. Сундук события',
  '12. Авто-шахты',
  '13. Кланы',
  '14. Мегакоины и экономика',
  '15. Аукцион и обмен',
  '16. Приваты и защита базы',
  '17. Телепортация и друзья',
  '18. Дуэли',
  '19. Коллекционные картины',
  '20. Быстрые советы и команды',
] as const;

describe('game wiki renderer', () => {
  it('keeps the player wiki source intact and exposes all 20 sections', () => {
    expect(GAME_WIKI_MARKDOWN).toBe(SOURCE);
    expect(GAME_WIKI_DOCUMENT.sections).toHaveLength(GAME_WIKI_SECTION_COUNT);
    expect(GAME_WIKI_DOCUMENT.sections.map((section) => section.title)).toEqual([...SECTION_TITLES]);
    expect(GAME_WIKI_DOCUMENT.sections.some((section) => section.title === 'Содержание')).toBe(false);
    expect(gameWikiSectionIdsAreUnique(GAME_WIKI_DOCUMENT.sections)).toBe(true);
    expect(GAME_WIKI_DOCUMENT.sections.map((section) => section.id)).toEqual(
      SECTION_TITLES.map((_, index) => `wiki-section-${index + 1}`),
    );
  });

  it('builds headings, table of contents and article markup from the source', () => {
    const toc = gameWikiTocHtml(GAME_WIKI_DOCUMENT.sections);
    const article = gameWikiArticleHtml(GAME_WIKI_DOCUMENT);
    for (const title of SECTION_TITLES) {
      expect(toc).toContain(title);
      expect(article).toContain(`<h2>${title}</h2>`);
    }
    expect(article).toContain('Добро пожаловать в MegaCraft Online');
    expect(article).toContain('data-wiki-empty hidden>Разделы не найдены</p>');
    expect(article).not.toContain('<h2>Содержание</h2>');
    expect(article).toContain('<h3>Анархия</h3>');
    expect(article).toContain('<h3>Как зачаровать предмет</h3>');
  });

  it('renders tables, lists, emphasis and inline code without dropping rows', () => {
    const article = gameWikiArticleHtml(GAME_WIKI_DOCUMENT);
    expect(article).toContain('<table>');
    expect(article).toContain('<th>Материал</th>');
    expect(article).toContain('<td>Титан</td>');
    expect(article).toContain('>0,05%</td>');
    expect(article).toContain('>80 000</td>');
    expect(article).toContain('<td>Страж Пекла</td>');
    expect(article).toContain('<ul>');
    expect(article).toContain('<ol>');
    expect(article).toContain('<strong>Анархия</strong>');
    expect(article).toContain('<code>/balance</code>');
    expect(article).toContain('<code>/ah</code>');
    expect(SOURCE).toContain('| Титановая руда | 0,05% |');
    expect(article.split('<tr>').length - 1).toBeGreaterThanOrEqual(30);
  });

  it('escapes raw HTML from markdown instead of executing it', () => {
    const parsed = parseGameWiki([
      '# Title',
      '',
      'Intro <script>alert(1)</script>',
      '',
      '## Содержание',
      '',
      '1. Hidden',
      '',
      '## 1. Safe',
      '',
      'Text with <img src=x onerror=alert(1)> and **жирный**.',
      '',
      '- пункт `<b>код</b>`',
    ].join('\n'));
    const html = gameWikiArticleHtml(parsed);
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('<code>&lt;b&gt;код&lt;/b&gt;</code>');
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img ');
    expect(escapeWikiHtml('<em>"x"</em>')).toBe('&lt;em&gt;&quot;x&quot;&lt;/em&gt;');
    expect(renderWikiInline('**<i>нет</i>**')).toBe('<strong>&lt;i&gt;нет&lt;/i&gt;</strong>');
  });

  it('filters sections by search and restores them after clearing the query', () => {
    const clans = filterGameWikiSections(GAME_WIKI_DOCUMENT.sections, 'знамён');
    expect(clans.map((section) => section.title)).toEqual(['13. Кланы']);
    expect(filterGameWikiSections(GAME_WIKI_DOCUMENT.sections, 'обсидиановый каркас').map((section) => section.title)).toEqual(['9. Пекло и портал']);
    expect(filterGameWikiSections(GAME_WIKI_DOCUMENT.sections, '   ')).toHaveLength(GAME_WIKI_SECTION_COUNT);
    expect(filterGameWikiSections(GAME_WIKI_DOCUMENT.sections, '')).toHaveLength(GAME_WIKI_SECTION_COUNT);
    expect(filterGameWikiSections(GAME_WIKI_DOCUMENT.sections, 'xyz-нет-такого-раздела')).toEqual([]);
  });
});
