import { useEffect, useMemo, useRef, useState } from "react";
import {
  defaultExcludedLanguages,
  filterChannels,
  qualityOptions,
} from "./channelFilters";
import {
  blankChannel,
  downloadPlaylist,
  keepChannels,
  updateGroup,
} from "./playlist";
import type { Channel } from "./playlist";
import type { SavedPlaylist } from "./storage";

type Props = {
  playlist: SavedPlaylist;
  onChange: (channels: Channel[]) => void;
  onClear: () => void;
};

const columns = [
  ["index", "Order"],
  ["enabled", "Status"],
  ["name", "Channel"],
  ["group", "Group"],
] as const;
type Column = (typeof columns)[number][0];
const groupSelectLimit = 20;
const collator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: "base",
});

function matches(value: string, query: string) {
  return value.toLowerCase().includes(query.trim().toLowerCase());
}

function getGroups(channels: Channel[]) {
  const distinct = new Set(channels.map(({ group }) => group));
  const hasUngrouped = distinct.delete("");
  return { distinct, hasUngrouped };
}

export function Editor({ playlist, onChange, onClear }: Props) {
  const { filename, original } = playlist;
  const channels = playlist.edits ?? original.channels;
  const [excludedLanguages, setExcludedLanguages] = useState(
    defaultExcludedLanguages,
  );
  const [hideTimeShifts, setHideTimeShifts] = useState(true);
  const [maxQuality, setMaxQuality] = useState<number | null>(1080);
  const [keywords, setKeywords] = useState("");
  const [nameFilter, setNameFilter] = useState("");
  const [groupFilter, setGroupFilter] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState("all");
  const [sort, setSort] = useState<{ column: Column; descending: boolean }>({
    column: "index",
    descending: false,
  });
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(100);
  const [selected, setSelected] = useState(new Set<number>());
  const [editing, setEditing] = useState<number | "new" | null>(null);

  const { distinct: groups, hasUngrouped } = useMemo(
    () => getGroups(channels),
    [channels],
  );
  const useGroupSelect = groups.size <= groupSelectLimit;

  const exportRows = useMemo(() => {
    const indexed = channels.map((channel, index) => ({ ...channel, index }));
    return filterChannels(indexed, {
      excludedLanguages,
      hideTimeShifts,
      maxQuality,
    });
  }, [channels, excludedLanguages, hideTimeShifts, maxQuality]);

  const enabledExportRows = useMemo(
    () => exportRows.filter(({ enabled }) => enabled),
    [exportRows],
  );

  const rows = useMemo(
    () =>
      exportRows
        .filter(
          (row) =>
            matches(row.name, nameFilter) &&
            (groupFilter === null ||
              (useGroupSelect
                ? row.group === groupFilter
                : matches(row.group, groupFilter))) &&
            (statusFilter === "all" ||
              row.enabled === (statusFilter === "enabled")),
        )
        .sort((a, b) => {
          const left = a[sort.column];
          const right = b[sort.column];
          const order =
            typeof left === "number" && typeof right === "number"
              ? left - right
              : collator.compare(String(left), String(right));
          return (sort.descending ? -order : order) || a.index - b.index;
        }),
    [exportRows, nameFilter, groupFilter, useGroupSelect, statusFilter, sort],
  );

  const pageCount = Math.max(1, Math.ceil(rows.length / size));
  const currentPage = Math.min(page, pageCount - 1);
  const pageRows = rows.slice(currentPage * size, (currentPage + 1) * size);
  const pageSelected =
    pageRows.length > 0 && pageRows.every(({ index }) => selected.has(index));

  function resetView() {
    setPage(0);
    setSelected(new Set());
  }

  function selectRows(indices: number[], checked: boolean) {
    setSelected((previous) => {
      const next = new Set(previous);
      for (const index of indices) {
        if (checked) next.add(index);
        else next.delete(index);
      }
      return next;
    });
  }

  function commit(next: Channel[]) {
    let nextPage = currentPage;
    if (groupFilter !== null) {
      const { distinct, hasUngrouped } = getGroups(next);
      const nextUsesSelect = distinct.size <= groupSelectLimit;
      const groupExists =
        groupFilter === "" ? hasUngrouped : distinct.has(groupFilter);
      if (
        nextUsesSelect !== useGroupSelect ||
        (nextUsesSelect && !groupExists)
      ) {
        setGroupFilter(null);
        nextPage = 0;
      }
    }
    onChange(next);
    setEditing(null);
    setPage(nextPage);
    setSelected(new Set());
  }

  function bulk(action: "remove" | "enable" | "disable" | "toggle") {
    const remaining = channels.filter((_, index) => !selected.has(index));
    const changed =
      action === "remove"
        ? []
        : channels.flatMap((channel, index) =>
            selected.has(index)
              ? [
                  {
                    ...channel,
                    enabled:
                      action === "toggle"
                        ? !channel.enabled
                        : action === "enable",
                  },
                ]
              : [],
          );
    commit([...remaining, ...changed]);
  }

  return (
    <>
      <section className="panel playlist">
        <div className="playlist-heading">
          <div>
            <h1>{filename}</h1>
            <p className="muted">
              {original.channels.length} original · {channels.length} in editor
            </p>
          </div>
          <div className="actions">
            <button
              type="button"
              className="danger"
              onClick={() => {
                if (
                  window.confirm(
                    "Clear this playlist and its edits from this browser?",
                  )
                )
                  onClear();
              }}
            >
              Clear playlist
            </button>
            <button
              type="button"
              disabled={!exportRows.length}
              onClick={() =>
                downloadPlaylist(filename, original.header, exportRows)
              }
            >
              Export all ({exportRows.length})
            </button>
            <button
              type="button"
              className="primary"
              disabled={!enabledExportRows.length}
              onClick={() =>
                downloadPlaylist(filename, original.header, enabledExportRows)
              }
            >
              Export enabled only ({enabledExportRows.length})
            </button>
          </div>
        </div>
        <fieldset className="playlist-filters">
          <legend>Editor and export filters</legend>
          <label>
            Excluded language codes
            <input
              value={excludedLanguages}
              placeholder="EN, DE, FR"
              onChange={(event) => {
                setExcludedLanguages(event.currentTarget.value);
                resetView();
              }}
            />
            <span className="muted">
              Edit the comma-separated codes. Leave blank to keep all languages.
            </span>
          </label>
          <label>
            Preferred maximum quality
            <select
              value={maxQuality ?? ""}
              onChange={(event) => {
                const value = event.currentTarget.value;
                setMaxQuality(value === "" ? null : Number(value));
                resetView();
              }}
            >
              <option value="">Keep all quality variants</option>
              {qualityOptions.map(({ value, label }) => (
                <option value={value} key={value}>
                  {label}
                </option>
              ))}
            </select>
            <span className="muted">
              Keep the best match at or below this quality, or the lowest
              available if none qualify.
            </span>
          </label>
          <div className="time-shift-filter">
            <label className="check-label">
              <input
                type="checkbox"
                checked={hideTimeShifts}
                aria-describedby="time-shift-help"
                onChange={(event) => {
                  setHideTimeShifts(event.currentTarget.checked);
                  resetView();
                }}
              />
              Hide time-shifted duplicates
            </label>
            <span className="muted" id="time-shift-help">
              Hide variants like +2 or (+2) when an unshifted channel exists.
            </span>
          </div>
        </fieldset>
        <form
          className="keep"
          onSubmit={(event) => {
            event.preventDefault();
            downloadPlaylist(
              filename,
              original.header,
              keepChannels(
                filterChannels(original.channels, {
                  excludedLanguages,
                  hideTimeShifts,
                  maxQuality,
                }),
                keywords,
              ),
            );
          }}
        >
          <label>
            Keep only from original
            <input
              value={keywords}
              onChange={(event) => setKeywords(event.currentTarget.value)}
              placeholder="News, Discovery, Sports"
            />
          </label>
          <button
            type="submit"
            disabled={!keywords.split(",").some((term) => term.trim())}
          >
            Export matches
          </button>
        </form>
      </section>

      <section className="panel editor" aria-label="Playlist editor">
        <div className="filters">
          <label>
            Channel name
            <input
              value={nameFilter}
              onChange={(event) => {
                setNameFilter(event.currentTarget.value);
                resetView();
              }}
            />
          </label>
          <label className="group-filter">
            Group
            {useGroupSelect ? (
              <select
                value={groupFilter === null ? "" : `group:${groupFilter}`}
                onChange={(event) => {
                  const value = event.currentTarget.value;
                  setGroupFilter(value ? value.slice("group:".length) : null);
                  resetView();
                }}
              >
                <option value="">All groups</option>
                {hasUngrouped && <option value="group:">Ungrouped</option>}
                {[...groups].sort(collator.compare).map((group) => (
                  <option value={`group:${group}`} key={group}>
                    {group}
                  </option>
                ))}
              </select>
            ) : (
              <input
                value={groupFilter ?? ""}
                onChange={(event) => {
                  setGroupFilter(event.currentTarget.value || null);
                  resetView();
                }}
              />
            )}
          </label>
          <label>
            Status
            <select
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(event.currentTarget.value);
                resetView();
              }}
            >
              <option value="all">All</option>
              <option value="enabled">Enabled</option>
              <option value="disabled">Disabled</option>
            </select>
          </label>
          <button
            type="button"
            className="primary"
            onClick={() => setEditing("new")}
          >
            Add channel
          </button>
        </div>
        {editing !== null && (
          <ChannelForm
            key={editing}
            channel={editing === "new" ? blankChannel : channels[editing]}
            position={editing === "new" ? channels.length + 1 : editing + 1}
            maxPosition={channels.length + (editing === "new" ? 1 : 0)}
            onCancel={() => setEditing(null)}
            onSave={(channel, position) => {
              const next = [...channels];
              if (editing !== "new") next.splice(editing, 1);
              next.splice(position - 1, 0, channel);
              commit(next);
            }}
          />
        )}
        {selected.size > 0 && (
          <div className="bulk actions">
            <strong>{selected.size} selected</strong>
            <button type="button" onClick={() => bulk("enable")}>
              Enable
            </button>
            <button type="button" onClick={() => bulk("disable")}>
              Disable
            </button>
            <button type="button" onClick={() => bulk("toggle")}>
              Toggle
            </button>
            <button
              type="button"
              className="danger"
              onClick={() => bulk("remove")}
            >
              Remove selected
            </button>
          </div>
        )}
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col" className="selection-cell">
                  <label className="selection-control">
                    <input
                      type="checkbox"
                      aria-label="Select channels on this page"
                      checked={pageSelected}
                      disabled={!pageRows.length}
                      onChange={(event) =>
                        selectRows(
                          pageRows.map(({ index }) => index),
                          event.currentTarget.checked,
                        )
                      }
                    />
                  </label>
                </th>
                {columns.map(([column, label]) => (
                  <th
                    scope="col"
                    key={column}
                    aria-sort={
                      sort.column === column
                        ? sort.descending
                          ? "descending"
                          : "ascending"
                        : undefined
                    }
                  >
                    <button
                      className="sort"
                      type="button"
                      onClick={() => {
                        setSort({
                          column,
                          descending:
                            column === sort.column && !sort.descending,
                        });
                        setPage(0);
                      }}
                    >
                      {label}
                      {sort.column === column && (
                        <span aria-hidden="true">
                          {sort.descending ? " ↓" : " ↑"}
                        </span>
                      )}
                    </button>
                  </th>
                ))}
                <th scope="col" className="actions-cell">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map((row) => (
                <tr key={row.index}>
                  <td className="selection-cell">
                    <label className="selection-control">
                      <input
                        type="checkbox"
                        aria-label={`Select ${row.name}`}
                        checked={selected.has(row.index)}
                        onChange={(event) =>
                          selectRows([row.index], event.currentTarget.checked)
                        }
                      />
                    </label>
                  </td>
                  <td>{row.index + 1}</td>
                  <td>
                    <span
                      className={`status ${row.enabled ? "enabled" : "disabled"}`}
                    >
                      {row.enabled ? "Enabled" : "Disabled"}
                    </span>
                  </td>
                  <th scope="row">{row.name}</th>
                  <td>{row.group || "—"}</td>
                  <td className="actions-cell">
                    <div className="row-actions">
                      <button
                        type="button"
                        aria-label={`Edit ${row.name}`}
                        onClick={() => setEditing(row.index)}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="danger"
                        aria-label={`Remove ${row.name}`}
                        onClick={() =>
                          commit(
                            channels.filter((_, index) => index !== row.index),
                          )
                        }
                      >
                        Remove
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {!pageRows.length && (
                <tr>
                  <td className="empty" colSpan={6}>
                    No channels match this view.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="pagination">
          <label>
            Rows per page
            <select
              value={size}
              onChange={(event) => {
                setSize(Number(event.currentTarget.value));
                setPage(0);
              }}
            >
              {[50, 100, 200, 500].map((count) => (
                <option key={count}>{count}</option>
              ))}
            </select>
          </label>
          <span>
            Page {currentPage + 1} of {pageCount} · {rows.length} channels
          </span>
          <div className="row-actions">
            <button
              type="button"
              disabled={currentPage === 0}
              onClick={() => setPage(currentPage - 1)}
            >
              Previous
            </button>
            <button
              type="button"
              disabled={currentPage + 1 === pageCount}
              onClick={() => setPage(currentPage + 1)}
            >
              Next
            </button>
          </div>
        </div>
      </section>
    </>
  );
}

function ChannelForm({
  channel,
  position,
  maxPosition,
  onSave,
  onCancel,
}: {
  channel: Channel;
  position: number;
  maxPosition: number;
  onSave: (channel: Channel, position: number) => void;
  onCancel: () => void;
}) {
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="channel-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
    >
      <h2 id="channel-dialog-title">
        {channel === blankChannel ? "Add channel" : "Edit channel"}
      </h2>
      <form
        className="channel-form"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const read = (field: string) => String(data.get(field) ?? "").trim();
          const name = read("name");
          const location = read("location");
          if (!name || !location || location.startsWith("#")) {
            setError(
              "Enter a channel name and a stream location that does not start with #.",
            );
            return;
          }
          onSave(
            {
              ...updateGroup(channel, read("group")),
              name,
              location,
              duration: read("duration"),
              enabled: data.has("enabled"),
            },
            Number(data.get("position")),
          );
        }}
      >
        <label>
          Name
          <input name="name" defaultValue={channel.name} required />
        </label>
        <label>
          Group
          <input name="group" defaultValue={channel.group} />
        </label>
        <label className="location">
          Stream location
          <input name="location" defaultValue={channel.location} required />
        </label>
        <label>
          Duration
          <input
            name="duration"
            type="number"
            step="any"
            defaultValue={channel.duration}
            required
          />
        </label>
        <label>
          Order
          <input
            name="position"
            type="number"
            min={1}
            max={maxPosition}
            defaultValue={position}
            required
          />
        </label>
        <label className="check-label">
          <input
            name="enabled"
            type="checkbox"
            defaultChecked={channel.enabled}
          />
          Enabled
        </label>
        <div className="actions">
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
          <button className="primary" type="submit">
            Save channel
          </button>
        </div>
        {error && (
          <p className="notice" role="alert">
            {error}
          </p>
        )}
      </form>
    </dialog>
  );
}
