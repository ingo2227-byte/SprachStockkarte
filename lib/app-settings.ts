export type DashboardSettings = {
  requireHiveName: boolean;
  requireLocation: boolean;
  requireInspectionDate: boolean;
  requireQueenSeen: boolean;
  requireBroodFrames: boolean;
  requireHoneyFrames: boolean;
  requireTemperament: boolean;
  requireNotes: boolean;
  showLocation: boolean;
  showInspectionDate: boolean;
  showBroodFrames: boolean;
  showHoneyFrames: boolean;
  showQueenSeen: boolean;
  showTemperament: boolean;
  showNotes: boolean;
  wakeWord: string;
  voiceConfirmation: boolean;
  requireVoiceApproval: boolean;
  speakMissingQuestions: boolean;
  continuousWakeWord: boolean;
  autoSpeakHints: boolean;
  defaultReminderDays: number;
};

export const defaultDashboardSettings: DashboardSettings = {
  requireHiveName: true,
  requireLocation: false,
  requireInspectionDate: true,
  requireQueenSeen: true,
  requireBroodFrames: false,
  requireHoneyFrames: false,
  requireTemperament: false,
  requireNotes: false,
  showLocation: true,
  showInspectionDate: true,
  showBroodFrames: true,
  showHoneyFrames: true,
  showQueenSeen: true,
  showTemperament: true,
  showNotes: true,
  wakeWord: "voice hive",
  voiceConfirmation: true,
  requireVoiceApproval: true,
  speakMissingQuestions: true,
  continuousWakeWord: true,
  autoSpeakHints: true,
  defaultReminderDays: 3,
};

export function getSettingsStorageKey(userId: string) {
  return `voicehive:settings:${userId}`;
}


export function getReminderStorageKey(userId: string) {
  return `voicehive:reminders:${userId}`;
}
