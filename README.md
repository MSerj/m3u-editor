# M3U Editor

A standalone IPTV playlist editor built with React, TypeScript, and Vite. Imported
files and edits stay in your browser's local storage; there is no server or upload.

## Editing a playlist

- Choose or drop an `.m3u` or `.m3u8` IPTV playlist (not an HLS stream manifest).
- Add, edit, reorder, or remove channels. Selecting channels reveals bulk actions.
  Bulk enable, disable, and toggle move the selected channels to the end.
- **Export enabled only** leaves disabled channels out of the edited playlist.
  **Export all** includes disabled channels as comments. Both buttons show how
  many entries they'll export and use playlist order, not table sort order.
- **Export matches** takes comma-separated, case-insensitive name fragments,
  applies the current playlist filters to the original playlist, and exports matches
  without duplicate stream locations. It does not change your edits.
- **Clear playlist** removes the saved original and edits from this browser.

**Playlist filters** affect the editor and exports without deleting channels.
Edit the list of excluded language suffixes (for example `EN, DE, FR`) or clear
it to keep all languages. Enable time-shift filtering to hide variants like
`Channel +2`, `Channel (+2)`, and `Channel [UTC+02:00]` when the unshifted channel
exists. Choose a preferred maximum quality to keep the highest available
variant at or below it (4K, FHD, HD, then SD or unmarked). Quality tags before
regional labels also count: `Channel HD (Region)` and `Channel (Region)` are
variants of the same channel, but different regions stay separate. An `orig`
marker after a quality tag, as in `Channel HD orig`, does not distinguish it
from other quality variants. If no variant qualifies, the lowest available
one is kept. Column filters only change the table view. With 20 or fewer named
groups, choose an exact group or **Ungrouped** (when available) from the Group
menu. Larger playlists use a text search for groups.

## Development

Use Node.js 24 LTS (see `engines` in `package.json` for supported versions).

```sh
npm ci
npm run dev
```

`npm start` also starts the development server. `npm run build` type-checks and
builds the static site into `dist/`; `npm run preview` serves that build locally.
Use `npm run lint` and `npm run format:check` to check the source, or
`npm run format` to apply Prettier.
