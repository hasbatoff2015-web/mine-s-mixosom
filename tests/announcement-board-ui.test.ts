/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it } from 'vitest';
import { GameUI } from '../src/ui/GameUI';

const BOARD = '11111111-1111-4111-8111-111111111111';

afterEach(() => {
  document.body.replaceChildren();
});

function mount(): GameUI {
  const host = document.createElement('div');
  const root = document.createElement('div');
  host.append(root);
  document.body.append(host);
  return new GameUI(root);
}

function choosePng(): void {
  const input = document.querySelector<HTMLInputElement>('[data-announcement="file"]')!;
  const file = new File([Uint8Array.from([1, 2, 3, 4])], 'photo.png', { type: 'image/png' });
  Object.defineProperty(input, 'files', { configurable: true, value: [file] });
  input.dispatchEvent(new Event('change'));
}

describe('announcement board editor status', () => {
  it('keeps the publish result after the buttons leave the busy state', async () => {
    const ui = mount();
    ui.openAnnouncement({
      boardId: BOARD,
      mode: 'edit',
      imageUrl: null,
      onPublish: async () => ({ ok: false, message: 'Не удалось сохранить изображение.' }),
      onClear: async () => ({ ok: true, message: 'Изображение удалено.' }),
      onClose: () => undefined,
    });
    choosePng();
    document.querySelector<HTMLButtonElement>('[data-announcement="publish"]')!.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    const status = document.querySelector('[data-announcement="status"]')!;
    expect(status.textContent).toBe('Не удалось сохранить изображение.');
    expect(document.querySelector<HTMLButtonElement>('[data-announcement="publish"]')!.disabled).toBe(false);
  });

  it('keeps the clear result after the buttons leave the busy state', async () => {
    const ui = mount();
    ui.openAnnouncement({
      boardId: BOARD,
      mode: 'edit',
      imageUrl: 'https://example.test/announcement.png',
      onPublish: async () => ({ ok: true, message: 'Изображение опубликовано.' }),
      onClear: async () => ({ ok: false, message: 'Не удалось удалить изображение.' }),
      onClose: () => undefined,
    });
    document.querySelector<HTMLButtonElement>('[data-announcement="clear"]')!.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(document.querySelector('[data-announcement="status"]')!.textContent).toBe('Не удалось удалить изображение.');
    expect(document.querySelector<HTMLButtonElement>('[data-announcement="clear"]')!.disabled).toBe(false);
  });
});
