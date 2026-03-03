import React, { useEffect, useMemo, useRef, useState } from "react";
import { NotesApi, getApiBaseUrl } from "../api/client";
import { collectAllTags, formatTags, parseTags } from "../utils/tags";

/**
 * Expected backend Note model (typical):
 * {
 *   id: string|number,
 *   title: string,
 *   content: string,
 *   tags?: string[],
 *   created_at?: string,
 *   updated_at?: string
 * }
 */

function safeString(v) {
  if (v === undefined || v === null) return "";
  return String(v);
}

function dateLabel(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString();
}

function snippet(text, max = 180) {
  const s = safeString(text).replace(/\s+/g, " ").trim();
  if (!s) return "";
  return s.length > max ? `${s.slice(0, max)}…` : s;
}

function normalizeNoteFromApi(note) {
  // Gracefully handle slightly different backends.
  if (!note || typeof note !== "object") return null;
  return {
    id: note.id ?? note.note_id ?? note._id,
    title: safeString(note.title ?? ""),
    content: safeString(note.content ?? note.body ?? ""),
    tags: Array.isArray(note.tags) ? note.tags.map((t) => safeString(t)) : [],
    createdAt: note.created_at ?? note.createdAt ?? null,
    updatedAt: note.updated_at ?? note.updatedAt ?? null,
  };
}

// PUBLIC_INTERFACE
export default function NotesPage() {
  /** Main Notes UI: list/search/filter + editor with CRUD. */
  const [notes, setNotes] = useState([]);
  const [activeId, setActiveId] = useState(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [activeTag, setActiveTag] = useState("");

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [error, setError] = useState("");

  // Editor state (controlled inputs)
  const [draftTitle, setDraftTitle] = useState("");
  const [draftContent, setDraftContent] = useState("");
  const [draftTags, setDraftTags] = useState("");

  const isNew = activeId === "__new__";
  const activeNote = useMemo(() => notes.find((n) => n.id === activeId) || null, [notes, activeId]);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  async function refresh({ keepSelection = true } = {}) {
    setLoading(true);
    setError("");
    try {
      const res = await NotesApi.listNotes({ q: searchQuery, tag: activeTag });
      const list = Array.isArray(res) ? res : res?.items || res?.notes || [];
      const normalized = (list || []).map(normalizeNoteFromApi).filter(Boolean);

      if (!mountedRef.current) return;
      setNotes(normalized);

      if (!keepSelection) {
        setActiveId(null);
      } else if (activeId && activeId !== "__new__") {
        // If active note no longer exists, clear selection
        const stillThere = normalized.some((n) => n.id === activeId);
        if (!stillThere) setActiveId(null);
      }
    } catch (e) {
      if (!mountedRef.current) return;
      setError(e?.message || "Failed to load notes.");
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }

  // initial load
  useEffect(() => {
    refresh({ keepSelection: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // reload when filters change (debounced)
  useEffect(() => {
    const t = setTimeout(() => {
      refresh({ keepSelection: true });
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery, activeTag]);

  // Update editor when selection changes
  useEffect(() => {
    if (activeId === "__new__") {
      setDraftTitle("");
      setDraftContent("");
      setDraftTags("");
      return;
    }
    if (!activeNote) return;
    setDraftTitle(activeNote.title || "");
    setDraftContent(activeNote.content || "");
    setDraftTags(formatTags(activeNote.tags || []));
  }, [activeId, activeNote]);

  const allTags = useMemo(() => collectAllTags(notes), [notes]);

  function startNew() {
    setActiveId("__new__");
    setError("");
  }

  function selectNote(id) {
    setActiveId(id);
    setError("");
  }

  function clearFilters() {
    setSearchQuery("");
    setActiveTag("");
  }

  async function onSave() {
    setError("");
    const title = draftTitle.trim();
    const content = draftContent.trim();
    const tags = parseTags(draftTags);

    if (!title) {
      setError("Title is required.");
      return;
    }
    if (!content) {
      setError("Content is required.");
      return;
    }

    setSaving(true);
    try {
      if (isNew) {
        const created = await NotesApi.createNote({ title, content, tags });
        const normalized = normalizeNoteFromApi(created) || {
          id: created?.id ?? `${Date.now()}`,
          title,
          content,
          tags,
          createdAt: created?.created_at ?? null,
          updatedAt: created?.updated_at ?? null,
        };

        // Optimistic: add locally first for snappy UI
        setNotes((prev) => [normalized, ...prev]);
        setActiveId(normalized.id);
      } else if (activeNote) {
        const updated = await NotesApi.updateNote(activeNote.id, { title, content, tags });
        const normalized = normalizeNoteFromApi(updated) || { ...activeNote, title, content, tags };

        setNotes((prev) => prev.map((n) => (n.id === activeNote.id ? normalized : n)));
      }

      // Sync with server to ensure canonical order/fields
      await refresh({ keepSelection: true });
    } catch (e) {
      setError(e?.message || "Save failed.");
    } finally {
      setSaving(false);
    }
  }

  async function onDelete(id) {
    if (!id || id === "__new__") return;
    setError("");
    const ok = window.confirm("Delete this note? This cannot be undone.");
    if (!ok) return;

    setDeletingId(id);
    try {
      await NotesApi.deleteNote(id);
      setNotes((prev) => prev.filter((n) => n.id !== id));
      if (activeId === id) setActiveId(null);
      await refresh({ keepSelection: true });
    } catch (e) {
      setError(e?.message || "Delete failed.");
    } finally {
      setDeletingId(null);
    }
  }

  const editorHint = useMemo(() => {
    const base = getApiBaseUrl();
    return `API: ${base}`;
  }, []);

  return (
    <div className="retroApp">
      <div className="retroHeader" role="banner">
        <div className="retroHeaderInner">
          <div className="brand" aria-label="Notemaster">
            <div className="brandTitle">
              NOTE<span>MASTER</span>
            </div>
            <div className="brandSub">retro • neon • notes</div>
          </div>

          <div className="headerActions">
            <span className="pill pillCyan" title={editorHint}>
              <span className="muted">connected</span>
            </span>
            <button className="btn btnPrimary" onClick={startNew}>
              + New Note
            </button>
          </div>
        </div>
      </div>

      <main className="container">
        {error ? (
          <div className="alert alertError" role="alert" aria-live="polite" style={{ marginBottom: 12 }}>
            {error}
          </div>
        ) : null}

        <div className="grid">
          {/* Sidebar */}
          <section className="panel" aria-label="Filters and tags">
            <div className="panelHeader">
              <div className="panelTitle">Filters</div>
              <button className="btn btnSmall btnGhost" onClick={clearFilters} type="button">
                Clear
              </button>
            </div>
            <div className="panelBody">
              <div className="stack">
                <div className="stack" style={{ gap: 6 }}>
                  <div className="label">Search</div>
                  <input
                    className="input"
                    placeholder="Search title/content…"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    aria-label="Search notes"
                  />
                  <div className="muted" style={{ fontSize: 12 }}>
                    Tip: try <span className="kbd">meeting</span> or <span className="kbd">todo</span>
                  </div>
                </div>

                <div className="stack" style={{ gap: 6 }}>
                  <div className="label">Tags</div>
                  <div className="row" style={{ flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className={`btn btnSmall ${activeTag === "" ? "btnPrimary" : ""}`}
                      onClick={() => setActiveTag("")}
                    >
                      All
                    </button>

                    {allTags.length === 0 ? (
                      <span className="muted" style={{ fontSize: 12 }}>
                        No tags yet.
                      </span>
                    ) : null}

                    {allTags.map((t) => (
                      <button
                        key={t}
                        type="button"
                        className={`btn btnSmall ${activeTag === t ? "btnPrimary" : ""}`}
                        onClick={() => setActiveTag(t)}
                        aria-pressed={activeTag === t}
                      >
                        #{t}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="alert" role="note">
                  <div style={{ marginBottom: 6, fontWeight: 800, letterSpacing: "0.08em" }}>Shortcuts</div>
                  <div className="muted">
                    Create: <span className="kbd">New Note</span> • Save: <span className="kbd">Save</span>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Main */}
          <section className="panel" aria-label="Notes list and editor">
            <div className="panelHeader">
              <div className="panelTitle">Notes</div>
              <div className="muted" style={{ fontFamily: "var(--r-mono)", fontSize: 12 }}>
                {loading ? "Loading…" : `${notes.length} note${notes.length === 1 ? "" : "s"}`}
              </div>
            </div>

            <div className="panelBody">
              <div className="grid" style={{ gridTemplateColumns: "1fr 1.1fr" }}>
                {/* List */}
                <div className="noteList" aria-label="Notes list">
                  {notes.length === 0 && !loading ? (
                    <div className="muted">
                      No notes found. Create one with <span className="kbd">New Note</span>.
                    </div>
                  ) : null}

                  {notes.map((n) => (
                    <article
                      key={n.id}
                      className={`noteCard ${activeId === n.id ? "noteCardActive" : ""}`}
                      onClick={() => selectNote(n.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") selectNote(n.id);
                      }}
                      aria-label={`Open note ${n.title || "Untitled"}`}
                    >
                      <h3 className="noteTitle">{n.title || "Untitled"}</h3>
                      <div className="noteMeta">
                        {n.updatedAt ? <span>Updated: {dateLabel(n.updatedAt) || "—"}</span> : null}
                        {n.tags?.length ? <span>•</span> : null}
                        {n.tags?.slice(0, 3).map((t) => (
                          <span key={t} className="pill pillPink">
                            #{t}
                          </span>
                        ))}
                        {n.tags?.length > 3 ? <span className="muted">+{n.tags.length - 3}</span> : null}
                      </div>
                      <div className="noteSnippet">{snippet(n.content)}</div>

                      <div className="row" style={{ marginTop: 10, justifyContent: "space-between" }}>
                        <button
                          className="btn btnSmall btnDanger"
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDelete(n.id);
                          }}
                          disabled={deletingId === n.id}
                          aria-label={`Delete note ${n.title || "Untitled"}`}
                        >
                          {deletingId === n.id ? "Deleting…" : "Delete"}
                        </button>
                        <span className="muted" style={{ fontFamily: "var(--r-mono)", fontSize: 12 }}>
                          id: {safeString(n.id)}
                        </span>
                      </div>
                    </article>
                  ))}
                </div>

                {/* Editor */}
                <div aria-label="Note editor">
                  <div className="stack">
                    <div className="stack" style={{ gap: 6 }}>
                      <div className="label">{isNew ? "New note title" : "Title"}</div>
                      <input
                        className="input"
                        value={draftTitle}
                        onChange={(e) => setDraftTitle(e.target.value)}
                        placeholder="e.g., Laser-focused ideas"
                        aria-label="Note title"
                      />
                    </div>

                    <div className="stack" style={{ gap: 6 }}>
                      <div className="label">Tags (comma-separated)</div>
                      <input
                        className="input"
                        value={draftTags}
                        onChange={(e) => setDraftTags(e.target.value)}
                        placeholder="work, ideas, personal"
                        aria-label="Note tags"
                      />
                    </div>

                    <div className="stack" style={{ gap: 6 }}>
                      <div className="label">Content</div>
                      <textarea
                        className="textarea"
                        value={draftContent}
                        onChange={(e) => setDraftContent(e.target.value)}
                        placeholder="Write something…"
                        aria-label="Note content"
                      />
                    </div>

                    <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
                      <div className="muted" style={{ fontFamily: "var(--r-mono)", fontSize: 12 }}>
                        {activeNote?.updatedAt ? `Last updated: ${dateLabel(activeNote.updatedAt) || "—"}` : isNew ? "New note" : "Select a note"}
                      </div>
                      <div className="row">
                        <button className="btn btnPrimary" type="button" onClick={onSave} disabled={saving}>
                          {saving ? "Saving…" : "Save"}
                        </button>
                        <button
                          className="btn"
                          type="button"
                          onClick={() => refresh({ keepSelection: true })}
                          disabled={loading}
                          aria-label="Refresh notes"
                        >
                          Refresh
                        </button>
                      </div>
                    </div>

                    <div className="alert" role="note">
                      <div style={{ fontWeight: 800, letterSpacing: "0.08em", marginBottom: 6 }}>Retro Status</div>
                      <div className="muted" style={{ lineHeight: 1.5 }}>
                        {loading ? "Scanning databanks…" : "Ready."} {saving ? "Writing to disk…" : ""}{" "}
                        <span className="muted">{editorHint}</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="muted" style={{ marginTop: 12, fontSize: 12, fontFamily: "var(--r-mono)" }}>
                If you see errors, ensure the backend is running and set <span className="kbd">REACT_APP_API_BASE_URL</span>.
              </div>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
