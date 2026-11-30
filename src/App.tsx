import { useRef, useState } from "react";
import { Editor } from "./Editor";
import { parsePlaylist } from "./playlist";
import { loadPlaylist, savePlaylist } from "./storage";
import type { SavedPlaylist } from "./storage";

function restore() {
  try {
    return { playlist: loadPlaylist(), error: "" };
  } catch {
    return {
      playlist: null,
      error:
        "Could not restore a saved playlist. Import a file to start again.",
    };
  }
}

export function App() {
  const [{ playlist, error: storageError }, setSession] = useState(restore);
  const [importError, setImportError] = useState("");
  const [loading, setLoading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  function update(next: SavedPlaylist | null) {
    try {
      savePlaylist(next);
      setSession({ playlist: next, error: "" });
    } catch {
      setSession({
        playlist: next,
        error: next
          ? "Could not save to browser storage. Export a copy before closing or reloading this page."
          : "Could not clear browser storage. A saved playlist may reappear after reloading.",
      });
    }
  }

  async function importFile(file?: File) {
    if (!file || loading) return;
    setImportError("");
    setLoading(true);
    try {
      if (!/\.m3u8?$/i.test(file.name))
        throw new Error("Choose an .m3u or .m3u8 playlist.");
      const original = parsePlaylist(await file.text());
      update({ filename: file.name, original, edits: null });
    } catch (error) {
      setImportError(
        error instanceof Error ? error.message : "Could not read the playlist.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <header className="site-header">
        <div className="shell header-inner">
          <strong>M3U Editor</strong>
          <a href="https://github.com/MSerj/m3u-editor">GitHub</a>
        </div>
      </header>
      <main className="shell">
        {storageError && (
          <p className="notice" role="alert">
            {storageError}
          </p>
        )}
        {playlist ? (
          <Editor
            playlist={playlist}
            onChange={(edits) => update({ ...playlist, edits })}
            onClear={() => update(null)}
          />
        ) : (
          <section
            className={`upload panel${dragging ? " dragging" : ""}`}
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={(event) => {
              if (
                !event.currentTarget.contains(
                  event.relatedTarget as Node | null,
                )
              )
                setDragging(false);
            }}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              void importFile(event.dataTransfer.files[0]);
            }}
          >
            <h1>Edit an IPTV playlist</h1>
            <p>Drop an M3U or M3U8 file here or choose one below.</p>
            <input
              ref={input}
              hidden
              type="file"
              accept=".m3u,.m3u8"
              onChange={(event) => {
                void importFile(event.currentTarget.files?.[0]);
                event.currentTarget.value = "";
              }}
            />
            <button
              type="button"
              className="primary"
              disabled={loading}
              onClick={() => input.current?.click()}
            >
              {loading ? "Reading playlist…" : "Choose file"}
            </button>
            {importError && (
              <p className="notice" role="alert">
                {importError}
              </p>
            )}
            <p className="muted">
              Your playlist stays in your browser. Nothing is uploaded.
            </p>
          </section>
        )}
      </main>
    </>
  );
}
