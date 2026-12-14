import { describe, expect, it } from 'vitest';
import { PROTOCOL_VERSION } from '../shared/config';
import { SIMULATION_REVISION } from '../shared/compatibility';
import { parseClientMessage, parseServerMessage } from '../shared/protocol';
import { yandexLinkResultApplies, type YandexLinkWait } from '../src/net/yandexLinkCorrelation';

function wait(patch: Partial<YandexLinkWait> = {}): YandexLinkWait {
  return {
    busy: true,
    op: 2,
    waitOp: 2,
    requestId: 'request-bbb',
    ...patch,
  };
}

describe('yandex link request correlation', () => {
  it('lets a late reply finish only the request that is still waiting', () => {
    const first = wait({ op: 1, waitOp: 1, requestId: 'request-aaa' });
    const timedOut = wait({ busy: false, op: 1, waitOp: 1, requestId: '' });
    const second = wait();
    expect(yandexLinkResultApplies(timedOut, { requestId: 'request-aaa' })).toBe(false);
    expect(yandexLinkResultApplies(second, { requestId: 'request-aaa' })).toBe(false);
    expect(yandexLinkResultApplies(second, { requestId: 'request-bbb' })).toBe(true);
    expect(yandexLinkResultApplies(second, { requestId: 'request-bbb' })).toBe(true);
    expect(yandexLinkResultApplies({ ...second, busy: false }, { requestId: 'request-bbb' })).toBe(false);
    expect(yandexLinkResultApplies(second, {})).toBe(false);
    expect(yandexLinkResultApplies({ ...second, op: 3 }, { requestId: 'request-bbb' })).toBe(false);
    expect(yandexLinkResultApplies(first, { requestId: 'request-bbb' })).toBe(false);
  });

  it('rejects a bad request id and still accepts an old message without one', () => {
    expect(parseClientMessage({ type: 'auth_link', proof: 'abc', requestId: 'request-aaa' })).toMatchObject({
      type: 'auth_link',
      requestId: 'request-aaa',
    });
    expect(parseClientMessage({ type: 'auth_link', proof: 'abc' })).toEqual({ type: 'auth_link', proof: 'abc' });
    expect(parseClientMessage({ type: 'auth_link', proof: 'abc', requestId: '../secret' })).toEqual({
      error: 'auth.requestId invalid',
    });
    expect(parseClientMessage({ type: 'auth_link', proof: 'abc', requestId: 'short' })).toEqual({
      error: 'auth.requestId invalid',
    });
    expect(parseServerMessage({ type: 'auth_result', action: 'link', status: 'linked', requestId: 'request-bbb' })).toMatchObject({
      type: 'auth_result',
      requestId: 'request-bbb',
      status: 'linked',
    });
    expect(parseServerMessage({ type: 'auth_result', action: 'link', status: 'linked' })).toEqual({
      type: 'auth_result',
      action: 'link',
      status: 'linked',
    });
    const join = { type: 'join', protocol: PROTOCOL_VERSION, simulationRevision: SIMULATION_REVISION };
    expect(parseClientMessage({ type: 'join', protocol: 4 })).toEqual({ error: 'incompatible_build' });
    expect(parseClientMessage(join)).toHaveProperty('type', 'join');
    const auto = parseClientMessage({
      ...join,
      authMode: 'yandex_auto',
      yandexProof: 'signed-proof',
      isAuthorized: true,
      uniqueID: 'attacker',
      verified: true,
    });
    expect(auto).toMatchObject({ type: 'join', authMode: 'yandex_auto', yandexProof: 'signed-proof' });
    expect(auto).not.toHaveProperty('isAuthorized');
    expect(auto).not.toHaveProperty('uniqueID');
    expect(auto).not.toHaveProperty('verified');
    expect(parseClientMessage({ ...join, authMode: 'yandex_auto' })).toEqual({
      error: 'join.proof required',
    });
    expect(parseServerMessage({
      type: 'welcome',
      yandexSync: 'linked',
      isAuthorized: true,
    })).toMatchObject({ type: 'welcome', yandexSync: 'linked' });
    expect(parseServerMessage({ type: 'welcome', yandexSync: 'yes' })).not.toHaveProperty('yandexSync');
  });
});
