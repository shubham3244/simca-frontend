import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '../../../components/ui/Button';
import { Modal } from '../../../components/ui/Modal';
import { formatChatTimestamp } from '../../../utils/format';
import { claimsApi } from '../api/claims.api';
import { getChangeLines, type ChangeLine } from '../utils/auditValueRenderer';
import type { AuditLogRow } from '../types/audit-log.types';

interface ClaimLogsModalProps {
  isOpen:    boolean;
  onClose:   () => void;
  controlNo: string | undefined;
}

export function ClaimLogsModal({ isOpen, onClose, controlNo }: ClaimLogsModalProps) {
  const [rows, setRows]       = useState<AuditLogRow[] | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isOpen || !controlNo) return;
    let cancelled = false;
    setLoading(true);
    setRows(null);

    claimsApi
      .getAuditLog(controlNo)
      .then((items) => {
        if (cancelled) return;
        setRows(items);
      })
      .catch((err) => {
        if (cancelled) return;
        const message = (err as { message?: string })?.message ?? 'Failed to load claim logs';
        toast.error(message);
        onClose();
      })
      .finally(() => {
        if (cancelled) return;
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, controlNo, onClose]);

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Claim logs" maxWidth="lg">
      <div className="max-h-[60vh] overflow-y-auto p-5">
        {loading && (
          <p className="text-sm text-muted-foreground">Loading…</p>
        )}

        {!loading && rows && rows.length === 0 && (
          <p className="text-sm text-muted-foreground">
            No activity recorded for this claim yet.
          </p>
        )}

        {!loading && rows && rows.length > 0 && (
          <ul className="flex flex-col">
            {rows.map((row) => {
              const lines = getChangeLines(row.action, row.changes);
              return (
                <li
                  key={row.id}
                  className="flex flex-col gap-1 border-b border-border py-4 first:pt-0 last:border-b-0 last:pb-0"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">
                      {row.actor.email || row.actor.name || row.actor.kind || 'system'}
                    </span>
                    <time dateTime={row.timestamp}>
                      {formatChatTimestamp(row.timestamp)}
                    </time>
                  </div>
                  {row.actor.email && row.actor.name && (
                    <span className="text-xs text-muted-foreground">{row.actor.name}</span>
                  )}
                  <p className="text-sm text-foreground">{row.title}</p>
                  {lines.length > 0 && <ChangeLines lines={lines} />}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="shrink-0 border-t border-border bg-background p-4">
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button variant="outline" size="sm" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </Modal>
  );
}

/**
 * Renders the inline "Field with value X · (was: Y)" diff lines underneath
 * an audit row's title. Long values truncate inline; full text is exposed
 * via the native browser tooltip on the truncated span (no expand-on-click
 * in v1 — fast follow-up if users want it).
 */
function ChangeLines({ lines }: { lines: ChangeLine[] }) {
  return (
    <dl className="mt-1 flex flex-col gap-0.5 text-xs text-muted-foreground">
      {lines.map((line) => (
        <div key={line.field} className="flex flex-wrap items-baseline gap-x-1">
          <dt className="inline font-medium text-foreground">{line.label}</dt>
          <span>with value</span>
          <dd
            className="inline text-foreground"
            title={line.toTruncated ? line.toFull : undefined}
          >
            {line.toDisplay}
          </dd>
          {line.fromDisplay !== undefined && line.fromDisplay !== '—' && (
            <span
              className="text-muted-foreground"
              title={line.fromTruncated ? line.fromFull : undefined}
            >
              · (was: {line.fromDisplay})
            </span>
          )}
        </div>
      ))}
    </dl>
  );
}
