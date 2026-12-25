import gameWikiMarkdown from '../content/gameWiki.ru.md?raw';

export const GAME_WIKI_MARKDOWN = gameWikiMarkdown;
export const GAME_WIKI_SECTION_COUNT = 20;

export interface GameWikiSection {
  readonly id: string;
  readonly title: string;
  readonly html: string;
  readonly searchText: string;
}

export interface GameWikiDocument {
  readonly introHtml: string;
  readonly introSearchText: string;
  readonly sections: readonly GameWikiSection[];
}

const HEADING_SECTION = /^##\s+(.+)$/;
const HEADING_SUB = /^###\s+(.+)$/;
const UNORDERED_ITEM = /^[-*]\s+(.+)$/;
const ORDERED_ITEM = /^\d+\.\s+(.+)$/;
const TABLE_ROW = /^\|(.+)\|$/;
const TABLE_DIVIDER = /^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?$/;
const HORIZONTAL_RULE = /^(?:-{3,}|\*{3,}|_{3,})$/;
const NUMBERED_TITLE = /^(\d+)\.\s+(.+)$/;

export function escapeWikiHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderWikiInline(value: string): string {
  const escaped = escapeWikiHtml(value);
  const withCode = escaped.replace(/`([^`]+)`/g, '<code>$1</code>');
  return withCode.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
}

export function parseGameWiki(markdown: string): GameWikiDocument {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const introLines: string[] = [];
  const sections: GameWikiSection[] = [];
  let index = 0;

  while (index < lines.length && !HEADING_SECTION.test(lines[index] ?? '')) {
    const line = lines[index] ?? '';
    if (!/^#\s+/.test(line)) introLines.push(line);
    index += 1;
  }

  while (index < lines.length) {
    const headingMatch = HEADING_SECTION.exec(lines[index] ?? '');
    if (!headingMatch) {
      index += 1;
      continue;
    }
    const title = headingMatch[1]?.trim() ?? '';
    index += 1;
    const body: string[] = [];
    while (index < lines.length && !HEADING_SECTION.test(lines[index] ?? '')) {
      body.push(lines[index] ?? '');
      index += 1;
    }
    if (title === 'Содержание') continue;
    sections.push(buildSection(title, body, sections.length));
  }

  const introHtml = renderWikiBlocks(introLines);
  return {
    introHtml,
    introSearchText: plainWikiText(introLines.join('\n')),
    sections,
  };
}

export function gameWikiSectionIdsAreUnique(sections: readonly GameWikiSection[]): boolean {
  const ids = sections.map((section) => section.id);
  return ids.every((id) => id.length > 0) && new Set(ids).size === ids.length;
}

export function filterGameWikiSections(
  sections: readonly GameWikiSection[],
  query: string,
): GameWikiSection[] {
  const needle = query.trim().toLocaleLowerCase('ru');
  if (!needle) return [...sections];
  return sections.filter((section) => section.searchText.includes(needle));
}

export function gameWikiArticleHtml(document: GameWikiDocument): string {
  const intro = document.introHtml
    ? `<div class="wiki-intro" data-wiki-intro>${document.introHtml}</div>`
    : '';
  const sections = document.sections.map((section) => `
    <section class="wiki-section" id="${escapeWikiHtml(section.id)}" data-wiki-section="${escapeWikiHtml(section.id)}">
      <h2>${renderWikiInline(section.title)}</h2>
      ${section.html}
    </section>`).join('');
  return `${intro}<p class="wiki-empty" data-wiki-empty hidden>Разделы не найдены</p>${sections}`;
}

export function gameWikiTocHtml(sections: readonly GameWikiSection[]): string {
  return sections.map((section) => `
    <button type="button" class="wiki-toc-item" data-wiki-target="${escapeWikiHtml(section.id)}">${escapeWikiHtml(section.title)}</button>`).join('');
}

export function gameWikiSelectHtml(sections: readonly GameWikiSection[]): string {
  const options = sections.map((section) =>
    `<option value="${escapeWikiHtml(section.id)}">${escapeWikiHtml(section.title)}</option>`).join('');
  return `<label class="wiki-toc-select-label"><span>Раздел</span><select class="wiki-toc-select" data-wiki-select>${options}</select></label>`;
}

export const GAME_WIKI_DOCUMENT = parseGameWiki(GAME_WIKI_MARKDOWN);

function buildSection(title: string, body: readonly string[], fallbackIndex: number): GameWikiSection {
  const numbered = NUMBERED_TITLE.exec(title);
  const id = numbered ? `wiki-section-${numbered[1]}` : `wiki-section-${fallbackIndex + 1}`;
  return {
    id,
    title,
    html: renderWikiBlocks(body),
    searchText: plainWikiText(`${title}\n${body.join('\n')}`),
  };
}

function renderWikiBlocks(lines: readonly string[]): string {
  const html: string[] = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index] ?? '';
    if (!line.trim()) {
      index += 1;
      continue;
    }
    if (HORIZONTAL_RULE.test(line.trim())) {
      html.push('<hr />');
      index += 1;
      continue;
    }
    const subheading = HEADING_SUB.exec(line);
    if (subheading) {
      html.push(`<h3>${renderWikiInline(subheading[1] ?? '')}</h3>`);
      index += 1;
      continue;
    }
    if (isTableStart(lines, index)) {
      const table = readTable(lines, index);
      html.push(table.html);
      index = table.nextIndex;
      continue;
    }
    if (UNORDERED_ITEM.test(line)) {
      const list = readList(lines, index, UNORDERED_ITEM, 'ul');
      html.push(list.html);
      index = list.nextIndex;
      continue;
    }
    if (ORDERED_ITEM.test(line)) {
      const list = readList(lines, index, ORDERED_ITEM, 'ol');
      html.push(list.html);
      index = list.nextIndex;
      continue;
    }
    const paragraph: string[] = [];
    while (index < lines.length) {
      const current = lines[index] ?? '';
      if (!current.trim() || isBlockStart(lines, index)) break;
      paragraph.push(current.trim());
      index += 1;
    }
    if (paragraph.length > 0) html.push(`<p>${renderWikiInline(paragraph.join(' '))}</p>`);
  }
  return html.join('');
}

function isBlockStart(lines: readonly string[], index: number): boolean {
  const line = lines[index] ?? '';
  return HEADING_SUB.test(line)
    || HORIZONTAL_RULE.test(line.trim())
    || UNORDERED_ITEM.test(line)
    || ORDERED_ITEM.test(line)
    || isTableStart(lines, index);
}

function isTableStart(lines: readonly string[], index: number): boolean {
  const header = lines[index] ?? '';
  const divider = lines[index + 1] ?? '';
  return TABLE_ROW.test(header.trim()) && TABLE_DIVIDER.test(divider.trim());
}

function readTable(lines: readonly string[], start: number): { html: string; nextIndex: number } {
  const headerCells = splitTableRow(lines[start] ?? '');
  const alignments = splitTableRow(lines[start + 1] ?? '').map(tableAlignment);
  const rows: string[][] = [];
  let index = start + 2;
  while (index < lines.length && TABLE_ROW.test((lines[index] ?? '').trim())) {
    rows.push(splitTableRow(lines[index] ?? ''));
    index += 1;
  }
  const head = headerCells.map((cell, cellIndex) =>
    `<th${alignAttr(alignments[cellIndex])}>${renderWikiInline(cell)}</th>`).join('');
  const body = rows.map((row) => `<tr>${headerCells.map((_, cellIndex) =>
    `<td${alignAttr(alignments[cellIndex])}>${renderWikiInline(row[cellIndex] ?? '')}</td>`).join('')}</tr>`).join('');
  return {
    html: `<div class="wiki-table-wrap"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`,
    nextIndex: index,
  };
}

function readList(
  lines: readonly string[],
  start: number,
  pattern: RegExp,
  tag: 'ul' | 'ol',
): { html: string; nextIndex: number } {
  const items: string[] = [];
  let index = start;
  while (index < lines.length) {
    const match = pattern.exec(lines[index] ?? '');
    if (!match) break;
    items.push(`<li>${renderWikiInline(match[1] ?? '')}</li>`);
    index += 1;
  }
  return { html: `<${tag}>${items.join('')}</${tag}>`, nextIndex: index };
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

function tableAlignment(cell: string): 'left' | 'right' | 'center' | undefined {
  const value = cell.trim();
  const left = value.startsWith(':');
  const right = value.endsWith(':');
  if (left && right) return 'center';
  if (right) return 'right';
  if (left) return 'left';
  return undefined;
}

function alignAttr(alignment: 'left' | 'right' | 'center' | undefined): string {
  return alignment ? ` style="text-align:${alignment}"` : '';
}

function plainWikiText(value: string): string {
  return value
    .replace(/[`*]/g, '')
    .replace(/\|/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleLowerCase('ru');
}
