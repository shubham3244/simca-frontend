import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Modal } from '../../../components/ui/Modal';
import { Button } from '../../../components/ui/Button';

interface JsonViewerModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Page heading — e.g. "Price Rule JSON (was)" */
  title:   string;
  /** Subtitle line under the heading — usually the raw field name from
   *  the audit row so power users can correlate with backend logs. */
  subtitle?: string;
  /** The parsed JSON value to render. Always pretty-printed with 2-space
   *  indent inside a fixed-width monospace block. */
  value:  unknown;
}

/**
 * Dedicated viewer for JSON-shaped audit values (price_rule_json,
 * insurer payloads, work-order snapshots, etc.). Inline truncation +
 * tooltip is hostile when the value is itself a structured blob — this
 * modal lets the user actually READ it, COPY it, and close.
 *
 * Deliberately simple: pretty-printed JSON inside a <pre>, monospace
 * font, copy button. No syntax highlighting (would add a dep + 30 KB
 * for a forensic tool used a few times a week). Add highlighting only
 * if QA tells us text-only is harder to read than expected.
 */
export function JsonViewerModal({
  isOpen,
  onClose,
  title,
  subtitle,
  value,
}: JsonViewerModalProps) {
  // Pretty-print once per mount — avoid re-stringifying on every render.
  // JSON.stringify(undefined) returns the JS value `undefined`, not the
  // string 'undefined' — guard with `?? String(value)` so a stray
  // undefined never crashes the footer's pretty.length read.
  const pretty = useMemo(() => {
    try {
      return JSON.stringify(value, null, 2) ?? String(value);
    } catch {
      // Cyclic / non-serialisable — fall back to the raw String() form so
      // the modal never blanks out on a weird shape from the BE.
      return String(value);
    }
  }, [value]);

  const [copied, setCopied] = useState(false);
  // Track the reset timer so back-to-back copies cancel any in-flight
  // timer (avoiding stale resets) and the cleanup effect can clear it
  // on unmount (avoiding a setState on unmounted component).
  const copyTimerRef = useRef<number | null>(null);
  useEffect(() => () => {
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
  }, []);

  async function copyToClipboard() {
    try {
      await navigator.clipboard.writeText(pretty);
      setCopied(true);
      toast.success('Copied to clipboard');
      // Reset the visual "Copied" state after 1.5s so a second copy click
      // re-flashes the affordance rather than silently no-op-ing.
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error('Could not copy — your browser blocked clipboard access');
    }
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title} maxWidth="2xl">
      <div className="flex min-h-0 flex-1 flex-col gap-3 p-5">
        {subtitle && (
          <p className="font-mono text-xs text-muted-foreground">{subtitle}</p>
        )}
        <div className="min-h-0 flex-1 overflow-auto rounded-md border border-border bg-secondary/40">
          <pre className="whitespace-pre-wrap break-words p-3 font-mono text-xs leading-relaxed text-foreground">
            {pretty}
          </pre>
        </div>
      </div>
      <div className="shrink-0 border-t border-border bg-background p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">
            {pretty.length.toLocaleString()} characters
          </p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={copyToClipboard}>
              {copied ? 'Copied' : 'Copy'}
            </Button>
            <Button variant="outline" size="sm" onClick={onClose}>
              Close
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
