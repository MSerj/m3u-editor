export type Channel = {
  name: string;
  group: string;
  location: string;
  duration: string;
  enabled: boolean;
  attributes: string;
  directives: string[];
};

export type Playlist = {
  header: string[];
  channels: Channel[];
};

export const blankChannel: Channel = {
  name: "",
  group: "",
  location: "",
  duration: "-1",
  enabled: true,
  attributes: "",
  directives: [],
};

const groupAttribute = /(^|\s)group-title\s*=\s*(?:"([^"]*)"|'([^']*)'|(\S+))/i;
const groupDirective = /^#EXTGRP:/i;
const disabledPrefix = /^#\s+/;

export function parsePlaylist(text: string): Playlist {
  const header = ["#EXTM3U"];
  const channels: Channel[] = [];
  let pending: Channel | undefined;
  let hasHeader = false;

  for (const raw of text.replace(/^\uFEFF/, "").split(/\r\n?|\n/)) {
    const line = raw.trim();
    if (!line) continue;

    const uncommented = line.replace(disabledPrefix, "");
    if (/^#EXT-X-/i.test(uncommented)) {
      throw new Error("This is an HLS stream manifest, not an IPTV playlist.");
    }

    if (/^#EXTM3U(?:\s|$)/i.test(line)) {
      header[0] = line;
      hasHeader = true;
    } else if (/^#EXTINF:/i.test(uncommented)) {
      if (pending)
        throw new Error(
          `Missing stream location for ${pending.name || "a channel"}.`,
        );
      // The first comma outside a quoted attribute separates metadata from the name.
      const info = /^#EXTINF:((?:"[^"]*"|'[^']*'|[^,"'])*),(.*)$/i.exec(
        uncommented,
      );
      if (!info)
        throw new Error("An #EXTINF line is missing a valid name separator.");
      const [, duration = "-1", attributes = ""] =
        /^(\S+)(.*)$/.exec(info[1].trim()) ?? [];
      const group = groupAttribute.exec(attributes);
      pending = {
        ...blankChannel,
        name: info[2].trim(),
        duration,
        attributes,
        group: group?.[2] ?? group?.[3] ?? group?.[4] ?? "",
        enabled: line === uncommented,
        directives: [],
      };
    } else if (
      !line.startsWith("#") ||
      (pending &&
        !pending.enabled &&
        !uncommented.startsWith("#") &&
        line !== uncommented)
    ) {
      channels.push({
        ...(pending ?? { ...blankChannel, name: uncommented }),
        enabled: pending?.enabled === false ? false : line === uncommented,
        location: line.startsWith("#") ? uncommented : line,
      });
      pending = undefined;
    } else if (pending) {
      const directive = uncommented.startsWith("#") ? uncommented : line;
      if (groupDirective.test(directive))
        pending.group = directive.slice("#EXTGRP:".length).trim();
      pending.directives.push(directive);
    } else if (!channels.length) {
      header.push(line);
    }
  }

  if (pending)
    throw new Error(
      `Missing stream location for ${pending.name || "a channel"}.`,
    );
  if (!channels.length && !hasHeader)
    throw new Error("No channels were found in this playlist.");
  return { header, channels };
}

export function serializePlaylist(
  header: string[],
  channels: Channel[],
): string {
  const lines = [...header];
  for (const {
    enabled,
    duration,
    name,
    attributes,
    group,
    directives,
    location,
  } of channels) {
    const prefix = enabled ? "" : "# ";
    lines.push(`${prefix}#EXTINF:${duration}${attributes},${name}`);
    lines.push(...directives.map((line) => `${prefix}${line}`));
    if (
      group &&
      !groupAttribute.test(attributes) &&
      !directives.some((line) => groupDirective.test(line))
    ) {
      lines.push(`${prefix}#EXTGRP:${group}`);
    }
    lines.push(`${prefix}${location}`);
  }
  return lines.join("\r\n") + "\r\n";
}

export function updateGroup(channel: Channel, group: string): Channel {
  if (channel.group === group) return channel;
  const attributes = channel.attributes.replace(
    groupAttribute,
    (_, space: string) => {
      if (!group || (group.includes('"') && group.includes("'"))) return "";
      const quote = group.includes('"') ? "'" : '"';
      return `${space}group-title=${quote}${group}${quote}`;
    },
  );
  const directives = channel.directives.flatMap((line) => {
    if (!groupDirective.test(line)) return [line];
    return group ? [`#EXTGRP:${group}`] : [];
  });
  return { ...channel, group, attributes, directives };
}

export function keepChannels(channels: Channel[], keywords: string): Channel[] {
  const terms = keywords
    .toLowerCase()
    .split(",")
    .map((term) => term.trim())
    .filter(Boolean);
  const locations = new Set<string>();
  return channels.filter(({ name, location }) => {
    if (
      locations.has(location) ||
      !terms.some((term) => name.toLowerCase().includes(term))
    )
      return false;
    locations.add(location);
    return true;
  });
}

export function downloadPlaylist(
  filename: string,
  header: string[],
  channels: Channel[],
) {
  const url = URL.createObjectURL(
    new Blob([serializePlaylist(header, channels)], {
      type: "audio/x-mpegurl;charset=utf-8",
    }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = `new_${filename.replace(/\.[^.]+$/, "")}.m3u`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
