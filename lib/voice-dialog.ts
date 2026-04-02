export type DialogQuestionKey =
  | "approval"
  | "hiveName"
  | "location"
  | "inspectionDate"
  | "queenSeen"
  | "broodFrames"
  | "honeyFrames"
  | "temperament"
  | "notes"
  | "saveConfirm";

export type DialogQuestion = {
  key: DialogQuestionKey;
  text: string;
};

export type ShortAnswerResult = {
  value?: string | number | boolean;
  understood: boolean;
};

const germanNumbers: Record<string, number> = {
  null: 0,
  kein: 0,
  keine: 0,
  eins: 1,
  ein: 1,
  eine: 1,
  einen: 1,
  zwei: 2,
  drei: 3,
  vier: 4,
  fünf: 5,
  fuenf: 5,
  sechs: 6,
  sieben: 7,
  acht: 8,
  neun: 9,
  zehn: 10,
  elf: 11,
  zwölf: 12,
  zwoelf: 12,
};

function normalize(text: string) {
  return text.toLowerCase().replace(/[,:;!?()]/g, " ").replace(/\s+/g, " ").trim();
}

function parseNumber(text: string): number | undefined {
  const input = normalize(text);
  const direct = input.match(/\b(\d{1,2})\b/);
  if (direct) return Number(direct[1]);

  for (const [word, value] of Object.entries(germanNumbers)) {
    if (new RegExp(`\\b${word}\\b`, "i").test(input)) return value;
  }

  return undefined;
}

function parseDate(text: string): string | undefined {
  const input = normalize(text);
  const today = new Date();

  if (input.includes("heute")) return today.toISOString().slice(0, 10);
  if (input.includes("gestern")) {
    const d = new Date(today);
    d.setDate(d.getDate() - 1);
    return d.toISOString().slice(0, 10);
  }

  const numeric = input.match(/(\d{1,2})\.(\d{1,2})\.(\d{2,4})/);
  if (numeric) {
    const year = Number(numeric[3]) < 100 ? 2000 + Number(numeric[3]) : Number(numeric[3]);
    const d = new Date(year, Number(numeric[2]) - 1, Number(numeric[1]));
    return d.toISOString().slice(0, 10);
  }

  return undefined;
}

export function mapQuestionsToDialog(questions: string[]) {
  return questions.map<DialogQuestion>((question) => {
    if (question.includes("Wie heißt das Volk")) return { key: "hiveName", text: question };
    if (question.includes("Standort")) return { key: "location", text: question };
    if (question.includes("Datum")) return { key: "inspectionDate", text: question };
    if (question.includes("Königin")) return { key: "queenSeen", text: question };
    if (question.includes("Brutwaben")) return { key: "broodFrames", text: question };
    if (question.includes("Honig") || question.includes("Futterwaben")) {
      return { key: "honeyFrames", text: question };
    }
    if (question.includes("Verhalten")) return { key: "temperament", text: question };
    return { key: "notes", text: question };
  });
}

export function parseShortAnswer(key: DialogQuestionKey, answer: string): ShortAnswerResult {
  const input = normalize(answer);

  const yes = /\b(ja|gesehen|passt|stimmt|bestätige|uebernehmen|übernehmen)\b/.test(input);
  const no = /\b(nein|nicht|nicht gesehen|keine|unbekannt)\b/.test(input);

  if (key === "approval" || key === "saveConfirm") {
    if (yes) return { value: true, understood: true };
    if (no) return { value: false, understood: true };
    return { understood: false };
  }

  if (key === "queenSeen") {
    if (/(nicht gesehen|nicht da|nein|unbegattet|weisellos)/.test(input)) {
      return { value: false, understood: true };
    }
    if (/(ja|gesehen|da|vorhanden)/.test(input)) {
      return { value: true, understood: true };
    }
    return { understood: false };
  }

  if (key === "broodFrames" || key === "honeyFrames") {
    const count = parseNumber(input);
    return count === undefined ? { understood: false } : { value: count, understood: true };
  }

  if (key === "temperament") {
    if (/(aggressiv|aggresiv|stechlustig|stechig)/.test(input)) {
      return { value: "aggressiv", understood: true };
    }
    if (/(leicht nervös|leicht nervoes)/.test(input)) {
      return { value: "leicht nervös", understood: true };
    }
    if (/(nervös|nervoes|unruhig)/.test(input)) {
      return { value: "nervös", understood: true };
    }
    if (/(ruhig|friedlich|sanft)/.test(input)) {
      return { value: "ruhig", understood: true };
    }
    return { understood: false };
  }

  if (key === "inspectionDate") {
    const parsedDate = parseDate(input);
    return parsedDate ? { value: parsedDate, understood: true } : { understood: false };
  }

  if (key === "hiveName" || key === "location" || key === "notes") {
    if (!input) return { understood: false };
    return { value: answer.trim(), understood: true };
  }

  return { understood: false };
}
