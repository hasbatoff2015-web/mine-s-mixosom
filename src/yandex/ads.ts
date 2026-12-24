/**
 * Client-side Yandex fullscreen ads. Callbacks are not a signed server receipt.
 * onRewarded is the only rewarded success signal; onClose alone never grants.
 */

export interface FullscreenAdvCallbacks {
  onOpen?: () => void;
  onClose?: (wasShown: boolean) => void;
  onError?: (error: unknown) => void;
}

export interface RewardedVideoCallbacks {
  onOpen?: () => void;
  onRewarded?: () => void;
  onClose?: (wasShown?: boolean) => void;
  onError?: (error: unknown) => void;
}

export interface YandexAdvApi {
  showFullscreenAdv?(options: { callbacks: FullscreenAdvCallbacks }): void;
  showRewardedVideo?(options: { callbacks: RewardedVideoCallbacks }): void;
}

export type InterstitialResult =
  | { readonly status: 'shown' }
  | { readonly status: 'not_shown' }
  | { readonly status: 'error' }
  | { readonly status: 'unavailable' }
  | { readonly status: 'timeout' };

export type RewardedResult =
  | { readonly status: 'rewarded' }
  | { readonly status: 'cancelled' }
  | { readonly status: 'error' }
  | { readonly status: 'unavailable' }
  | { readonly status: 'timeout' };

export interface AdCallOptions {
  readonly timeoutMs?: number;
}

export function showFullscreenAdv(adv: YandexAdvApi | undefined, options: AdCallOptions = {}): Promise<InterstitialResult> {
  if (!adv?.showFullscreenAdv) return Promise.resolve({ status: 'unavailable' });
  return new Promise((resolve) => {
    let settled = false;
    const finish = (result: InterstitialResult): void => {
      if (settled) return;
      settled = true;
      if (timer !== undefined) clearTimeout(timer);
      resolve(result);
    };
    const timeoutMs = options.timeoutMs ?? 0;
    const timer = timeoutMs > 0 ? setTimeout(() => finish({ status: 'timeout' }), timeoutMs) : undefined;
    try {
      adv.showFullscreenAdv!({
        callbacks: {
          onClose: (wasShown) => finish(wasShown ? { status: 'shown' } : { status: 'not_shown' }),
          onError: () => finish({ status: 'error' }),
        },
      });
    } catch {
      finish({ status: 'error' });
    }
  });
}

export function showRewardedVideo(adv: YandexAdvApi | undefined, options: AdCallOptions = {}): Promise<RewardedResult> {
  if (!adv?.showRewardedVideo) return Promise.resolve({ status: 'unavailable' });
  return new Promise((resolve) => {
    let rewarded = false;
    let settled = false;
    const finish = (result: RewardedResult): void => {
      if (settled) return;
      settled = true;
      if (timer !== undefined) clearTimeout(timer);
      resolve(result);
    };
    const timeoutMs = options.timeoutMs ?? 0;
    const timer = timeoutMs > 0
      ? setTimeout(() => finish(rewarded ? { status: 'rewarded' } : { status: 'timeout' }), timeoutMs)
      : undefined;
    try {
      adv.showRewardedVideo!({
        callbacks: {
          onRewarded: () => {
            rewarded = true;
          },
          onClose: () => finish(rewarded ? { status: 'rewarded' } : { status: 'cancelled' }),
          onError: () => finish(rewarded ? { status: 'rewarded' } : { status: 'error' }),
        },
      });
    } catch {
      finish({ status: 'error' });
    }
  });
}
