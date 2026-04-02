export type ParsedVoiceInput = {
  name?: string;
  location?: string;
  inspectedAt?: string;
  broodFrames?: number;
  honeyFrames?: number;
  queenSeen?: boolean;
  temperament?: string;
  notes?: string;
};

const germanNumbers: Record<string, number> = {
  null: 0,
  kein: 0,
  keine: 0,
  nuller: 0,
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

const COUNT_PATTERN =
  "(\\d+|kein|keine|null|eins|ein|eine|einen|zwei|drei|vier|fünf|fuenf|sechs|sieben|acht|neun|zehn|elf|zwölf|zwoelf)";

function formatDateISO(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function normalizeText(text: string) {
  return text
    .toLowerCase()
    .replace(/[,:;()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function titleCase(value: string) {
  return value
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function parseCount(input: string, regex: RegExp) {
  const match = input.match(regex);
  if (!match) return undefined;
  const value = match[1].toLowerCase();
  if (/^\d+$/.test(value)) return Number(value);
  return germanNumbers[value];
}

function parseGermanDate(text: string): string | undefined {
  const input = normalizeText(text);

  if (input.includes("heute")) return formatDateISO(new Date());

  if (input.includes("gestern")) {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return formatDateISO(d);
  }

  if (input.includes("vorgestern")) {
    const d = new Date();
    d.setDate(d.getDate() - 2);
    return formatDateISO(d);
  }

  const numericMatch = input.match(/(\d{1,2})\.(\d{1,2})\.(\d{2,4})/);
  if (numericMatch) {
    const day = Number(numericMatch[1]);
    const month = Number(numericMatch[2]) - 1;
    const rawYear = Number(numericMatch[3]);
    const year = rawYear < 100 ? 2000 + rawYear : rawYear;
    return formatDateISO(new Date(year, month, day));
  }

  const monthNames: Record<string, number> = {
    januar: 0,
    februar: 1,
    märz: 2,
    maerz: 2,
    april: 3,
    mai: 4,
    juni: 5,
    juli: 6,
    august: 7,
    september: 8,
    oktober: 9,
    november: 10,
    dezember: 11,
  };

  const textMatch = input.match(
    /(?:am\s+)?(\d{1,2})\.?\s*(januar|februar|märz|maerz|april|mai|juni|juli|august|september|oktober|november|dezember)(?:\s+(\d{4}))?/i
  );

  if (textMatch) {
    const day = Number(textMatch[1]);
    const month = monthNames[textMatch[2].toLowerCase()];
    const year = textMatch[3] ? Number(textMatch[3]) : new Date().getFullYear();
    return formatDateISO(new Date(year, month, day));
  }

  return undefined;
}

function parseHiveName(text: string) {
  const explicit = text.match(/(?:volk|beute|stock|kiste)\s+([a-zA-ZäöüÄÖÜß0-9\-]+)/i);
  if (explicit) {
    const prefix = text.match(/(?:volk|beute|stock|kiste)/i)?.[0] ?? "Volk";
    return `${prefix.charAt(0).toUpperCase() + prefix.slice(1)} ${explicit[1]}`.trim();
  }

  const named = text.match(/(?:bei|für)\s+volk\s+([a-zA-ZäöüÄÖÜß0-9\-]+)/i);
  if (named) return `Volk ${named[1]}`;
  return undefined;
}

function parseLocation(text: string) {
  const match = text.match(
    /(?:stand|standort|platz|am stand|bei stand|auf dem stand)\s+([a-zA-ZäöüÄÖÜß0-9\- ]+)/i
  );
  if (!match) return undefined;
  return titleCase(
    match[1]
      .trim()
      .replace(
        /\b(heute|gestern|vorgestern|brut|brutwaben?|honig|honigwaben?|futter|königin|koenigin|weisel|ruhig|nervös|nervoes|aggressiv|aggresiv).*$/i,
        ""
      )
      .trim()
  );
}

function parseTemperament(input: string) {
  if (/(sehr\s+ruhig|ganz\s+ruhig|ruhig|friedlich)/i.test(input)) return "ruhig";
  if (/(leicht\s+nervös|leicht\s+nervoes)/i.test(input)) return "leicht nervös";
  if (/(nervös|nervoes|unruhig)/i.test(input)) return "nervös";
  if (/(aggressiv|aggresiv|stechlustig|stechig)/i.test(input)) return "aggressiv";
  return undefined;
}

function extractNoteFragments(text: string) {
  const input = normalizeText(text);
  const fragments: string[] = [];

  if (/(brut\s+in\s+allen\s+stadien|alle[nr]?\s+brutstadien)/i.test(input)) {
    fragments.push("Brut in allen Stadien");
  }

  if (/(stifte|eier\b)/i.test(input)) {
    fragments.push("Stifte/Eier vorhanden");
  }

  if (/(maden|offene\s+brut)/i.test(input)) {
    fragments.push("Offene Brut vorhanden");
  }

  if (/(verdeckelte\s+brut)/i.test(input)) {
    fragments.push("Verdeckelte Brut vorhanden");
  }

  const explicitNote = text.match(/(?:notiz|bemerkung|hinweis)\s+(.+)/i)?.[1]?.trim();
  if (explicitNote) {
    fragments.push(explicitNote);
  }

  return Array.from(new Set(fragments));
}

function parseNotes(text: string) {
  const fragments = extractNoteFragments(text);
  return fragments.length > 0 ? fragments.join(". ") : text.trim();
}

function parseBroodFrames(input: string) {
  return (
    parseCount(input, new RegExp(`${COUNT_PATTERN}\s*(?:brut|brutwaben?|brutrahmen?)`, "i")) ??
    parseCount(
      input,
      new RegExp(`(?:auf|sitzt\s+auf|besetzt\s+)\s*${COUNT_PATTERN}\s*(?:brutwaben?|waben?)`, "i")
    )
  );
}

function parseHoneyFrames(input: string) {
  return (
    parseCount(input, new RegExp(`${COUNT_PATTERN}\s*(?:honig|honigwaben?|futter|futterwaben?)`, "i")) ??
    parseCount(input, new RegExp(`(?:auf|mit)\s*${COUNT_PATTERN}\s*(?:futterwaben?|honigwaben?)`, "i"))
  );
}

export function parseVoiceText(text: string): ParsedVoiceInput {
  const input = normalizeText(text);
  const result: ParsedVoiceInput = {
    notes: parseNotes(text),
  };

  const parsedDate = parseGermanDate(text);
  if (parsedDate) result.inspectedAt = parsedDate;

  const hiveName = parseHiveName(text);
  if (hiveName) result.name = hiveName;

  const location = parseLocation(text);
  if (location) result.location = location;

  const brood = parseBroodFrames(input);
  if (brood !== undefined) result.broodFrames = brood;

  const honey = parseHoneyFrames(input);
  if (honey !== undefined) result.honeyFrames = honey;

  if (
    input.includes("königin nicht gesehen") ||
    input.includes("koenigin nicht gesehen") ||
    input.includes("weisel nicht gesehen") ||
    input.includes("keine königin gesehen") ||
    input.includes("keine koenigin gesehen")
  ) {
    result.queenSeen = false;
  } else if (
    input.includes("königin gesehen") ||
    input.includes("koenigin gesehen") ||
    input.includes("weisel gesehen") ||
    input.includes("königin da") ||
    input.includes("koenigin da")
  ) {
    result.queenSeen = true;
  }

  const temperament = parseTemperament(input);
  if (temperament) result.temperament = temperament;

  return result;
}
