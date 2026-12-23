import { describe, expect, it } from 'vitest';
import {
  AFK_AFTER_MS,
  AFK_KICK_AFTER_MS,
  COMBAT_TAG_MS,
  DISCONNECT_GRACE_MS,
  INTERSTITIAL_INTERVAL_MS,
  isAfk,
  shouldAfkKick,
} from '../shared/playerLifecycle';
import { PVP_DURATION_MS } from '../shared/playerRules';
import { ACTIVE_PLAY_AFK_MS } from '../server/services/activePlaytime';
import { inputShowsActivity } from '../server/services/playerActivity';
import { showFullscreenAdv, showRewardedVideo } from '../src/yandex/ads';
import { InterstitialScheduler, PlayingIntervalClock } from '../src/yandex/interstitialScheduler';
import { RewardedSession, rewardedSkinStillBound } from '../src/yandex/rewardedSession';

const idle = {
  forward: 0,
  right: 0,
  jump: false,
  sneak: false,
  sprint: false,
  descend: false,
  flySprint: false,
  mining: false,
  use: false,
  selectedSlot: 0,
  vehicleForward: 0,
  yaw: 0,
  pitch: 0,
};

describe('player lifecycle constants and activity', () => {
  it('keeps one shared timer set and aligns combat tag plus clan AFK', () => {
    expect(AFK_AFTER_MS).toBe(240_000);
    expect(AFK_KICK_AFTER_MS).toBe(600_000);
    expect(DISCONNECT_GRACE_MS).toBe(300_000);
    expect(COMBAT_TAG_MS).toBe(15_000);
    expect(INTERSTITIAL_INTERVAL_MS).toBe(600_000);
    expect(PVP_DURATION_MS).toBe(COMBAT_TAG_MS);
    expect(ACTIVE_PLAY_AFK_MS).toBe(AFK_AFTER_MS);
    expect(isAfk(0, 239_999)).toBe(false);
    expect(isAfk(0, 240_000)).toBe(true);
    expect(shouldAfkKick(0, 599_999)).toBe(false);
    expect(shouldAfkKick(0, 600_000)).toBe(true);
  });

  it('ignores repeated idle input and counts look, move and mining', () => {
    expect(inputShowsActivity(idle, idle)).toBe(false);
    expect(inputShowsActivity(idle, { ...idle, yaw: 0.2 })).toBe(true);
    expect(inputShowsActivity(idle, { ...idle, pitch: -0.1 })).toBe(true);
    expect(inputShowsActivity(idle, { ...idle, forward: 1 })).toBe(true);
    expect(inputShowsActivity(idle, { ...idle, mining: true })).toBe(true);
    expect(inputShowsActivity(idle, { ...idle, selectedSlot: 2 })).toBe(true);
  });
});

describe('ads callbacks and interstitial cadence', () => {
  it('does not treat interstitial wasShown=false as a successful impression', async () => {
    const result = await showFullscreenAdv({
      showFullscreenAdv: ({ callbacks }) => callbacks.onClose?.(false),
    });
    expect(result.status).toBe('not_shown');
  });

  it('grants rewarded only after onRewarded, not after close alone', async () => {
    const cancelled = await showRewardedVideo({
      showRewardedVideo: ({ callbacks }) => callbacks.onClose?.(true),
    });
    expect(cancelled.status).toBe('cancelled');
    const rewarded = await showRewardedVideo({
      showRewardedVideo: ({ callbacks }) => {
        callbacks.onRewarded?.();
        callbacks.onClose?.(true);
      },
    });
    expect(rewarded.status).toBe('rewarded');
  });

  it('keeps one pending interstitial and restarts the interval after rewarded', () => {
    const scheduler = new InterstitialScheduler();
    scheduler.noteActive(INTERSTITIAL_INTERVAL_MS, true);
    scheduler.noteActive(INTERSTITIAL_INTERVAL_MS, true);
    expect(scheduler.pending).toBe(true);
    expect(scheduler.canShow(1, {
      playing: true,
      combatTagged: true,
      dead: false,
      respawning: false,
      loading: false,
      adOpen: false,
      critical: false,
      afk: false,
    })).toBe(false);
    expect(scheduler.pending).toBe(true);
    scheduler.markFailed(10);
    expect(scheduler.canShow(11, {
      playing: true,
      combatTagged: false,
      dead: false,
      respawning: false,
      loading: false,
      adOpen: false,
      critical: false,
      afk: false,
    })).toBe(false);
    scheduler.markRewardedClosed(20);
    expect(scheduler.pending).toBe(false);
    expect(scheduler.activeMs).toBe(0);
  });

  it('consumes one rewarded grant per request', () => {
    const session = new RewardedSession('req-1', 'skin', 'skin-a');
    expect(session.takeGrant()).toBe(false);
    expect(session.noteRewarded()).toBe(true);
    expect(session.noteRewarded()).toBe(false);
    expect(session.takeGrant()).toBe(true);
    expect(session.takeGrant()).toBe(false);
  });

  it('lets a cancelled rewarded session retry without completing the next one', async () => {
    const cancelled = await showRewardedVideo({
      showRewardedVideo: ({ callbacks }) => callbacks.onClose?.(true),
    });
    expect(cancelled.status).toBe('cancelled');
    const first = new RewardedSession('req-skin-1', 'skin', 'skin-a');
    first.noteClosed();
    expect(first.takeGrant()).toBe(false);

    const timedOut = await showRewardedVideo({
      showRewardedVideo: () => undefined,
    }, { timeoutMs: 20 });
    expect(timedOut.status).toBe('timeout');

    const second = new RewardedSession('req-skin-2', 'skin', 'skin-a');
    expect(first.noteRewarded()).toBe(false);
    expect(second.noteRewarded()).toBe(true);
    expect(second.takeGrant()).toBe(true);
    expect(first.takeGrant()).toBe(false);
  });

  it('does not count hidden-tab gaps as active interstitial time', () => {
    const clock = new PlayingIntervalClock();
    const scheduler = new InterstitialScheduler();
    let now = 1_000;
    scheduler.noteActive(clock.sample(now, true), true);
    now += 16;
    scheduler.noteActive(clock.sample(now, true), true);
    expect(scheduler.activeMs).toBe(16);
    scheduler.noteActive(clock.sample(now, false), false);
    now += 60_000;
    scheduler.noteActive(clock.sample(now, true), true);
    expect(scheduler.activeMs).toBe(16);
    now += 3_600_000;
    scheduler.noteActive(clock.sample(now, true), true);
    expect(scheduler.activeMs).toBe(16 + 250);
  });

  it('does not grant a rewarded skin after the selector session or skin changes', () => {
    expect(rewardedSkinStillBound({
      rewarded: true,
      selectorOpen: true,
      sameSession: true,
      selectedSkinId: 'skin-a',
      requestSkinId: 'skin-a',
    })).toBe(true);
    expect(rewardedSkinStillBound({
      rewarded: true,
      selectorOpen: true,
      sameSession: true,
      selectedSkinId: 'skin-b',
      requestSkinId: 'skin-a',
    })).toBe(false);
    expect(rewardedSkinStillBound({
      rewarded: true,
      selectorOpen: false,
      sameSession: false,
      selectedSkinId: 'skin-a',
      requestSkinId: 'skin-a',
    })).toBe(false);
  });

  it('recovers from an SDK hang without granting a reward', async () => {
    const hung = await showRewardedVideo({
      showRewardedVideo: () => undefined,
    }, { timeoutMs: 20 });
    expect(hung.status).toBe('timeout');
    const interstitial = await showFullscreenAdv({
      showFullscreenAdv: () => undefined,
    }, { timeoutMs: 20 });
    expect(interstitial.status).toBe('timeout');
  });
});
