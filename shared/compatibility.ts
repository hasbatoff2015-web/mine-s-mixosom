/**
 * Join gate. Protocol rejects an old packet shape. Simulation revision rejects
 * a client whose terrain, movement or combat rules differ even if the packet shape matches.
 * Build id is diagnostic only: a cosmetic build may differ and still play.
 */
export const PROTOCOL_VERSION = 5;
export const SIMULATION_REVISION = 4;
export const CLIENT_OUTDATED_MESSAGE = 'Игра обновлена. Перезагрузите страницу, чтобы продолжить';

declare const __FC_BUILD_ID__: string | undefined;

/** Baked at bundle time. Missing define means a local dev process. */
export function currentBuildId(): string {
  if (typeof __FC_BUILD_ID__ === 'string' && __FC_BUILD_ID__.length > 0) {
    return __FC_BUILD_ID__.slice(0, 64);
  }
  return 'dev';
}

export function joinIsCompatible(input: {
  readonly protocol: unknown;
  readonly simulationRevision: unknown;
}): boolean {
  return input.protocol === PROTOCOL_VERSION && input.simulationRevision === SIMULATION_REVISION;
}
