import { blankChannel } from "./playlist";
import type { Channel, Playlist } from "./playlist";

export type SavedPlaylist = {
  filename: string;
  original: Playlist;
  edits: Channel[] | null;
};

const key = "m3u-editor:v1";
const legacyKeys = ["m3uFilename", "m3uOriginal", "m3uData"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isChannel(value: unknown): value is Channel {
  return (
    isRecord(value) &&
    typeof value.name === "string" &&
    typeof value.group === "string" &&
    typeof value.location === "string" &&
    typeof value.duration === "string" &&
    typeof value.enabled === "boolean" &&
    typeof value.attributes === "string" &&
    Array.isArray(value.directives) &&
    value.directives.every((line) => typeof line === "string")
  );
}

function attributes(value: unknown): string {
  if (!isRecord(value)) return "";
  return Object.entries(value)
    .filter(([name, text]) => /^[\w-]+$/.test(name) && typeof text === "string")
    .map(([name, value]) => {
      const text = String(value).replace(/[\r\n]/g, " ");
      const quote = text.includes('"') && !text.includes("'") ? "'" : '"';
      return ` ${name}=${quote}${text.replaceAll(quote, quote === '"' ? "&quot;" : "&#39;")}${quote}`;
    })
    .join("");
}

function legacyDirectives(row: Record<string, unknown>): string[] {
  const fields = {
    bytes: "EXTBYT",
    image: "EXTIMG",
    album: "EXTALB",
    artist: "EXTART",
    genre: "EXTGENRE",
    extraAttributesFromUrl: "EXTATTRFROMURL",
  };
  const lines = Object.entries(fields).flatMap(([field, tag]) => {
    const value = row[field];
    return typeof value === "string" || typeof value === "number"
      ? [`#${tag}:${value}`]
      : [];
  });
  if (isRecord(row.extraHttpHeaders))
    lines.push(`#EXTHTTP:${JSON.stringify(row.extraHttpHeaders)}`);
  if (Array.isArray(row.customData)) {
    for (const entry of row.customData) {
      if (
        isRecord(entry) &&
        typeof entry.directive === "string" &&
        typeof entry.value === "string"
      ) {
        lines.push(`${entry.directive}:${entry.value}`);
      }
    }
  }
  return lines;
}

function legacyChannel(row: unknown): Channel {
  if (!isRecord(row))
    throw new Error("An older saved channel could not be read.");
  const location =
    typeof row.location === "string"
      ? row.location
      : typeof row.url === "string"
        ? row.url
        : "";
  const group = typeof row.group === "string" ? row.group : "";
  return {
    ...blankChannel,
    name: typeof row.name === "string" ? row.name : location,
    location,
    group,
    enabled: row.enabled !== false,
    duration:
      typeof row.duration === "number" || typeof row.duration === "string"
        ? String(row.duration)
        : "-1",
    attributes: attributes(row.attributes),
    directives: [
      ...(group ? [`#EXTGRP:${group}`] : []),
      ...legacyDirectives(row),
    ],
  };
}

export function loadPlaylist(): SavedPlaylist | null {
  const saved = localStorage.getItem(key);
  if (saved !== null) {
    const value: unknown = JSON.parse(saved);
    if (
      isRecord(value) &&
      typeof value.filename === "string" &&
      isRecord(value.original) &&
      Array.isArray(value.original.header) &&
      value.original.header.every((line) => typeof line === "string") &&
      Array.isArray(value.original.channels) &&
      value.original.channels.every(isChannel) &&
      (value.edits === null ||
        (Array.isArray(value.edits) && value.edits.every(isChannel)))
    ) {
      return {
        filename: value.filename,
        original: {
          header: value.original.header,
          channels: value.original.channels,
        },
        edits: value.edits,
      };
    }
    throw new Error("The saved playlist could not be read.");
  }

  const [filename, original, edited]: unknown[] = legacyKeys.map((name) =>
    JSON.parse(localStorage.getItem(name) ?? "null"),
  );
  if (filename === null && original === null && edited === null) return null;
  if (
    typeof filename !== "string" ||
    !isRecord(original) ||
    !Array.isArray(original.medias)
  ) {
    throw new Error("The older saved playlist could not be read.");
  }
  const header = [`#EXTM3U${attributes(original.attributes)}`];
  if (typeof original.title === "string" && original.title)
    header.push(`#PLAYLIST:${original.title}`);
  header.push(...legacyDirectives(original));
  return {
    filename,
    original: { header, channels: original.medias.map(legacyChannel) },
    edits:
      isRecord(edited) && Array.isArray(edited.rows)
        ? edited.rows.map(legacyChannel)
        : null,
  };
}

export function savePlaylist(playlist: SavedPlaylist | null) {
  if (playlist) localStorage.setItem(key, JSON.stringify(playlist));
  for (const name of legacyKeys) localStorage.removeItem(name);
  if (!playlist) localStorage.removeItem(key);
}
