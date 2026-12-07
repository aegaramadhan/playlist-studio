import SpicetifyReact from "react";
import { fmt, getT } from "../i18n";
import { getStarterTemplates } from "../storage";
import type { Language, PlaylistTargetRef, SavedWorkflow, TrackItem } from "../types";
import { PlaylistMultiPicker } from "./PlaylistMultiPicker";

const React = SpicetifyReact;
const { useEffect, useRef, useState } = React;

type NativeDialogProps = {
  open: boolean;
  onClose: () => void;
  titleId: string;
  title: string;
  closeLabel: string;
  wide?: boolean;
  children: React.ReactNode;
};

function NativeDialog({
  open,
  onClose,
  titleId,
  title,
  closeLabel,
  wide,
  children,
}: NativeDialogProps) {
  const ref = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.returnValue = "";
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Fallback light-dismiss for runtimes without native closedby support
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if ("closedBy" in HTMLDialogElement.prototype) return;

    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        dialog.close();
      }
      pressedOutside = false;
    };
    dialog.addEventListener("pointerdown", onDown);
    dialog.addEventListener("pointerup", onUp);
    return () => {
      dialog.removeEventListener("pointerdown", onDown);
      dialog.removeEventListener("pointerup", onUp);
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className={`ps-dialog ${wide ? "ps-dialog-wide" : ""}`}
      aria-labelledby={titleId}
      {...({ closedby: "any" } as any)}
      onClose={() => {
        if (ref.current) ref.current.returnValue = "";
        onClose();
      }}
    >
      <div className="ps-dialog-header">
        <h1 id={titleId} className="ps-dialog-title">
          {title}
        </h1>
        <button type="button" className="ps-dialog-close" onClick={onClose} aria-label={closeLabel}>
          ×
        </button>
      </div>
      <div className="ps-dialog-body">{children}</div>
    </dialog>
  );
}

export function SaveWorkflowModal({
  open,
  lang,
  initialName,
  onClose,
  onSave,
}: {
  open: boolean;
  lang: Language;
  initialName: string;
  onClose: () => void;
  onSave: (name: string, description: string) => void;
}) {
  const t = getT(lang);
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState("");
  const [nameInvalid, setNameInvalid] = useState(false);

  useEffect(() => {
    if (open) {
      setName(initialName);
      setDescription("");
      setNameInvalid(false);
    }
  }, [open, initialName]);

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    if (!form.checkValidity() || !name.trim()) {
      setNameInvalid(true);
      form.querySelector<HTMLInputElement>("#ps-wf-name")?.focus();
      return;
    }
    onSave(name.trim(), description.trim());
    onClose();
  };

  return (
    <NativeDialog
      open={open}
      onClose={onClose}
      titleId="ps-save-wf-title"
      title={t.modals.saveWorkflowTitle}
      closeLabel={t.modals.close}
    >
      <form className="ps-form" noValidate onSubmit={handleSubmit}>
        <div className="ps-field">
          <label htmlFor="ps-wf-name">{t.modals.workflowName}</label>
          <input
            id="ps-wf-name"
            type="text"
            required
            autoFocus
            value={name}
            aria-invalid={nameInvalid ? "true" : "false"}
            aria-describedby={nameInvalid ? "ps-wf-name-err" : undefined}
            onChange={(e) => {
              setName(e.target.value);
              if (nameInvalid && e.target.value.trim()) setNameInvalid(false);
            }}
            onBlur={() => setNameInvalid(!name.trim())}
          />
          {nameInvalid && (
            <div id="ps-wf-name-err" className="ps-error-msg">
              {t.modals.workflowNameReq}
            </div>
          )}
        </div>
        <div className="ps-field">
          <label htmlFor="ps-wf-desc">{t.modals.workflowDesc}</label>
          <input
            id="ps-wf-desc"
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
        <div className="ps-dialog-actions">
          <button type="button" className="ps-btn-secondary" onClick={onClose}>
            {t.modals.cancel}
          </button>
          <button type="submit" className="ps-btn-primary">
            {t.modals.saveBtn}
          </button>
        </div>
      </form>
    </NativeDialog>
  );
}

export function WorkflowLibraryModal({
  open,
  lang,
  savedWorkflows,
  onClose,
  onLoad,
  onDelete,
  onExportCurrent,
  onImportJson,
}: {
  open: boolean;
  lang: Language;
  savedWorkflows: SavedWorkflow[];
  onClose: () => void;
  onLoad: (wf: SavedWorkflow) => void;
  onDelete: (id: string) => void;
  onExportCurrent: () => void;
  onImportJson: (raw: string) => void;
}) {
  const t = getT(lang);
  const [tab, setTab] = useState<"saved" | "templates">("saved");
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const templates = getStarterTemplates(lang);

  return (
    <NativeDialog
      open={open}
      onClose={onClose}
      titleId="ps-wf-lib-title"
      title={t.modals.libraryTitle}
      closeLabel={t.modals.close}
      wide
    >
      <div className="ps-lib-topbar">
        <div className="ps-seg-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "saved"}
            className={`ps-seg-tab ${tab === "saved" ? "is-active" : ""}`}
            onClick={() => setTab("saved")}
          >
            {t.modals.savedTab} ({savedWorkflows.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "templates"}
            className={`ps-seg-tab ${tab === "templates" ? "is-active" : ""}`}
            onClick={() => setTab("templates")}
          >
            {t.modals.templatesTab} ({templates.length})
          </button>
        </div>

        <div className="ps-lib-io">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            style={{ display: "none" }}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              file.text().then(onImportJson);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            className="ps-btn-secondary"
            onClick={() => fileInputRef.current?.click()}
          >
            {t.modals.importJson}
          </button>
          <button type="button" className="ps-btn-secondary" onClick={onExportCurrent}>
            {t.modals.exportJson}
          </button>
        </div>
      </div>

      <div className="ps-lib-list">
        {tab === "saved" ? (
          savedWorkflows.length === 0 ? (
            <p className="ps-lib-empty">{t.modals.noSaved}</p>
          ) : (
            savedWorkflows.map((wf) => (
              <div key={wf.id} className="ps-lib-card">
                <div className="ps-lib-card-info">
                  <strong className="single-line">{wf.name}</strong>
                  {wf.description && <span className="ps-lib-desc">{wf.description}</span>}
                  <span className="ps-lib-meta">
                    {wf.nodes.length} nodes · {wf.updatedAt}
                  </span>
                </div>
                <div className="ps-lib-card-actions">
                  <button
                    type="button"
                    className="ps-btn-primary"
                    onClick={() => {
                      onLoad(wf);
                      onClose();
                    }}
                  >
                    {t.modals.loadBtn}
                  </button>
                  <button
                    type="button"
                    className="ps-btn-danger"
                    onClick={() => onDelete(wf.id)}
                  >
                    {t.modals.deleteBtn}
                  </button>
                </div>
              </div>
            ))
          )
        ) : (
          templates.map((tpl) => (
            <div key={tpl.id} className="ps-lib-card">
              <div className="ps-lib-card-info">
                <strong className="single-line">{tpl.name}</strong>
                {tpl.description && <span className="ps-lib-desc">{tpl.description}</span>}
                <span className="ps-lib-meta">{tpl.nodes.length} nodes</span>
              </div>
              <div className="ps-lib-card-actions">
                <button
                  type="button"
                  className="ps-btn-primary"
                  onClick={() => {
                    onLoad(tpl);
                    onClose();
                  }}
                >
                  {t.modals.loadBtn}
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </NativeDialog>
  );
}

export function SavePlaylistModal({
  open,
  lang,
  defaultName,
  trackCount,
  onClose,
  onSaveNew,
}: {
  open: boolean;
  lang: Language;
  defaultName: string;
  trackCount: number;
  onClose: () => void;
  onSaveNew: (name: string) => Promise<void>;
}) {
  const t = getT(lang);
  const [newName, setNewName] = useState(defaultName);
  const [nameInvalid, setNameInvalid] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setNewName(defaultName || "Playlist Studio Mix");
      setNameInvalid(false);
      setSaving(false);
    }
  }, [open, defaultName]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!newName.trim()) {
      setNameInvalid(true);
      e.currentTarget.querySelector<HTMLInputElement>("#ps-new-pl-name")?.focus();
      return;
    }
    setSaving(true);
    try {
      await onSaveNew(newName.trim());
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <NativeDialog
      open={open}
      onClose={onClose}
      titleId="ps-save-pl-title"
      title={`${t.modals.savePlaylistTitle} (${trackCount})`}
      closeLabel={t.modals.close}
    >
      <form className="ps-form" noValidate onSubmit={handleSubmit}>
        <div className="ps-field">
          <label htmlFor="ps-new-pl-name">{t.modals.newPlaylistName}</label>
          <input
            id="ps-new-pl-name"
            type="text"
            required
            autoFocus
            value={newName}
            aria-invalid={nameInvalid ? "true" : "false"}
            aria-describedby={nameInvalid ? "ps-new-pl-err" : undefined}
            onChange={(e) => {
              setNewName(e.target.value);
              if (nameInvalid && e.target.value.trim()) setNameInvalid(false);
            }}
            onBlur={() => setNameInvalid(!newName.trim())}
          />
          {nameInvalid && (
            <div id="ps-new-pl-err" className="ps-error-msg">
              {t.modals.newPlaylistNameReq}
            </div>
          )}
        </div>

        <div className="ps-dialog-actions">
          <button type="button" className="ps-btn-secondary" onClick={onClose} disabled={saving}>
            {t.modals.cancel}
          </button>
          <button type="submit" className="ps-btn-primary" disabled={saving}>
            {saving ? t.modals.saving : t.modals.savePlaylistBtn}
          </button>
        </div>
      </form>
    </NativeDialog>
  );
}

export function AddToExistingPlaylistsModal({
  open,
  lang,
  trackCount,
  onClose,
  onApply,
}: {
  open: boolean;
  lang: Language;
  trackCount: number;
  onClose: () => void;
  onApply: (
    targets: PlaylistTargetRef[],
    mode: "append" | "replace",
    skipDupes: boolean
  ) => Promise<void>;
}) {
  const t = getT(lang);
  const [targets, setTargets] = useState<PlaylistTargetRef[]>([]);
  const [updateMode, setUpdateMode] = useState<"append" | "replace">("append");
  const [skipDupes, setSkipDupes] = useState(true);
  const [selectionError, setSelectionError] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setSelectionError(false);
      setSaving(false);
    }
  }, [open]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (targets.length === 0) {
      setSelectionError(true);
      return;
    }
    setSaving(true);
    try {
      await onApply(targets, updateMode, skipDupes);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <NativeDialog
      open={open}
      onClose={onClose}
      titleId="ps-add-existing-pl-title"
      title={fmt(t.modals.addToExistingTitle, { n: trackCount })}
      closeLabel={t.modals.close}
    >
      <form className="ps-form" noValidate onSubmit={handleSubmit}>
        <PlaylistMultiPicker
          lang={lang}
          idPrefix="ps-modal-mpl"
          selectedTargets={targets}
          onChangeTargets={(next) => {
            setTargets(next);
            if (selectionError && next.length > 0) setSelectionError(false);
          }}
        />
        {selectionError && (
          <div className="ps-error-msg">{t.modals.targetPlaylistsReq}</div>
        )}

        <div className="ps-field">
          <label htmlFor="ps-existing-update-mode">{t.modals.updateMode}</label>
          <select
            id="ps-existing-update-mode"
            value={updateMode}
            onChange={(e) => setUpdateMode(e.target.value as "append" | "replace")}
          >
            <option value="append">{t.modals.updateAppend}</option>
            <option value="replace">{t.modals.updateReplace}</option>
          </select>
        </div>

        {updateMode === "append" && (
          <label className="ps-checkbox-row">
            <input
              type="checkbox"
              checked={skipDupes}
              onChange={(e) => setSkipDupes(e.target.checked)}
            />
            <span>{t.modals.skipDuplicates}</span>
          </label>
        )}

        <div className="ps-dialog-actions">
          <button type="button" className="ps-btn-secondary" onClick={onClose} disabled={saving}>
            {t.modals.cancel}
          </button>
          <button type="submit" className="ps-btn-primary" disabled={saving || targets.length === 0}>
            {saving
              ? t.modals.saving
              : fmt(t.modals.applyAddPlaylistsBtn, { n: targets.length })}
          </button>
        </div>
      </form>
    </NativeDialog>
  );
}

export function SettingsModal({
  open,
  lang,
  onClose,
  onChangeLanguage,
}: {
  open: boolean;
  lang: Language;
  onClose: () => void;
  onChangeLanguage: (lang: Language) => void;
}) {
  const t = getT(lang);
  return (
    <NativeDialog
      open={open}
      onClose={onClose}
      titleId="ps-settings-title"
      title={t.modals.settingsTitle}
      closeLabel={t.modals.close}
    >
      <div className="ps-form">
        <div className="ps-field">
          <label htmlFor="ps-lang-select">{t.modals.languageLabel}</label>
          <select
            id="ps-lang-select"
            value={lang}
            onChange={(e) => onChangeLanguage(e.target.value as Language)}
          >
            <option value="id">Bahasa Indonesia</option>
            <option value="en">English</option>
          </select>
        </div>
        <div className="ps-dialog-actions">
          <button type="button" className="ps-btn-primary" onClick={onClose}>
            {t.modals.close}
          </button>
        </div>
      </div>
    </NativeDialog>
  );
}

export function HelpModal({
  open,
  lang,
  onClose,
}: {
  open: boolean;
  lang: Language;
  onClose: () => void;
}) {
  const t = getT(lang);
  return (
    <NativeDialog
      open={open}
      onClose={onClose}
      titleId="ps-help-title"
      title={t.modals.helpTitle}
      closeLabel={t.modals.close}
    >
      <ol className="ps-help-list">
        {t.modals.helpSteps.map((step, i) => (
          <li key={i}>{step}</li>
        ))}
      </ol>
      <div className="ps-dialog-actions">
        <button type="button" className="ps-btn-primary" onClick={onClose}>
          {t.modals.close}
        </button>
      </div>
    </NativeDialog>
  );
}

export function ConfirmDialog({
  open,
  lang,
  title,
  description,
  onClose,
  onConfirm,
}: {
  open: boolean;
  lang: Language;
  title: string;
  description: string;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const t = getT(lang);
  return (
    <NativeDialog
      open={open}
      onClose={onClose}
      titleId="ps-confirm-title"
      title={title}
      closeLabel={t.modals.close}
    >
      <p className="ps-confirm-desc">{description}</p>
      <div className="ps-dialog-actions">
        <button type="button" className="ps-btn-secondary" autoFocus onClick={onClose}>
          {t.modals.cancel}
        </button>
        <button
          type="button"
          className="ps-btn-danger"
          onClick={() => {
            onConfirm();
            onClose();
          }}
        >
          {t.modals.confirm}
        </button>
      </div>
    </NativeDialog>
  );
}

export function InspectNodeModal({
  open,
  lang,
  nodeTitle,
  tracks,
  onClose,
  onPlayTracks,
}: {
  open: boolean;
  lang: Language;
  nodeTitle: string;
  tracks: TrackItem[];
  onClose: () => void;
  onPlayTracks: (uris: string[], startUri?: string) => void;
}) {
  const t = getT(lang);
  const [filter, setFilter] = useState("");

  useEffect(() => {
    if (open) setFilter("");
  }, [open]);

  const filtered = tracks.filter((tr) => {
    const q = filter.trim().toLowerCase();
    if (!q) return true;
    return (
      tr.name.toLowerCase().includes(q) ||
      tr.artists.join(", ").toLowerCase().includes(q) ||
      tr.album.toLowerCase().includes(q)
    );
  });

  const formatMs = (ms: number) => {
    const s = Math.floor(ms / 1000);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  };

  return (
    <NativeDialog
      open={open}
      onClose={onClose}
      titleId="ps-inspect-node-title"
      title={`${t.toolbar.inspectNodeTitle}: ${nodeTitle} (${tracks.length})`}
      closeLabel={t.modals.close}
      wide
    >
      <div className="ps-inspect-toolbar">
        <input
          type="search"
          className="ps-result-search"
          aria-label={t.result.filterPlaceholder}
          placeholder={t.result.filterPlaceholder}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        <button
          type="button"
          className="ps-btn-primary"
          disabled={filtered.length === 0}
          onClick={() => onPlayTracks(filtered.map((tr) => tr.uri))}
        >
          {t.result.playAll} ({filtered.length})
        </button>
      </div>

      <div
        tabIndex={0}
        role="region"
        aria-labelledby="ps-inspect-node-title"
        className="ps-table-wrapper ps-inspect-table-wrap"
      >
        <table className="ps-result-table">
          <thead>
            <tr>
              <th scope="col" className="col-idx">{t.result.colIndex}</th>
              <th scope="col" className="col-track">{t.result.colTrack}</th>
              <th scope="col" className="col-album">{t.result.colAlbum}</th>
              <th scope="col" className="col-dur">{t.result.colDuration}</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((tr, i) => (
              <tr key={`${tr.uri}-${i}`} className={i >= 20 ? "ps-track-row-deferred" : undefined}>
                <td className="col-idx">
                  <button
                    type="button"
                    className="ps-row-play"
                    aria-label={`Play ${tr.name}`}
                    onClick={() => onPlayTracks(filtered.map((x) => x.uri), tr.uri)}
                  >
                    {i + 1}
                  </button>
                </td>
                <th scope="row" className="col-track">
                  <div className="ps-track-cell">
                    {tr.albumImage ? (
                      <img src={tr.albumImage} alt="" className="ps-track-cover" loading="lazy" />
                    ) : (
                      <div className="ps-track-cover ps-cover-placeholder" />
                    )}
                    <div className="ps-track-meta">
                      <span className="ps-track-name single-line">{tr.name}</span>
                      <span className="ps-track-artist single-line">{tr.artists.join(", ")}</span>
                    </div>
                  </div>
                </th>
                <td className="col-album">
                  <span className="single-line">{tr.album}</span>
                </td>
                <td className="col-dur">{formatMs(tr.durationMs)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="ps-dialog-actions">
        <span className="ps-lib-meta" style={{ marginInlineEnd: "auto", alignSelf: "center" }}>
          {fmt(t.result.totalTracks, { n: filtered.length })}
        </span>
        <button type="button" className="ps-btn-secondary" onClick={onClose}>
          {t.modals.close}
        </button>
      </div>
    </NativeDialog>
  );
}
