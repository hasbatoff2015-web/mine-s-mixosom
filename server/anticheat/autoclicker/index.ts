export { AUTOCLICKER_CONFIG } from './config';
export { AutoclickerTracker } from './tracker';
export { AutoclickerStore } from './store';
export { computeIntervalStats } from './intervalStats';
export { evaluateWindow, extractIntervalSeries } from './detector';
export { AutoclickerEnforcementPolicy } from './enforcement';
export { AutoclickerDiagnosticStore, formatEnforcementLog, formatEvaluationLog } from './diagnostics';
export {
  AUTOCLICKER_TRACE_FORMAT,
  AUTOCLICKER_TRACE_MARKS,
  AutoclickerIntervalTraceStore,
  autoclickerIntervalTraceEnabled,
  autoclickerTraceSessionKey,
  buildIntervalTraceRow,
  classifyClientTraceInterval,
  isAutoclickerTraceMark,
  replayTraceIntervals,
} from './intervalTrace';
export { diagnosticRobustDecision, robustRhythmSnapshot } from './robustRhythm';
export {
  AUTOCLICKER_BAN_REASON,
  AUTOCLICKER_ENFORCEMENT_DEFAULTS,
  AUTOCLICKER_EVIDENCE_FORMAT,
  AUTOCLICKER_HIGH_CONFIDENCE_SERVER_COVERAGE,
  AUTOCLICKER_SYSTEM_ACTOR,
  loadAutoclickerEnforcementConfig,
} from './enforcementConfig';
export { TemporaryBanService } from './temporaryBan';
export type {
  AutoclickerCase,
  AutoclickerClickEvent,
  AutoclickerEvidence,
  AutoclickerIncidentList,
  AutoclickerStatus,
} from './types';
export type { RecordPvpAttemptInput } from './tracker';
