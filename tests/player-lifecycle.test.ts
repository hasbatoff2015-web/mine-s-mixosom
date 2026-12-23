import { describe, expect, it } from 'vitest';
import {
  AFK_AFTER_MS,
  AFK_KICK_AFTER_MS,
  COMBAT_TAG_MS,
  DISCONNECT_GRACE_MS,
  GOLDEN_TOOL_ITEM_IDS,
  INTERSTITIAL_INTERVAL_MS,
  REWARDED_TOOL_OFFER_ACCEPT_MS,
  REWARDED_TOOL_OFFER_INTERVAL_MS,
  isAfk,
  pickGoldenToolItemId,
  shouldAfkKick,
} from '../shared/playerLifecycle';
import { PVP_DURATION_MS } from '../shared/playerRules';
import { ACTIVE_PLAY_AFK_MS } from '../server/services/activePlaytime';
import { inputShowsActivity, isTechnicalClientMessage } from '../server/services/playerActivity';
import { RewardedToolOfferClient } from '../src/yandex/rewardedToolOfferClient';
import { rewardedToolOfferButtonLabel, rewardedToolOfferHudHtml, rewardedToolOfferModel } from '../src/ui/rewardedToolOfferHud';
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
    expect(REWARDED_TOOL_OFFER_INTERVAL_MS).toBe(600_000);
    expect(REWARDED_TOOL_OFFER_ACCEPT_MS).toBe(60_000);
    expect(GOLDEN_TOOL_ITEM_IDS).toEqual([
      'golden_pickaxe',
      'golden_axe',
      'golden_shovel',
      'golden_hoe',
      'golden_sword',
    ]);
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

  it('treats ping, view, pose, join, auth and rewarded packets as technical', () => {
    expect(isTechnicalClientMessage('ping')).toBe(true);
    expect(isTechnicalClientMessage('view')).toBe(true);
    expect(isTechnicalClientMessage('pose_resync')).toBe(true);
    expect(isTechnicalClientMessage('join')).toBe(true);
    expect(isTechnicalClientMessage('auth_link')).toBe(true);
    expect(isTechnicalClientMessage('rewarded_tool')).toBe(true);
    expect(isTechnicalClientMessage('chat')).toBe(false);
    expect(isTechnicalClientMessage('break_block')).toBe(false);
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
    expect(scheduler.canShow(1, {
      playing: true,
      combatTagged: false,
      dead: false,
      respawning: false,
      loading: false,
      adOpen: false,
      critical: false,
      afk: false,
      offerOpen: true,
    })).toBe(false);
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

  it('does not grant a rewarded view after onError', async () => {
    const failed = await showRewardedVideo({
      showRewardedVideo: ({ callbacks }) => callbacks.onError?.(new Error('sdk')),
    });
    expect(failed.status).toBe('error');
  });
});

describe('rewarded golden tool offer client', () => {
  it('shows the server item, starts at 01:00 and hides after expiry', () => {
    const client = new RewardedToolOfferClient();
    expect(client.receiveOffer({
      requestId: 'req-tool-1',
      itemId: 'golden_axe',
      expiresAt: 61_000,
      serverNow: 1_000,
    })).toBe(true);
    expect(client.countdownLabel(1_000)).toBe('01:00');
    expect(client.countdownLabel(1_500)).toBe('01:00');
    expect(client.remainingMs(31_000)).toBe(30_000);
    expect(client.countdownLabel(31_000)).toBe('00:30');
    expect(client.remainingMs(1_000 + 12_000)).toBe(48_000);
    expect(client.expired(61_000)).toBe(true);
    const html = rewardedToolOfferHudHtml(rewardedToolOfferModel('golden_axe', '/icons/golden_axe.png', '01:00'));
    expect(html).toContain('golden_axe.png');
    expect(html).toContain('Золотой топор');
    expect(html).toContain('01:00');
    expect(html).toContain(rewardedToolOfferButtonLabel('Золотой топор'));
    expect(html).toContain('Реклама');
    expect(html).toContain('rewarded-tool-frame');
  });

  it('does not present over loading, death or blocking UI, and never auto-starts an ad', () => {
    const client = new RewardedToolOfferClient();
    client.receiveOffer({
      requestId: 'req-tool-2',
      itemId: 'golden_pickaxe',
      expiresAt: 70_000,
      serverNow: 10_000,
    });
    expect(client.canPresent({
      playing: false,
      loading: true,
      dead: false,
      blocking: false,
      adOpen: false,
    }, 10_000)).toBe(false);
    expect(client.canPresent({
      playing: true,
      loading: false,
      dead: true,
      blocking: false,
      adOpen: false,
    }, 10_000)).toBe(false);
    expect(client.beginAccept()).toBe('req-tool-2');
    expect(client.confirmAccept('req-tool-2')).toBe(true);
    expect(client.beginAccept()).toBeUndefined();
    expect(client.takeClaim('req-tool-2')).toBe(true);
    expect(client.takeClaim('req-tool-2')).toBe(false);
  });

  it('ignores a late rewarded callback from a previous request', () => {
    const client = new RewardedToolOfferClient();
    client.receiveOffer({
      requestId: 'req-old-tool',
      itemId: 'golden_hoe',
      expiresAt: 80_000,
      serverNow: 20_000,
    });
    expect(client.beginAccept()).toBe('req-old-tool');
    expect(client.confirmAccept('req-old-tool')).toBe(true);
    client.close('req-old-tool');
    client.receiveOffer({
      requestId: 'req-new-tool',
      itemId: 'golden_sword',
      expiresAt: 90_000,
      serverNow: 30_000,
    });
    expect(client.noteRewarded('req-old-tool')).toBe(false);
    expect(client.takeClaim('req-old-tool')).toBe(false);
    expect(client.beginAccept()).toBe('req-new-tool');
    expect(client.confirmAccept('req-new-tool')).toBe(true);
    expect(client.takeClaim('req-new-tool')).toBe(true);
  });

  it('keeps accepting through local expiry and ignores a late reply for another request', () => {
    const client = new RewardedToolOfferClient();
    client.receiveOffer({
      requestId: 'req-accept-race',
      itemId: 'golden_pickaxe',
      expiresAt: 61_000,
      serverNow: 1_000,
    });
    expect(client.beginAccept()).toBe('req-accept-race');
    expect(client.expired(61_000)).toBe(false);
    expect(client.canPresent({
      playing: true,
      loading: false,
      dead: false,
      blocking: false,
      adOpen: false,
    }, 61_000)).toBe(false);
    expect(client.confirmAccept('req-other')).toBe(false);
    expect(client.confirmAccept('req-accept-race')).toBe(true);
    expect(client.acceptedRequestId).toBe('req-accept-race');
  });

  it('releases a failed claim so a new offer and interstitial can proceed', () => {
    const client = new RewardedToolOfferClient();
    const scheduler = new InterstitialScheduler();
    scheduler.noteActive(INTERSTITIAL_INTERVAL_MS, true);
    client.receiveOffer({
      requestId: 'req-claim-fail',
      itemId: 'golden_axe',
      expiresAt: 70_000,
      serverNow: 10_000,
    });
    expect(client.beginAccept()).toBe('req-claim-fail');
    expect(client.confirmAccept('req-claim-fail')).toBe(true);
    expect(client.takeClaim('req-claim-fail')).toBe(true);
    expect(client.finishClaim('req-claim-fail')).toBe(true);
    expect(client.offer).toBeUndefined();
    expect(client.acceptedRequestId).toBeUndefined();
    expect(scheduler.canShow(20, {
      playing: true,
      combatTagged: false,
      dead: false,
      respawning: false,
      loading: false,
      adOpen: false,
      critical: false,
      afk: false,
      offerOpen: client.offer !== undefined,
    })).toBe(true);

    expect(client.receiveOffer({
      requestId: 'req-claim-next',
      itemId: 'golden_sword',
      expiresAt: 90_000,
      serverNow: 30_000,
    })).toBe(true);
    expect(client.finishClaim('req-claim-fail')).toBe(false);
    expect(client.close('req-claim-fail')).toBeUndefined();
    expect(client.offer?.requestId).toBe('req-claim-next');
    expect(client.beginAccept()).toBe('req-claim-next');
    expect(client.confirmAccept('req-claim-next')).toBe(true);
    expect(client.takeClaim('req-claim-fail')).toBe(false);
    expect(client.takeClaim('req-claim-next')).toBe(true);
  });

  it('does not let a late onRewarded from a previous session claim the next offer', () => {
    const first = new RewardedSession('req-late-1', 'tool');
    first.noteRewarded();
    first.noteClosed();
    expect(first.takeGrant()).toBe(true);

    const client = new RewardedToolOfferClient();
    client.receiveOffer({
      requestId: 'req-late-2',
      itemId: 'golden_hoe',
      expiresAt: 80_000,
      serverNow: 20_000,
    });
    expect(client.beginAccept()).toBe('req-late-2');
    expect(client.confirmAccept('req-late-2')).toBe(true);
    expect(first.noteRewarded()).toBe(false);
    expect(client.takeClaim('req-late-1')).toBe(false);
    expect(client.takeClaim('req-late-2')).toBe(true);
  });

  it('keeps interstitial blocked while accepting or claiming and releases it after timeout recovery', () => {
    const client = new RewardedToolOfferClient();
    const scheduler = new InterstitialScheduler();
    scheduler.noteActive(INTERSTITIAL_INTERVAL_MS, true);
    const canShow = () => scheduler.canShow(20, {
      playing: true,
      combatTagged: false,
      dead: false,
      respawning: false,
      loading: false,
      adOpen: false,
      critical: false,
      afk: false,
      offerOpen: client.holdsInterstitial(),
    });

    client.receiveOffer({
      requestId: 'req-hold-1',
      itemId: 'golden_axe',
      expiresAt: 70_000,
      serverNow: 10_000,
    });
    expect(canShow()).toBe(false);
    expect(client.beginAccept()).toBe('req-hold-1');
    expect(client.holdsInterstitial()).toBe(true);
    expect(canShow()).toBe(false);
    expect(client.confirmAccept('req-hold-1')).toBe(true);
    expect(canShow()).toBe(false);
    expect(client.takeClaim('req-hold-1')).toBe(true);
    expect(client.claimingRequestId).toBe('req-hold-1');
    expect(canShow()).toBe(false);
    expect(client.finishClaim('req-hold-1')).toBe(true);
    expect(client.holdsInterstitial()).toBe(false);
    expect(canShow()).toBe(true);

    client.receiveOffer({
      requestId: 'req-hold-2',
      itemId: 'golden_sword',
      expiresAt: 90_000,
      serverNow: 30_000,
    });
    expect(client.beginAccept()).toBe('req-hold-2');
    client.close('req-hold-2');
    expect(client.holdsInterstitial()).toBe(false);
    expect(canShow()).toBe(true);
    expect(client.confirmAccept('req-hold-1')).toBe(false);
    expect(client.finishClaim('req-hold-1')).toBe(false);

    client.receiveOffer({
      requestId: 'req-hold-3',
      itemId: 'golden_hoe',
      expiresAt: 95_000,
      serverNow: 40_000,
    });
    expect(client.resumeAccepted('req-hold-3')).toBe(true);
    expect(client.acceptedRequestId).toBe('req-hold-3');
    expect(client.holdsInterstitial()).toBe(true);
    expect(client.takeClaim('req-hold-3')).toBe(true);
    expect(client.finishClaim('req-hold-old')).toBe(false);
    expect(client.offer?.requestId).toBe('req-hold-3');
    expect(client.finishClaim('req-hold-3')).toBe(true);
    expect(canShow()).toBe(true);
  });

  it('releases interstitial after a successful claim, cancel, timeout close and disconnect', () => {
    const client = new RewardedToolOfferClient();
    const scheduler = new InterstitialScheduler();
    scheduler.noteActive(INTERSTITIAL_INTERVAL_MS, true);
    const canShow = () => scheduler.canShow(20, {
      playing: true,
      combatTagged: false,
      dead: false,
      respawning: false,
      loading: false,
      adOpen: false,
      critical: false,
      afk: false,
      offerOpen: client.holdsInterstitial(),
    });

    client.receiveOffer({
      requestId: 'req-ok-claim',
      itemId: 'golden_axe',
      expiresAt: 70_000,
      serverNow: 10_000,
    });
    expect(client.beginAccept()).toBe('req-ok-claim');
    expect(client.confirmAccept('req-ok-claim')).toBe(true);
    expect(client.takeClaim('req-ok-claim')).toBe(true);
    expect(canShow()).toBe(false);
    expect(client.finishClaim('req-ok-claim')).toBe(true);
    expect(client.holdsInterstitial()).toBe(false);
    expect(canShow()).toBe(true);

    client.receiveOffer({
      requestId: 'req-cancel',
      itemId: 'golden_sword',
      expiresAt: 80_000,
      serverNow: 20_000,
    });
    expect(canShow()).toBe(false);
    client.close('req-cancel');
    expect(client.holdsInterstitial()).toBe(false);
    expect(canShow()).toBe(true);
    expect(client.confirmAccept('req-cancel')).toBe(false);

    client.receiveOffer({
      requestId: 'req-timeout',
      itemId: 'golden_hoe',
      expiresAt: 90_000,
      serverNow: 30_000,
    });
    expect(client.beginAccept()).toBe('req-timeout');
    expect(canShow()).toBe(false);
    client.close('req-timeout');
    expect(client.holdsInterstitial()).toBe(false);
    expect(canShow()).toBe(true);
    expect(client.confirmAccept('req-timeout')).toBe(false);
    expect(client.resumeAccepted('req-timeout')).toBe(false);

    client.receiveOffer({
      requestId: 'req-disconnect',
      itemId: 'golden_pickaxe',
      expiresAt: 95_000,
      serverNow: 40_000,
    });
    expect(client.beginAccept()).toBe('req-disconnect');
    expect(client.confirmAccept('req-disconnect')).toBe(true);
    expect(client.takeClaim('req-disconnect')).toBe(true);
    client.close();
    expect(client.holdsInterstitial()).toBe(false);
    expect(canShow()).toBe(true);
    expect(client.finishClaim('req-disconnect')).toBe(false);
  });

  it('keeps claim recovery without blocking interstitial forever and ignores a late old reply', () => {
    const client = new RewardedToolOfferClient();
    const scheduler = new InterstitialScheduler();
    scheduler.noteActive(INTERSTITIAL_INTERVAL_MS, true);
    const canShow = () => scheduler.canShow(20, {
      playing: true,
      combatTagged: false,
      dead: false,
      respawning: false,
      loading: false,
      adOpen: false,
      critical: false,
      afk: false,
      offerOpen: client.holdsInterstitial(),
    });

    client.receiveOffer({
      requestId: 'req-lost-claim',
      itemId: 'golden_axe',
      expiresAt: 70_000,
      serverNow: 10_000,
    });
    expect(client.beginAccept()).toBe('req-lost-claim');
    expect(client.confirmAccept('req-lost-claim')).toBe(true);
    expect(client.takeClaim('req-lost-claim')).toBe(true);
    expect(canShow()).toBe(false);
    expect(client.releaseClaimHold('req-lost-claim')).toBe(true);
    expect(client.claimingRequestId).toBe('req-lost-claim');
    expect(client.holdsInterstitial()).toBe(false);
    expect(canShow()).toBe(true);
    expect(client.finishClaim('req-lost-claim')).toBe(true);
    expect(canShow()).toBe(true);

    client.receiveOffer({
      requestId: 'req-lost-next',
      itemId: 'golden_sword',
      expiresAt: 90_000,
      serverNow: 30_000,
    });
    expect(client.finishClaim('req-lost-claim')).toBe(false);
    expect(client.confirmAccept('req-lost-claim')).toBe(false);
    expect(client.offer?.requestId).toBe('req-lost-next');
    expect(canShow()).toBe(false);
  });

  it('picks only the five registered gold tools', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 5; i += 1) seen.add(pickGoldenToolItemId(() => i / 5));
    expect([...seen].sort()).toEqual([...GOLDEN_TOOL_ITEM_IDS].sort());
  });
});
