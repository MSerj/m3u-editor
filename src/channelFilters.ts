export const defaultExcludedLanguages =
  "EN, ENG, DE, PL, FR, ES, IT, PT, NL, SV, DA, NO, FI, IS, IN, SE, DK, AU, EE, TR, UK, US, UA, UKR, BY, GR, HU, CS, SK, BG, HR, SL, LT, LV, ET, SR, MK, BS, GA, CY, MT, ZH, JA, KO, CZ, AE, EG, BR, QA, PK";

export const qualityOptions = [
  { value: 2160, label: "4K (2160p)" },
  { value: 1080, label: "FHD (1080p)" },
  { value: 720, label: "HD (720p)" },
  { value: 0, label: "SD / unmarked" },
];

type ChannelFilters = {
  excludedLanguages: string;
  hideTimeShifts: boolean;
  maxQuality: number | null;
};

function languageCodes(input: string): string[] {
  return input
    .toLowerCase()
    .split(/[\s,]+/)
    .filter(Boolean);
}

const knownLanguages = languageCodes(`${defaultExcludedLanguages}, RU, RO, MD`);
const resolutions: Record<string, number> = {
  "4k": 2160,
  uhd: 2160,
  "2160p": 2160,
  fhd: 1080,
  "full hd": 1080,
  "1080p": 1080,
  "1080i": 1080,
  hd: 720,
  "720p": 720,
  sd: 0,
  "576p": 0,
  "480p": 0,
};

// Require a separator or wrapping brackets so names like "WorldHD" stay intact.
function suffix(pattern: string): RegExp {
  return new RegExp(
    String.raw`(?:[\s_|-]*[\[({]\s*(${pattern})\s*[\])}]|[\s_|-]+(${pattern}))$`,
    "i",
  );
}

const qualitySuffix = suffix(
  `(?:${Object.keys(resolutions).join("|")})(?: orig)?`,
);
const languageSuffix = suffix("[a-z]{2,3}");
const offset = String.raw`(?:(?:utc|gmt)\s*[+-]|\+)\s*\d{1,2}(?::[0-5]\d)?(?:\s*(?:h(?:ours?)?|ч))?`;
const offsetSuffix = suffix(offset);
const compactOffsetSuffix = new RegExp(
  String.raw`\+\s*\d{1,2}(?::[0-5]\d)?(?:h)?$`,
  "i",
);
const qualifierSuffix = /(?:\([^()]+\)|\[[^[\]]+\]|\{[^{}]+\})$/;

function channelIdentity(name: string, languages: Set<string>) {
  let base = name.trim().replace(/\s+/g, " ").toLowerCase();
  const qualifiers: string[] = [];
  let language = "";
  let shift = "";
  let quality: number | undefined;

  for (;;) {
    const resolution = quality === undefined ? qualitySuffix.exec(base) : null;
    const timeShift = !shift
      ? (offsetSuffix.exec(base) ?? compactOffsetSuffix.exec(base))
      : null;
    const code = !language ? languageSuffix.exec(base) : null;
    const codeValue = code?.[1] ?? code?.[2] ?? "";
    let tag: RegExpExecArray | null;

    if (resolution) {
      const label = (resolution[1] ?? resolution[2]).replace(/ orig$/, "");
      quality = resolutions[label];
      tag = resolution;
    } else if (timeShift) {
      const value = timeShift[1] ?? timeShift[2] ?? timeShift[0];
      const parts = /([+-])\s*(\d{1,2})(?::(\d{2}))?/.exec(value);
      if (!parts || Number(parts[2]) > 23) break;
      const minutes = Number(parts[2]) * 60 + Number(parts[3] ?? 0);
      shift = String(parts[1] === "-" ? -minutes : minutes);
      tag = timeShift;
    } else if (code && languages.has(codeValue)) {
      language = codeValue;
      tag = code;
    } else {
      const qualifier = qualifierSuffix.exec(base);
      if (!qualifier) break;
      // Look behind the qualifier for tags, but keep it in the channel identity.
      qualifiers.push(qualifier[0]);
      tag = qualifier;
    }

    const remaining = base.slice(0, tag.index).replace(/[\s_|-]+$/, "");
    if (!remaining)
      return {
        base: name.trim().toLowerCase(),
        language: "",
        shift: "",
        quality: 0,
      };
    base = remaining;
  }

  return {
    base: [base, ...qualifiers.reverse()].join(" "),
    language,
    shift,
    quality: quality ?? 0,
  };
}

export function filterChannels<T extends { name: string }>(
  channels: T[],
  { excludedLanguages, hideTimeShifts, maxQuality }: ChannelFilters,
): T[] {
  const excluded = new Set(languageCodes(excludedLanguages));
  if (!excluded.size && !hideTimeShifts && maxQuality === null) return channels;

  const languages = new Set([...knownLanguages, ...excluded]);
  const rows = channels
    .map((channel) => {
      const { base, language, shift, quality } = channelIdentity(
        channel.name,
        languages,
      );
      return {
        channel,
        language,
        shift,
        quality,
        key: JSON.stringify([base, language]),
      };
    })
    .filter(({ language }) => !excluded.has(language));

  const unshifted = new Set(
    rows.filter(({ shift }) => !shift).map(({ key }) => key),
  );
  const candidates = hideTimeShifts
    ? rows.filter(({ shift, key }) => !shift || !unshifted.has(key))
    : rows;
  if (maxQuality === null) return candidates.map(({ channel }) => channel);

  const best = new Map<string, (typeof candidates)[number]>();
  const variantKey = ({ key, shift }: (typeof candidates)[number]) =>
    `${key}:${shift}`;
  for (const candidate of candidates) {
    const key = variantKey(candidate);
    const current = best.get(key);
    const { quality } = candidate;
    // Prefer the best quality within the limit. If all exceed it, keep the lowest.
    if (
      !current ||
      (current.quality > maxQuality
        ? quality < current.quality
        : quality <= maxQuality && quality > current.quality)
    ) {
      best.set(key, candidate);
    }
  }

  return candidates
    .filter((row) => best.get(variantKey(row)) === row)
    .map(({ channel }) => channel);
}
