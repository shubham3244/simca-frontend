import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type ReactNode,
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
 * uploads + tags it here. Maps to the claim-documents backend
 * (POST/GET/GET/DELETE /v1/claims/:id/documents).
 *
 * Build rules (from the verified design handoff):
 *  - PRE-PICK: the CSR picks the type first (tile) → the file picker opens →
 *    POST carries that `kind`, so every uploaded file arrives tagged (no
 *    untagged limbo). Tiles are expanded when empty and collapse to a compact
 *    "+ Add document" once files exist (aria-expanded + keyboard).
 *  - Drag-drop is also supported: dropping a file onto a TILE uploads it as
 *    that kind; dropping onto the area (not a tile) lands it as a row with an
 *    inline type prompt (then it POSTs on pick).
 *  - The "Needed to complete this claim" checklist is claim-driven & REACTIVE:
 *    invoice always required; calibration report required ONLY when the claim
 *    has a non-CAL-NONE CALIBRATION line (no ADAS-glass detection); photos
 *    optional. No "send to insurer" step. (The same missing-docs nudge is
 *    surfaced at the top of the Parts & Invoice tab in NewClaimPage.)
 *  - PDF/JPG/PNG + 10 MB enforced client-side (the BE has no fileFilter).
 *  - Saved-row tags are STATIC — no PATCH endpoint to re-tag; change = delete &
 *    re-upload. The uploading-row ✕ aborts the in-flight request.
 */
interface DocumentsSectionProps {
  claimIdOrRef: string | null;
  isClaimSaved: boolean;
  /** Claim parts — read only to decide if a calibration report is required. */
  parts:        readonly ClaimPart[];
  /** Reports the file count + outstanding-required status up to the parent so
   *  the Parts & Invoice tab can show a top-of-tab nudge — the required shop
   *  invoice lives lower on the tab and must not be easy to miss. */
  onSummaryChange?: (summary: {
    count:            number;
    needsInvoice:     boolean;
    needsCalibration: boolean;
    /** Is a copy of the shop's bill on file, in ANY of the forms that count?
     *  The audit gate accepts INVOICE_ANNEXURE (this card's "Shop invoice" row)
     *  or SHOP_INVOICE_PROOF (uploaded from the Totals panel when the variance
     *  is over tolerance), so `!needsInvoice` alone is the wrong question: an
     *  over-tolerance claim can satisfy the backend while this checklist still
     *  shows the invoice row outstanding. Reported separately so the audit
     *  button and the backend agree about when it will work. */
    hasShopInvoiceCopy: boolean;
  }) => void;
}

const MAX_BYTES = 10 * 1024 * 1024; // 10 MB — matches the backend cap
const ACCEPT = '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png';
const ALLOWED_EXT = ['pdf', 'jpg', 'jpeg', 'png'];
// "Photo" means a damage/vehicle image — restrict it to images (a PDF tagged
// "Photo" is nonsensical). Invoice/Calibration/Other keep PDF + images.
const PHOTO_EXT = ['jpg', 'jpeg', 'png'];
const PHOTO_ACCEPT = '.jpg,.jpeg,.png,image/jpeg,image/png';
const allowedExtFor = (kind?: ClaimDocumentKind) => (kind === 'PHOTO' ? PHOTO_EXT : ALLOWED_EXT);
const acceptFor = (kind?: ClaimDocumentKind) => (kind === 'PHOTO' ? PHOTO_ACCEPT : ACCEPT);

const KIND_META: Record<string, { label: string; dot: string; text: string }> = {
  INVOICE_ANNEXURE:   { label: 'Invoice / annexure', dot: 'bg-blue-500',     text: 'text-blue-700' },
  // Teal — NOT violet (violet is reserved for the INVOICED status pill).
  CALIBRATION_REPORT: { label: 'Calibration report', dot: 'bg-[#0E7C86]',    text: 'text-[#0E7C86]' },
  SHOP_INVOICE_PROOF: { label: 'Shop invoice proof',  dot: 'bg-amber-500',    text: 'text-amber-700' },
  PHOTO:              { label: 'Photo',               dot: 'bg-green-500',    text: 'text-green-700' },
  OTHER:              { label: 'Other',               dot: 'bg-gray-400',     text: 'text-muted-foreground' },
  /*
   * NOT a kind anyone can upload — it is absent from CLAIM_DOCUMENT_KINDS and from the
   * tiles below on purpose, because the work-order PDF is the system's own record of
   * what was e-mailed to the shop and nobody should be able to hand-upload a forgery.
   * It still needs a LABEL: every send archives a row, so these appear in the list, and
   * without an entry here kindMeta's fallback rendered the one document on the claim
   * that is not "other" as "Other".
   */
  WORK_ORDER_PDF:     { label: 'Work order (sent)',   dot: 'bg-violet-500',   text: 'text-violet-700' },
};

function kindMeta(kind: string) {
  return KIND_META[kind] ?? KIND_META.OTHER;
}

const TILES: { kind: ClaimDocumentKind; sub: string; iconBg: string; icon: ReactNode }[] = [
  { kind: 'INVOICE_ANNEXURE',   sub: 'From the workshop', iconBg: 'bg-blue-50',       icon: <FileIcon className="size-5 text-blue-600" /> },
  { kind: 'CALIBRATION_REPORT', sub: 'ADAS scan',         iconBg: 'bg-[#0E7C86]/10',  icon: <ScanIcon className="size-5 text-[#0E7C86]" /> },
  { kind: 'PHOTO',              sub: 'Damage / vehicle',  iconBg: 'bg-green-50',      icon: <ImageIcon className="size-5 text-green-600" /> },
  { kind: 'OTHER',              sub: 'Anything else',     iconBg: 'bg-muted',         icon: <FileIcon className="size-5 text-muted-foreground" /> },
];

interface PendingFile {
  localId:  string;
  file:     File;
  status:   'staged' | 'uploading' | 'error';
  progress: number;
  /** Chosen kind — set immediately for the tile/drop-on-tile path, set on pick
   *  for the drag-onto-area path. Kept so a failed upload can retry in one click. */
  kind?:    ClaimDocumentKind;
  error?:   string;
  /** True when the error is a size overflow (offer "Choose a smaller file"). */
  tooBig?:  boolean;
  /** True only for an UPLOAD failure (network/500) — those can be retried with
   *  the same file. Validation errors (too big / wrong type) are NOT retryable
   *  (the same file would just fail again). */
  retryable?: boolean;
  /** True when a rejected file is a supported doc type but wrong for the chosen
   *  kind (e.g. a PDF tagged Photo) — show the type menu so it can be re-tagged. */
  retaggable?: boolean;
}

/** Classify a file for upload against the chosen kind; returns an error
 *  message (+ tooBig) or null. Photo accepts images only. */
function classify(file: File, kind?: ClaimDocumentKind): { error: string; tooBig?: boolean; retaggable?: boolean } | null {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (!allowedExtFor(kind).includes(ext)) {
    return {
      error: kind === 'PHOTO' ? 'Photos must be an image (JPG or PNG)' : 'Unsupported type — PDF, JPG, or PNG only',
      // Re-taggable when it IS a supported doc type but wrong for THIS kind
      // (e.g. a PDF tagged Photo) — a different type would accept it, so offer
      // the type menu instead of forcing discard + re-add.
      retaggable: ALLOWED_EXT.includes(ext),
    };
  }
  if (file.size > MAX_BYTES) return { error: `${formatBytes(file.size)} — over the 10 MB limit.`, tooBig: true };
  return null;
}

export function DocumentsSection({ claimIdOrRef, isClaimSaved, parts, onSummaryChange }: DocumentsSectionProps) {
  const confirm = useConfirm();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const localIdRef = useRef(0);
  const nextLocalId = () => String((localIdRef.current += 1));
  /** Per-in-flight-upload aborters so the row ✕ can cancel. */
  const abortersRef = useRef<Map<string, AbortController>>(new Map());
  /** Set when a tile is clicked, so the shared file input knows the chosen kind. */
  const pendingKindRef = useRef<ClaimDocumentKind | null>(null);
  /** False after unmount — guards an async upload continuation from firing a
   *  stray toast/setState on a dead instance (e.g. it resolves as the claim switches). */
  const mountedRef = useRef(true);

  const [docs, setDocs]           = useState<ClaimDocument[]>([]);
  const [loading, setLoading]     = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pending, setPending]     = useState<PendingFile[]>([]);
  const [dragging, setDragging]   = useState(false);
  const [addOpen, setAddOpen]     = useState(false);

  const reloadDocs = async () => {
    if (!claimIdOrRef) return;
    try {
      const d = await claimsApi.listDocuments(claimIdOrRef);
      if (mountedRef.current) setDocs(d);
    } catch {
      // A refresh failure leaves the prior list; the row already POSTed fine.
    }
  };

  // Initial / claim-switch load. `ignore` drops a late response so an old
  // claim's docs can't clobber the current claim's (parent also keys this
  // component on the claim → remount on switch; belt and suspenders).
  useEffect(() => {
    if (!isClaimSaved || !claimIdOrRef) return;
    let ignore = false;
    const load = async () => {
      setLoading(true);
      setLoadError(null);
      try {
        const d = await claimsApi.listDocuments(claimIdOrRef);
        if (!ignore) setDocs(d);
      } catch (err) {
        if (!ignore) setLoadError(err instanceof Error ? err.message : 'Failed to load documents');
      } finally {
        if (!ignore) setLoading(false);
      }
    };
    void load();
    return () => { ignore = true; };
  }, [isClaimSaved, claimIdOrRef]);

  // On unmount (e.g. claim switch — the section is keyed on the claim): abort
  // in-flight uploads (they reject AbortError, which runUpload swallows) AND flip
  // mountedRef so a just-resolved upload's continuation can't fire a stray
  // toast/setState on the dead instance.
  useEffect(() => {
    // Reset on every (re)mount. React Strict Mode (dev) mounts → unmounts →
    // remounts; without this the cleanup below leaves mountedRef false forever,
    // so the post-await upload/delete handlers bail and rows stay stuck
    // "Uploading…" even though the request succeeded (201).
    mountedRef.current = true;
    const aborters = abortersRef.current;
    return () => {
      mountedRef.current = false;
      aborters.forEach((c) => c.abort());
      aborters.clear();
    };
  }, []);

  // ── Upload pipeline ────────────────────────────────────────────────────────
  /** POST one file. The file is passed explicitly (not read from state) so a
   *  freshly-added row uploads without a stale-closure read. */
  const runUpload = async (localId: string, kind: ClaimDocumentKind, file: File) => {
    if (!claimIdOrRef) return;
    setPending((prev) => prev.map((p) =>
      p.localId === localId ? { ...p, status: 'uploading', progress: 0, error: undefined, kind } : p,
    ));
    const controller = new AbortController();
    abortersRef.current.set(localId, controller);
    try {
      const saved = await claimsApi.uploadDocument(
        claimIdOrRef, file, kind,
        (pct) => setPending((prev) => prev.map((p) => (p.localId === localId ? { ...p, progress: pct } : p))),
        controller.signal,
      );
      abortersRef.current.delete(localId);
      if (!mountedRef.current) return; // unmounted mid-upload — no stray toast/setState
      // Optimistic: drop the uploading row + show the saved one immediately, so
      // the file appears even if the background list-refresh fails (e.g. a
      // backend blip). reloadDocs() reconciles best-effort, not blocking.
      setPending((prev) => prev.filter((p) => p.localId !== localId));
      setDocs((prev) => (prev.some((d) => d.id === saved.id) ? prev : [...prev, saved]));
      toast.success(`${file.name} uploaded & tagged`);
      void reloadDocs();
    } catch (err) {
      abortersRef.current.delete(localId);
      if (err instanceof Error && err.name === 'AbortError') return; // canceled — row already removed
      if (!mountedRef.current) return; // unmounted mid-upload
      const message = err instanceof Error ? err.message : 'Upload failed';
      setPending((prev) => prev.map((p) =>
        p.localId === localId ? { ...p, status: 'error', error: message, tooBig: false, retryable: true } : p,
      ));
      toast.error(message);
    }
  };

  /** Add files to the pipeline. `kind` set (tile/drop-on-tile) → upload now;
   *  undefined (drag-onto-area) → land as a row with a type prompt. */
  const addFiles = (files: File[], kind?: ClaimDocumentKind) => {
    if (files.length === 0) return;
    const fresh: PendingFile[] = files.map((file) => {
      const bad = classify(file, kind);
      // Carry the chosen `kind` even onto a rejected row, so "Choose a smaller
      // file" can re-apply it to the replacement (don't lose a tile pre-pick).
      if (bad) return { localId: nextLocalId(), file, status: 'error', progress: 0, error: bad.error, tooBig: bad.tooBig, retaggable: bad.retaggable, kind };
      return { localId: nextLocalId(), file, status: kind ? 'uploading' : 'staged', progress: 0, kind };
    });
    setPending((prev) => [...prev, ...fresh]);
    if (kind) fresh.forEach((p) => { if (p.status === 'uploading') void runUpload(p.localId, kind, p.file); });
  };

  const handleInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    const kind = pendingKindRef.current ?? undefined;
    pendingKindRef.current = null;
    e.target.value = ''; // allow re-selecting the same file
    addFiles(files, kind);
  };

  const onTile = (kind: ClaimDocumentKind) => {
    pendingKindRef.current = kind;
    // Restrict the OS picker per type (Photo → images only) right before open.
    if (inputRef.current) inputRef.current.accept = acceptFor(kind);
    inputRef.current?.click();
  };

  const handleAreaDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    addFiles(Array.from(e.dataTransfer.files)); // no kind → prompt type on the row
  };

  const handleTileDrop = (e: DragEvent<HTMLButtonElement>, kind: ClaimDocumentKind) => {
    e.preventDefault();
    e.stopPropagation();
    setDragging(false);
    addFiles(Array.from(e.dataTransfer.files), kind);
  };

  const discard = (localId: string) =>
    setPending((prev) => prev.filter((p) => p.localId !== localId));

  const cancelUpload = (localId: string) => {
    abortersRef.current.get(localId)?.abort();
    abortersRef.current.delete(localId);
    discard(localId);
  };

  /** Pick a kind on a drag-landed row, or retry a failed row — both POST.
   *  Re-validates against the chosen kind (e.g. a PDF can't be tagged Photo);
   *  on mismatch it toasts and keeps the row so another type can be picked. */
  const pickKindAndUpload = (localId: string, kind: ClaimDocumentKind) => {
    const entry = pending.find((p) => p.localId === localId);
    if (!entry) return;
    const bad = classify(entry.file, kind);
    if (bad) { toast.error(bad.error); return; }
    void runUpload(localId, kind, entry.file);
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
      // Optimistic: drop it now so it disappears even if the list-refresh fails.
      setDocs((prev) => prev.filter((d) => d.id !== doc.id));
      toast.success(`${doc.name} removed`);
      void reloadDocs();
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
  const hasShopInvoiceCopy = invoiceDone || hasKind('SHOP_INVOICE_PROOF');
  const calDone     = hasKind('CALIBRATION_REPORT');
  const showChecklist = !invoiceDone || (needsCalibration && !calDone);

  const uploadingCount = pending.filter((p) => p.status === 'uploading').length;
  const countLabel = uploadingCount > 0
    ? `${uploadingCount} uploading`
    : `${docs.length} ${docs.length === 1 ? 'file' : 'files'}`;

  const isEmpty = docs.length === 0 && pending.length === 0;
  const showTiles = docs.length === 0 || addOpen;

  // Report the count + outstanding-required status up so the Parts & Invoice
  // tab can nudge for a missing shop invoice / calibration report (this card
  // sits lower on the tab). Gated on isClaimSaved so a brand-new unsaved claim
  // doesn't nag before uploads are even possible.
  useEffect(() => {
    onSummaryChange?.({
      count:              docs.length,
      needsInvoice:       isClaimSaved && !invoiceDone,
      needsCalibration:   isClaimSaved && needsCalibration && !calDone,
      hasShopInvoiceCopy,
    });
  }, [docs.length, isClaimSaved, invoiceDone, needsCalibration, calDone, hasShopInvoiceCopy, onSummaryChange]);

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

      {/* Completion checklist (while a required item is outstanding) */}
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

      {/* Add documents — pre-pick tiles (expanded when empty / opened) or a
          compact "+ Add document" bar once files exist. The whole block is a
          drop target (drag-onto-area → prompt type on the row). */}
      <div
        data-testid="documents-drop-area"
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleAreaDrop}
        className={cn(
          'mt-5 rounded-md border-2 border-dashed transition-colors',
          dragging ? 'border-primary/60' : 'border-border',
        )}
      >
        {showTiles ? (
          <div className="p-4">
            <p className="text-center text-sm font-medium text-foreground">What are you uploading?</p>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {TILES.map((t) => (
                <button
                  key={t.kind}
                  type="button"
                  onClick={() => onTile(t.kind)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => handleTileDrop(e, t.kind)}
                  className="flex flex-col items-center gap-1.5 rounded-md border border-border bg-background p-4 text-center transition-colors hover:border-primary/40 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className={cn('flex size-9 items-center justify-center rounded-md', t.iconBg)}>{t.icon}</span>
                  <span className="text-sm font-medium text-foreground">{kindMeta(t.kind).label}</span>
                  <span className="text-xs text-muted-foreground">{t.sub}</span>
                </button>
              ))}
            </div>
            <p className="mt-3 text-center text-xs text-muted-foreground">
              Pick a type → choose the file, or drag the emailed invoice onto a tile. PDF, JPG, PNG · up to 10 MB each.
            </p>
            {docs.length > 0 && (
              <div className="mt-2 text-center">
                <button type="button" onClick={() => setAddOpen(false)} className="text-xs text-muted-foreground underline">
                  Close
                </button>
              </div>
            )}
          </div>
        ) : (
          <button
            type="button"
            aria-expanded={addOpen}
            onClick={() => setAddOpen(true)}
            className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="flex items-center gap-2 text-sm font-semibold text-primary"><PlusIcon /> Add document</span>
            <span className="text-xs text-muted-foreground">Pick a type or drag from email · expands on click</span>
          </button>
        )}
        <input ref={inputRef} type="file" accept={ACCEPT} multiple onChange={handleInputChange} className="hidden" aria-label="Upload claim document" tabIndex={-1} />
      </div>

      {/* Load error */}
      {loadError && <p role="alert" className="mt-3 text-sm text-destructive">{loadError}</p>}

      {/* In-flight rows (uploading / error / awaiting type) */}
      {pending.length > 0 && (
        <ul className="mt-4 flex flex-col gap-2">
          {pending.map((p) => (
            <PendingRow
              key={p.localId}
              entry={p}
              onPickKind={(k) => pickKindAndUpload(p.localId, k)}
              onCancel={() => cancelUpload(p.localId)}
              onDiscard={() => discard(p.localId)}
              onChooseSmaller={() => {
                // Re-apply the original tile type (and its accept filter) so the
                // replacement keeps it.
                pendingKindRef.current = p.kind ?? null;
                if (inputRef.current) inputRef.current.accept = acceptFor(p.kind);
                discard(p.localId);
                inputRef.current?.click();
              }}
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
        <p className="mt-4 text-center text-sm text-muted-foreground">
          No documents yet — pick a type above to add the first one.
        </p>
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
      {/* Saved tag is STATIC — no PATCH endpoint to re-tag (change = delete & re-upload). */}
      <KindTag kind={doc.kind} />
      <IconButton label={`Download ${doc.name}`} onClick={onDownload}><DownloadIcon /></IconButton>
      <IconButton label={`Delete ${doc.name}`} onClick={onDelete} danger><TrashIcon /></IconButton>
    </li>
  );
}

function PendingRow({
  entry, onPickKind, onCancel, onDiscard, onChooseSmaller,
}: {
  entry: PendingFile;
  onPickKind: (k: ClaimDocumentKind) => void;
  onCancel: () => void;
  onDiscard: () => void;
  onChooseSmaller: () => void;
}) {
  const isError = entry.status === 'error';
  const isUploading = entry.status === 'uploading';
  return (
    <li className={cn(
      'flex items-center gap-3 rounded-md border px-3 py-2.5',
      isError ? 'border-destructive/40 bg-destructive/5' : 'border-border bg-background',
    )}>
      <FileThumb name={entry.file.name} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-foreground">{entry.file.name}</p>
        {isUploading ? (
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
          <p className="text-xs text-amber-700">{formatBytes(entry.file.size)} · Pick a type to save</p>
        )}
      </div>

      {/* Pick a type: an untyped drag-landed row, OR a wrong-type-for-kind row
          that another type would accept (e.g. a PDF tagged Photo). */}
      {(entry.status === 'staged' || (entry.status === 'error' && entry.retaggable)) && <KindMenu onPick={onPickKind} />}

      {/* Retry a tagged upload that FAILED (network/500) — the File is still in
          memory. Not shown for validation errors (too big / wrong type). */}
      {isError && entry.retryable && entry.kind && (
        <button
          type="button"
          onClick={() => { if (entry.kind) onPickKind(entry.kind); }}
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:bg-accent"
        >
          <RetryIcon /> Retry
        </button>
      )}

      {isUploading
        ? <IconButton label="Cancel upload" onClick={onCancel}><XIcon /></IconButton>
        : <IconButton label="Discard" onClick={onDiscard}><XIcon /></IconButton>}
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
          {/* SHOP_INVOICE_PROOF is set programmatically by the totals
              reconciliation flow (the "Generate Invoice" over-tolerance proof),
              so it's never offered as a manual document type here. */}
          {CLAIM_DOCUMENT_KINDS.filter((k) => k !== 'SHOP_INVOICE_PROOF').map((k) => {
            const meta = KIND_META[k];
            return (
              <button
                key={k}
                type="button"
                role="menuitem"
                onClick={() => { setOpen(false); onPick(k); }}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs hover:bg-accent focus:bg-accent focus:outline-none"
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
  label: string; onClick: () => void; danger?: boolean; children: ReactNode;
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

function FileIcon({ className }: { className?: string }) {
  return <svg className={className} {...svgBase}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /></svg>;
}
function ScanIcon({ className }: { className?: string }) {
  return <svg className={className} {...svgBase}><path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2" /><line x1="3" y1="12" x2="21" y2="12" /></svg>;
}
function ImageIcon({ className }: { className?: string }) {
  return <svg className={className} {...svgBase}><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="9" cy="9" r="2" /><path d="m21 15-3.5-3.5L9 20" /></svg>;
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
function PlusIcon() {
  return <svg className="size-4" {...svgBase}><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>;
}
function UserIcon() {
  return <svg className="inline size-3" {...svgBase}><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></svg>;
}
