import { describe, expect, it } from 'vitest';
import {
  CLIENT_OUTDATED_MESSAGE,
  PROTOCOL_VERSION,
  SIMULATION_REVISION,
  joinIsCompatible,
} from '../shared/compatibility';
import { parseClientMessage } from '../shared/protocol';

describe('client and server build compatibility', () => {
  it('rejects an old protocol and a missing simulation revision before any command is accepted', () => {
    expect(parseClientMessage({ type: 'join', protocol: PROTOCOL_VERSION, simulationRevision: 1, name: 'Old' }))
      .toEqual({ error: 'incompatible_build' });
    expect(parseClientMessage({ type: 'join', protocol: 4, simulationRevision: SIMULATION_REVISION, name: 'Old' }))
      .toEqual({ error: 'incompatible_build' });
    expect(parseClientMessage({ type: 'join', protocol: PROTOCOL_VERSION, name: 'Old' }))
      .toEqual({ error: 'incompatible_build' });
    expect(parseClientMessage({
      type: 'join',
      protocol: PROTOCOL_VERSION,
      simulationRevision: SIMULATION_REVISION + 1,
      name: 'Future',
    })).toEqual({ error: 'incompatible_build' });
  });

  it('requires matching natural terrain in both directions even with protocol 5', () => {
    const old = { protocol: 5, simulationRevision: 2 };
    expect(joinIsCompatible(old)).toBe(false);
    expect(parseClientMessage({ type: 'join', ...old })).toEqual({ error: 'incompatible_build' });
  });

  it('accepts a different build id when the simulation revision matches', () => {
    const parsed = parseClientMessage({
      type: 'join',
      protocol: PROTOCOL_VERSION,
      simulationRevision: SIMULATION_REVISION,
      buildId: 'cosmetic-build',
      name: 'Ada',
    });
    expect(parsed).toMatchObject({
      type: 'join',
      protocol: PROTOCOL_VERSION,
      simulationRevision: SIMULATION_REVISION,
      buildId: 'cosmetic-build',
    });
    expect(joinIsCompatible({ protocol: PROTOCOL_VERSION, simulationRevision: SIMULATION_REVISION })).toBe(true);
    expect(CLIENT_OUTDATED_MESSAGE).toContain('Перезагрузите страницу');
  });
});
