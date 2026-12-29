const COUNTRY_CODES: Record<string, string> = {
  rwanda: "rw",
  rwa: "rw",
  kenya: "ke",
  ken: "ke",
  uganda: "ug",
  uga: "ug",
  tanzania: "tz",
  tza: "tz",
  burundi: "bi",
  bdi: "bi",
  "democratic republic of the congo": "cd",
  drc: "cd",
  congo: "cg",
  nigeria: "ng",
  nga: "ng",
  ghana: "gh",
  gha: "gh",
  "south africa": "za",
  zaf: "za",
  ethiopia: "et",
  eth: "et",
  egypt: "eg",
  egy: "eg",
  morocco: "ma",
  mar: "ma",
  cameroon: "cm",
  cmr: "cm",
  "united states": "us",
  "united states of america": "us",
  usa: "us",
  "united kingdom": "gb",
  uk: "gb",
  gbr: "gb",
  canada: "ca",
  can: "ca",
  france: "fr",
  fra: "fr",
  belgium: "be",
  bel: "be",
  germany: "de",
  deu: "de",
  india: "in",
  ind: "in",
  china: "cn",
  chn: "cn",
  japan: "jp",
  jpn: "jp",
};

function flagFromCode(code: string): string {
  const upper = code.toUpperCase();
  if (!/^[A-Z]{2}$/.test(upper)) return "";
  return String.fromCodePoint(
    ...[...upper].map((char) => 0x1f1e6 + char.charCodeAt(0) - 65),
  );
}

function codeFromFlag(flag: string): string {
  const points = [...flag].map((char) => char.codePointAt(0) || 0);
  if (
    points.length < 2 ||
    !points.slice(0, 2).every((cp) => cp >= 0x1f1e6 && cp <= 0x1f1ff)
  ) {
    return "";
  }
  return String.fromCharCode(
    ...points.slice(0, 2).map((cp) => cp - 0x1f1e6 + 65),
  ).toLowerCase();
}

/** Two-letter ISO code for rendering crisp flag images (Windows emoji lacks flags). */
export function resolveCountryCode(
  country?: string | null,
  storedFlag?: string | null,
): string {
  const stored = (storedFlag || "").trim();
  if (/^[A-Za-z]{2}$/.test(stored)) return stored.toLowerCase();
  const fromStoredFlag = codeFromFlag(stored);
  if (fromStoredFlag) return fromStoredFlag;
  const key = (country || "").trim().toLowerCase();
  if (!key) return "";
  if (COUNTRY_CODES[key]) return COUNTRY_CODES[key];
  const first = key.split(/[\s,]+/)[0];
  return COUNTRY_CODES[first] || (/^[a-z]{2}$/.test(first) ? first : "");
}

/**
 * Uses the stored flag when it is a real flag, otherwise derives one from the
 * country name/code so cards never fall back to the generic globe emoji.
 */
export function resolveCountryFlag(
  country?: string | null,
  storedFlag?: string | null,
): string {
  const stored = (storedFlag || "").trim();
  if (stored && stored !== "🌍") {
    if (codeFromFlag(stored)) return stored;
    const flagFromStoredCode = flagFromCode(stored);
    if (flagFromStoredCode) return flagFromStoredCode;
    return stored;
  }
  const code = resolveCountryCode(country, storedFlag);
  return flagFromCode(code) || stored || "🌍";
}
