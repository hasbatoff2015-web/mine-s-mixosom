import { describe, expect, it } from 'vitest';
import { inferSystemChatStyle, isChatMessageStyle, isPinnedChatStyle } from '../shared/chat';
import { chatLineOpacity, CHAT_PINNED_VISIBLE_MS, CHAT_VISIBLE_MS } from '../src/chat/ChatLog';

describe('chat styles', () => {
  it('accepts the new color styles and infers event spawn separately', () => {
    expect(isChatMessageStyle('spawn')).toBe(true);
    expect(isChatMessageStyle('nope')).toBe(false);
    expect(inferSystemChatStyle('Сундук события появился. Сундук открыт!')).toBe('spawn');
    expect(inferSystemChatStyle('Через 5 мин появится сундук события с редким лутом!')).toBe('event');
    expect(inferSystemChatStyle('Титановый мутант появился на арене!')).toBe('boss');
    expect(isPinnedChatStyle('social')).toBe(true);
    expect(isPinnedChatStyle('presence')).toBe(false);
  });

  it('keeps pinned lines visible longer than ordinary chat', () => {
    expect(chatLineOpacity(CHAT_VISIBLE_MS, false)).toBe(1);
    expect(chatLineOpacity(CHAT_VISIBLE_MS + 1, false)).toBeLessThan(1);
    expect(chatLineOpacity(CHAT_VISIBLE_MS + 1, true)).toBe(1);
    expect(chatLineOpacity(CHAT_PINNED_VISIBLE_MS, true)).toBe(1);
  });
});
