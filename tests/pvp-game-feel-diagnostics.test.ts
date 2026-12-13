import { describe, expect, it } from 'vitest';
import { PvpDiagnosticsCollector } from '../src/net/pvpDiagnostics';

describe('Stage 4 PvP game feel diagnostics', () => {
  it('stays inert when disabled and never mutates feel counters', () => {
    const diag = new PvpDiagnosticsCollector({ enabled: false });
    diag.noteClickToSwing(4.2);
    diag.noteConfirmToFeedback(0.4);
    diag.noteHurtFlashAlignment(-85);
    diag.noteDuplicateEffect('sound');
    diag.noteDuplicateEffect('hurtFlash');
    diag.noteDuplicateEffect('swing');
    diag.noteFalseConfirm();
    diag.noteLostConfirm();
    diag.noteHitConfirmation('fullDamage');
    diag.noteHitConfirmation('critical');

    const report = diag.snapshot(100);
    expect(report.feel.clickToSwingMs.count).toBe(0);
    expect(report.feel.clickToSendMs.count).toBe(0);
    expect(report.feel.clickToConfirmMs.count).toBe(0);
    expect(report.feel.confirmToFeedbackMs.count).toBe(0);
    expect(report.feel.hurtFlashVsKnockbackMs.count).toBe(0);
    expect(report.feel.duplicateEffects).toEqual({ sound: 0, hurtFlash: 0, swing: 0 });
    expect(report.feel.falseConfirms).toBe(0);
    expect(report.feel.lostConfirms).toBe(0);
    expect(report.feel.confirmations).toEqual({
      fullDamage: 0,
      partialDamage: 0,
      swordBlocked: 0,
      critical: 0,
      kills: 0,
      noDamage: 0,
    });
  });

  it('correlates click -> swing -> send -> confirm -> feedback and hurt flash alignment', () => {
    const diag = new PvpDiagnosticsCollector({ enabled: true });
    diag.reset(1000);

    diag.noteClickToSwing(6.5);
    diag.noteAttackAttempt({
      click: {
        id: 11,
        source: 'mouse',
        frame: 40,
        frameCommand: 19,
        fraction: 0.4,
        waitMs: 9.5,
        slot: 0,
        epoch: 0,
        frameAgeMs: 4.1,
        shadow: 'before_input',
      },
      actionSeq: 21,
      commandSeq: 20,
      sent: true,
      targetId: 'victim-secret-token-should-be-truncated',
      requestedRenderTick: 18.2,
      now: 1010,
    });
    diag.noteAttackResponse({
      actionSeq: 21,
      ok: true,
      combat: {
        result: 'hit',
        targetId: 'victim-secret-token-should-be-truncated',
        rewindTicks: 1.8,
        pendingTicks: 1,
        receivedServerTick: 20,
      },
      feedback: {
        kind: 'crit_hit',
        latencyMs: 0.35,
        resolvedServerTick: 20,
        targetHurtSeq: 5,
        damageDealt: 10.5,
        fullHurt: true,
        critical: true,
        swordBlocked: false,
        killed: false,
      },
      now: 1072,
    });
    diag.noteHitConfirmation('fullDamage');
    diag.noteHitConfirmation('critical');
    diag.noteHurtFlashAlignment(4.2);

    const report = diag.snapshot(1100);
    expect(report.feel.clickToSwingMs.p50).toBeCloseTo(6.5, 5);
    expect(report.feel.clickToSendMs.p50).toBeCloseTo(9.5, 5);
    expect(report.feel.clickToConfirmMs.p50).toBeCloseTo(71.5, 5);
    expect(report.feel.confirmToFeedbackMs.p50).toBeCloseTo(0.35, 5);
    expect(report.feel.hurtFlashVsKnockbackMs.p50).toBeCloseTo(4.2, 5);
    expect(report.feel.hurtFlashAbsOffsetMs.p50).toBeCloseTo(4.2, 5);
    expect(report.feel.confirmations).toMatchObject({
      fullDamage: 1,
      critical: 1,
      partialDamage: 0,
      noDamage: 0,
    });

    const record = report.recentAttacks[0]!;
    expect(record.click?.id).toBe(11);
    expect(record.actionSeq).toBe(21);
    expect(record.resolvedServerTick).toBe(20);
    expect(record.targetHurtSeq).toBe(5);
    expect(record.damageDealt).toBe(10.5);
    expect(record.fullHurt).toBe(true);
    expect(record.critical).toBe(true);
    expect(record.feedbackKind).toBe('crit_hit');
    expect(record.feedbackLatencyMs).toBeCloseTo(0.35, 5);

    const hud = diag.formatHud(1100);
    expect(hud).toContain('PvP feel swing=6.5/p95:6.5ms');
    expect(hud).toContain('flashΔ=4.2ms');

    const json = diag.toJson(1100, false);
    expect(json).not.toContain('victim-secret-token-should-be-truncated');

    diag.reset(2000);
    const cleared = diag.snapshot(2050);
    expect(cleared.feel.clickToSwingMs.count).toBe(0);
    expect(cleared.feel.clickToSendMs.count).toBe(0);
    expect(cleared.feel.clickToConfirmMs.count).toBe(0);
    expect(cleared.feel.confirmToFeedbackMs.count).toBe(0);
    expect(cleared.feel.hurtFlashVsKnockbackMs.count).toBe(0);
    expect(cleared.feel.confirmations.fullDamage).toBe(0);
  });
});
