export type RequiredSettings = {
  requireHiveName?: boolean;
  requireLocation?: boolean;
  requireInspectionDate?: boolean;
  requireQueenSeen?: boolean;
  requireBroodFrames?: boolean;
  requireHoneyFrames?: boolean;
  requireTemperament?: boolean;
  requireNotes?: boolean;
};

export type InspectionLike = {
  name?: string | null;
  location?: string | null;
  inspectedAt?: string | null;
  queenSeen?: boolean | null;
  broodFrames?: number | null;
  honeyFrames?: number | null;
  temperament?: string | null;
  notes?: string | null;
};

export function getMissingQuestions(
  data: InspectionLike,
  settings?: RequiredSettings | null
): string[] {
  const questions: string[] = [];
  if (!settings) return questions;

  if (settings.requireHiveName && !data.name) {
    questions.push("Wie heißt das Volk?");
  }

  if (settings.requireLocation && !data.location) {
    questions.push("An welchem Standort steht das Volk?");
  }

  if (settings.requireInspectionDate && !data.inspectedAt) {
    questions.push("An welchem Datum war die Durchsicht?");
  }

  if (settings.requireQueenSeen && data.queenSeen === undefined) {
    if ((data.notes || "").toLowerCase().includes("brut in allen stadien")) {
      questions.push("Du hast Brut in allen Stadien genannt. Wurde die Königin gesehen?");
    } else {
      questions.push("Wurde die Königin gesehen?");
    }
  }

  if (
    settings.requireBroodFrames &&
    (data.broodFrames === undefined || data.broodFrames === null)
  ) {
    questions.push("Wie viele Brutwaben wurden gesehen?");
  }

  if (
    settings.requireHoneyFrames &&
    (data.honeyFrames === undefined || data.honeyFrames === null)
  ) {
    questions.push("Wie viele Honig- oder Futterwaben wurden gesehen?");
  }

  if (settings.requireTemperament && !data.temperament) {
    questions.push("Wie war das Verhalten des Volkes?");
  }

  if (settings.requireNotes && !data.notes) {
    questions.push("Bitte ergänze eine kurze Notiz.");
  }

  if (
    data.temperament === "aggressiv" &&
    (data.notes ?? "").trim().length === 0 &&
    !settings.requireNotes
  ) {
    questions.push("Das Volk wirkt aggressiv. Möchtest du eine kurze Notiz ergänzen?");
  }

  return questions;
}
