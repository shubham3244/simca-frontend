import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react';
import { toast } from 'sonner';
import { cn } from '../../../utils/cn';
import { useConfirm } from '../../../components/ui/ConfirmDialog';
import { ProgressBar } from '../../../components/ui/ProgressBar';
import {
  claimsApi,
  CLAIM_DOCUMENT_KINDS,
  type ClaimDocument,
  type ClaimDocumentKind,
} from '../api/claims.api';
import type { ClaimPart } from '../types/claim-detail.types';

/**
 * Documents section on the CSR claim page (Sprint 3.12).
 *
 * v1 workflow (Akash, 2026-06-22): the workshop EMAILS the invoice → the CSR
 * drops files here, tags each with a `kind`, and they save. Maps to the
 * claim-documents backend (POST/GET/GET/DELETE /v1/claims/:id/documents).
 *
 * Build rules carried from the verified design handoff:
 *  - Tag flow = STAGE client-side → pick a kind → POST with that kind (the
 *    backend takes `kind` in the multipart body, so no API change). Upload
 *    only starts after a kind is chosen, so the uploading row already shows
 *    its tag. One file per POST — multi-file is a loop.
 *  - The "Needed to complete this claim" checklist is claim-driven & REACTIVE:
 *    invoice always required; calibration report required ONLY when the claim
 *    already has a non-CAL-NONE CALIBRATION line (there is no ADAS-glass
 *    detection in the system); photos optional. NO "send to insurer" step.
 *  - PDF/JPG/PNG + 10 MB is enforced client-side (the BE has no fileFilter).
 *  - A saved document's `kind` is shown as a static tag — there is no PATCH
 *    endpoint to re-tag, so the type menu is only on STAGED (not-yet-saved)
 *    rows. Re-tagging a saved file is a backend follow-up.
 */
interface DocumentsSectionProps {
  claimIdOrRef: string | null;
  isClaimSaved: boolean;
  /** Claim parts — read only to decide if a calibration report is required. */
  parts:        ClaimPart[];
}

const MAX_BYTES = 10 * 1024 * 1024; // 10 MB — matches the backend cap
const ACCEPT = '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png';
const ALLOWED_EXT = ['pdf', 'jpg', 'jpeg', 'png'];

const KIND_META: Record<ClaimDocumentKind, { label: string; dot: string; text: string }> = {
  INVOICE_ANNEXURE:   { label: 'Invoice / annexure', dot: 'bg-blue-500',     text: 'text-blue-700' },
  // Teal — NOT violet (violet is reserved for the INVOICED status pill).
  CALIBRATION_REPORT: { label: 'Calibration report', dot: 'bg-[#0E7C86]',    text: 'text-[#0E7C86]' },
  PHOTO:              { label: 'Photo',               dot: 'bg-green-500',    text: 'text-green-700' },
  OTHER:              { label: 'Other',               dot: 'bg-gray-400',     text: 'text-muted-foreground' },
};

function kindMeta(kind: string) {
  return KIND_META[kind as ClaimDocumentKind] ?? KIND_META.OTHER;
}

interface StagedFile {
  localId:  string;
  file:     File;
  status:   'staged' | 'uploading' | 'error';
  progress: number;
  /** The last-picked kind — kept so an upload-failure row can retry in one
   *  click (the staged File is still in memory). Undefined until tagged. */
  kind?:    ClaimDocumentKind;
  /** Set when status === 'error'. */
  error?:   string;
  /** True when the error is a size overflow (offer "Choose a smaller file"). */
  tooBig?:  boolean;
}

export function DocumentsSection({ claimIdOrRef, isClaimSaved, parts }: DocumentsSectionProps) {
  const confirm = useConfirm();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const localIdRef = useRef(0);
  const nextLocalId = () => String((localIdRef.current += 1));

  const [docs, setDocs]           = useState<ClaimDocument[]>([]);
  const [loading, setLoading]     = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [staged, setStaged]       = useState<StagedFile[]>([]);
  const [dragging, setDragging]   = useState(false);

  const loadDocs = useCallback(async () => {
    if (!claimIdOrRef) return;
    setLoading(true);
    setLoadError(null);
    try {
      setDocs(await claimsApi.listDocuments(claimIdOrRef));
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load documents');
    } finally {
      setLoading(false);
    }
  }, [claimIdOrRef]);

  // Initial / claim-switch load. The `ignore` flag drops a late-resolving
  // response so an old claim's documents can't clobber the current claim's.
  // (The parent also keys this component on the claim, which remounts it on a
  // switch — belt and suspenders against the cross-claim race.)
  useEffect(() => {
    if (!isClaimSaved || !claimIdOrRef) return;
    let ignore = false;
    setLoading(true);
    setLoadError(null);
    claimsApi.listDocuments(claimIdOrRef)
      .then((d) => { if (!ignore) setDocs(d); })
      .catch((err) => { if (!ignore) setLoadError(err instanceof Error ? err.message : 'Failed to load documents'); })
      .finally(() => { if (!ignore) setLoading(false); });
    return () => { ignore = true; };
  }, [isClaimSaved, claimIdOrRef]);

  // ── Staging (option c: hold client-side, tag, then POST) ───────────────────
  const stageFiles = (files: File[]) => {
    if (files.length === 0) return;
    const entries: StagedFile[] = files.map((file) => {
      const ext   = file.name.split('.').pop()?.toLowerCase() ?? '';
      const tooBig = file.size > MAX_BYTES;
      const badType = !ALLOWED_EXT.includes(ext);
      if (badType) {
        return { localId: nextLocalId(), file, status: 'error', progress: 0, error: 'Unsupported type — PDF, JPG, or PNG only' };
      }
      if (tooBig) {
        return { localId: nextLocalId(), file, status: 'error', progress: 0, tooBig: true, error: `${formatBytes(file.size)} — over the 10 MB limit.` };
      }
      return { localId: nextLocalId(), file, status: 'staged', progress: 0 };
    });
    setStaged((prev) => [...prev, ...entries]);
  };

  const handleInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) stageFiles(Array.from(e.target.files));
    e.target.value = ''; // allow re-selecting the same file
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    stageFiles(Array.from(e.dataTransfer.files));
  };

  const discardStaged = (localId: string) =>
    setStaged((prev) => prev.filter((s) => s.localId !== localId));

  // Picking a kind on a staged row triggers the POST with that kind.
  const saveStaged = async (localId: string, kind: ClaimDocumentKind) => {
    if (!claimIdOrRef) return;
    const entry = staged.find((s) => s.localId === localId);
    if (!entry) return;

    setStaged((prev) => prev.map((s) =>
      s.localId === localId ? { ...s, status: 'uploading', progress: 0, error: undefined, kind } : s,
    ));
    try {
      await claimsApi.uploadDocument(claimIdOrRef, entry.file, kind, (pct) => {
        setStaged((prev) => prev.map((s) =>
          s.localId === localId ? { ...s, progress: pct } : s,
        ));
      });
      discardStaged(localId);
      await loadDocs();
      toast.success(`${entry.file.name} uploaded & tagged`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Upload failed';
      setStaged((prev) => prev.map((s) =>
        s.localId === localId ? { ...s, status: 'error', error: message, tooBig: false } : s,
      ));
      toast.error(message);
    }
  };

  const handleDownload = async (doc: ClaimDocument) => {
    if (!claimIdOrRef) return;
    try {
      await claimsApi.downloadDocument(claimIdOrRef, doc.id, doc.name);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Download failed');
    }
  };

  const handleDelete = async (doc: ClaimDocument) => {
    if (!claimIdOrRef) return;
    const ok = await confirm({
      title:        `Delete ${doc.name}?`,
      message:      "This can't be undone.",
      confirmLabel: 'Delete',
      cancelLabel:  'Keep',
      variant:      'destructive',
    });
    if (!ok) return;
    try {
      await claimsApi.deleteDocument(claimIdOrRef, doc.id);
      await loadDocs();
      toast.success(`${doc.name} removed`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  // ── Completion checklist (reactive) ────────────────────────────────────────
  const needsCalibration = parts.some(
    (p) => (p.lineType ?? '').toUpperCase() === 'CALIBRATION'
      && (p.partNumber ?? '').toUpperCase() !== 'CAL-NONE',
  );
  const hasKind = (k: ClaimDocumentKind) => docs.some((d) => d.kind === k);
  const invoiceDone = hasKind('INVOICE_ANNEXURE');
  const calDone     = hasKind('CALIBRATION_REPORT');
  // Show the checklist only while a REQUIRED item is still outstanding.
  const showChecklist = !invoiceDone || (needsCalibration && !calDone);

  const uploadingCount = staged.filter((s) => s.status === 'uploading').length;
  const countLabel = uploadingCount > 0
    ? `${uploadingCount} uploading`
    : `${docs.length} ${docs.length === 1 ? 'file' : 'files'}`;

  const isEmpty = docs.length === 0 && staged.length === 0;

  // ── Gate: documents need a persisted claim ─────────────────────────────────
  if (!isClaimSaved || !claimIdOrRef) {
    return (
      <section className="rounded-lg bg-secondary p-6">
        <SectionHeader count="0 files" />
        <p className="mt-4 text-sm text-muted-foreground">
          Save the claim first to attach the invoice, calibration report, and photos.
        </p>
      </section>
    );
  }

  return (
    <section className="rounded-lg bg-secondary p-6">
      <SectionHeader count={countLabel} />

      {/* Completion checklist (empty/outstanding only) */}
      {showChecklist && (
        <div className="mt-5 rounded-md border border-blue-200 bg-blue-50 p-4">
          <div className="flex items-center gap-2 text-blue-900">
            <InfoIcon />
            <span className="text-xs font-semibold uppercase tracking-wide">Needed to complete this claim</span>
          </div>
          <ul className="mt-3 flex flex-col gap-2">
            <ChecklistRow
              label="Shop invoice"
              required
              done={invoiceDone}
              status={invoiceDone ? 'Uploaded' : 'Not uploaded — workshop will email it'}
            />
            {needsCalibration && (
              <ChecklistRow
                label="Calibration report"
                required
                done={calDone}
                requiredNote="ADAS · Required"
                status={calDone ? 'Uploaded' : 'Not uploaded'}
              />
            )}
            <ChecklistRow
              label="Damage photos"
              done={hasKind('PHOTO')}
              status={hasKind('PHOTO') ? 'Uploaded' : 'Recommended'}
            />
          </ul>
          {needsCalibration && (
            <p className="mt-2 pl-6 text-xs text-blue-900/70">
              Shown because this claim has a calibration line.
            </p>
          )}
        </div>
      )}

      {/* Dropzone */}
      <div
        role="button"
        tabIndex={0}
        aria-label="Upload a document — PDF, JPG or PNG, up to 10 MB each"
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inputRef.current?.click(); }
        }}
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={cn(
          'mt-5 flex cursor-pointer flex-col items-center justify-center rounded-md border-2 border-dashed bg-background px-6 py-10 text-center transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          dragging ? 'border-primary/60' : 'border-border',
        )}
      >
        <span className="flex size-11 items-center justify-center rounded-full bg-background shadow-sm ring-1 ring-border">
          <UploadIcon />
        </span>
        <p className="mt-3 text-sm font-semibold text-foreground">
          {isEmpty ? 'Drop the emailed invoice here' : 'Drop files here'} or{' '}
          <span className="text-primary underline">browse</span>
        </p>
        <p className="mt-1 text-xs text-muted-foreground">PDF, JPG, PNG · up to 10 MB each · multiple files OK</p>
        <input ref={inputRef} type="file" accept={ACCEPT} multiple onChange={handleInputChange} className="hidden" aria-label="Upload claim document" tabIndex={-1} />
      </div>

      {/* Load error */}
      {loadError && <p role="alert" className="mt-3 text-sm text-destructive">{loadError}</p>}

      {/* Staged rows (uploading / error / awaiting tag) */}
      {staged.length > 0 && (
        <ul className="mt-4 flex flex-col gap-2">
          {staged.map((s) => (
            <StagedRow
              key={s.localId}
              entry={s}
              onPickKind={(k) => void saveStaged(s.localId, k)}
              onDiscard={() => discardStaged(s.localId)}
              onChooseSmaller={() => { discardStaged(s.localId); inputRef.current?.click(); }}
            />
          ))}
        </ul>
      )}

      {/* Saved rows */}
      {docs.length > 0 && (
        <ul className="mt-4 flex flex-col gap-2">
          {docs.map((doc) => (
            <SavedRow
              key={doc.id}
              doc={doc}
              onDownload={() => void handleDownload(doc)}
              onDelete={() => void handleDelete(doc)}
            />
          ))}
        </ul>
      )}

      {/* Empty hint */}
      {isEmpty && !loading && (
        <div className="mt-6 flex flex-col items-center py-4 text-center">
          <span className="flex size-12 items-center justify-center rounded-lg bg-background ring-1 ring-border">
            <FileIcon className="size-6 text-muted-foreground" />
          </span>
          <p className="mt-3 text-sm font-semibold text-foreground">No documents yet</p>
          <p className="mt-1 text-xs text-muted-foreground">When the workshop emails the invoice, drop it here and tag it.</p>
        </div>
      )}
    </section>
  );
}

// ── Sub-components ────────────────────────────────────────────────────────────

function SectionHeader({ count }: { count: string }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex size-9 items-center justify-center rounded-md bg-blue-50">
          <FileIcon className="size-5 text-blue-600" />
        </span>
        <div>
          <h3 className="text-base font-semibold text-foreground">Documents</h3>
          <p className="text-sm text-muted-foreground">Invoices, calibration reports, photos &amp; annexures for this claim</p>
        </div>
      </div>
      <span className="shrink-0 rounded-full border border-border bg-background px-2.5 py-0.5 text-xs text-muted-foreground">
        {count}
      </span>
    </div>
  );
}

function ChecklistRow({
  label, required, requiredNote, done, status,
}: {
  label: string; required?: boolean; requiredNote?: string; done: boolean; status: string;
}) {
  return (
    <li className="flex items-center justify-between gap-3 text-sm">
      <div className="flex items-center gap-2">
        {done
          ? <CheckIcon className="size-4 text-green-600" />
          : <span className="size-4 rounded-[4px] border border-dashed border-blue-300" />}
        <span className="font-medium text-foreground">{label}</span>
        {required
          ? <RequiredChip note={requiredNote} />
          : <span className="rounded-full border border-border px-2 py-0.5 text-[11px] font-medium text-muted-foreground">Optional</span>}
      </div>
      <span className={cn('shrink-0 text-xs', done ? 'text-green-700' : 'text-blue-900/70')}>{status}</span>
    </li>
  );
}

function RequiredChip({ note }: { note?: string }) {
  // Outline pill — destructive red text/border, NO fill (solid red = CANCELLED).
  return (
    <span className="inline-flex items-center rounded-full border border-destructive px-2 py-0.5 text-[11px] font-medium text-destructive">
      {note ?? 'Required'}
    </span>
  );
}

function KindTag({ kind }: { kind: string }) {
  const meta = kindMeta(kind);
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium">
      <span className={cn('size-1.5 rounded-full', meta.dot)} />
      <span className={meta.text}>{meta.label}</span>
    </span>
  );
}

function FileThumb({ name }: { name: string }) {
  const { label, cls } = fileBadge(name);
  return (
    <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-md text-[10px] font-bold', cls)}>
      {label}
    </span>
  );
}

function SavedRow({
  doc, onDownload, onDelete,
}: {
  doc: ClaimDocument; onDownload: () => void; onDelete: () => void;
}) {
  return (
    <li className="flex items-center gap-3 rounded-md border border-border bg-background px-3 py-2.5">
      <FileThumb name={doc.name} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-foreground">{doc.name}</p>
        <p className="truncate text-xs text-muted-foreground">
          {formatBytes(doc.sizeBytes)} · {formatDate(doc.uploadedAt)}
          {doc.uploadedBy && <> · <span className="inline-flex items-center gap-1"><UserIcon /> {doc.uploadedBy.name}</span></>}
        </p>
      </div>
      <KindTag kind={doc.kind} />
      <IconButton label={`Download ${doc.name}`} onClick={onDownload}><DownloadIcon /></IconButton>
      <IconButton label={`Delete ${doc.name}`} onClick={onDelete} danger><TrashIcon /></IconButton>
    </li>
  );
}

function StagedRow({
  entry, onPickKind, onDiscard, onChooseSmaller,
}: {
  entry: StagedFile;
  onPickKind: (k: ClaimDocumentKind) => void;
  onDiscard: () => void;
  onChooseSmaller: () => void;
}) {
  const isError = entry.status === 'error';
  return (
    <li className={cn(
      'flex items-center gap-3 rounded-md border px-3 py-2.5',
      isError ? 'border-destructive/40 bg-destructive/5' : 'border-border bg-background',
    )}>
      <FileThumb name={entry.file.name} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-foreground">{entry.file.name}</p>
        {entry.status === 'uploading' ? (
          <>
            <p className="text-xs font-medium text-primary">{formatBytes(entry.file.size)} · Uploading… {entry.progress}%</p>
            <ProgressBar value={entry.progress} className="mt-1.5 h-1.5" ariaLabel="Upload progress" />
          </>
        ) : isError ? (
          <p role="alert" className="text-xs text-destructive">
            {entry.error}
            {entry.tooBig && (
              <button type="button" onClick={onChooseSmaller} className="ml-1 font-medium underline">
                Choose a smaller file
              </button>
            )}
          </p>
        ) : (
          <p className="text-xs text-amber-700">{formatBytes(entry.file.size)} · Staged — pick a type to save</p>
        )}
      </div>

      {entry.status === 'staged' && <KindMenu onPick={onPickKind} />}

      {/* Retry an upload that failed AFTER it was tagged — the File is still
          staged in memory, so re-fire the POST with the same kind in one click. */}
      {isError && entry.kind && (
        <button
          type="button"
          onClick={() => { if (entry.kind) onPickKind(entry.kind); }}
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:bg-accent"
        >
          <RetryIcon /> Retry
        </button>
      )}

      {entry.status !== 'uploading' && (
        <IconButton label="Discard" onClick={onDiscard}><XIcon /></IconButton>
      )}
    </li>
  );
}

function KindMenu({ onPick }: { onPick: (k: ClaimDocumentKind) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700 hover:bg-amber-100"
      >
        <span className="size-1.5 rounded-full bg-amber-500" />
        Pick type to save
        <ChevronIcon />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-10 mt-1 w-44 overflow-hidden rounded-md border border-border bg-background py-1 shadow-lg">
          {CLAIM_DOCUMENT_KINDS.map((k) => {
            const meta = KIND_META[k];
            return (
              <button
                key={k}
                type="button"
                role="menuitem"
                onClick={() => { setOpen(false); onPick(k); }}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs hover:bg-accent"
              >
                <span className={cn('size-1.5 rounded-full', meta.dot)} />
                <span className={meta.text}>{meta.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function IconButton({
  label, onClick, danger, children,
}: {
  label: string; onClick: () => void; danger?: boolean; children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={cn(
        'flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent',
        danger ? 'hover:text-destructive' : 'hover:text-foreground',
      )}
    >
      {children}
    </button>
  );
}

// ── Formatters ───────────────────────────────────────────────────────────────

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
  });
}

function fileBadge(name: string): { label: string; cls: string } {
  const ext = (name.split('.').pop() ?? '').toUpperCase();
  if (ext === 'PDF') return { label: 'PDF', cls: 'bg-red-50 text-red-600' };
  if (['JPG', 'JPEG', 'PNG', 'GIF', 'WEBP'].includes(ext)) {
    return { label: ext === 'JPEG' ? 'JPG' : ext, cls: 'bg-blue-50 text-blue-600' };
  }
  return { label: ext.slice(0, 4) || 'FILE', cls: 'bg-muted text-muted-foreground' };
}

// ── Icons (inline; stroke = currentColor) ─────────────────────────────────────

const svgBase = { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };

function UploadIcon() {
  return <svg className="size-5 text-primary" {...svgBase}><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="17 8 12 3 7 8" /><line x1="12" y1="3" x2="12" y2="15" /></svg>;
}
function FileIcon({ className }: { className?: string }) {
  return <svg className={className} {...svgBase}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /></svg>;
}
function DownloadIcon() {
  return <svg className="size-4" {...svgBase}><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>;
}
function TrashIcon() {
  return <svg className="size-4" {...svgBase}><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>;
}
function XIcon() {
  return <svg className="size-4" {...svgBase}><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>;
}
function CheckIcon({ className }: { className?: string }) {
  return <svg className={className} {...svgBase}><polyline points="20 6 9 17 4 12" /></svg>;
}
function InfoIcon() {
  return <svg className="size-4 text-blue-600" {...svgBase}><circle cx="12" cy="12" r="10" /><line x1="12" y1="16" x2="12" y2="12" /><line x1="12" y1="8" x2="12.01" y2="8" /></svg>;
}
function ChevronIcon() {
  return <svg className="size-3.5" {...svgBase}><polyline points="6 9 12 15 18 9" /></svg>;
}
function RetryIcon() {
  return <svg className="size-3.5" {...svgBase}><polyline points="23 4 23 10 17 10" /><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" /></svg>;
}
function UserIcon() {
  return <svg className="inline size-3" {...svgBase}><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></svg>;
}
