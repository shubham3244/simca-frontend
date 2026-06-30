import { useEffect, useState } from 'react';
import { Button } from '../../../components/ui/Button';
import { Modal } from '../../../components/ui/Modal';
import { Textarea } from '../../../components/ui/Textarea';

interface AbortClaimModalProps {
  isOpen:    boolean;
  onClose:   () => void;
  /** Resolved with the entered note when the user confirms abort. */
  onConfirm: (note: string) => Promise<void>;
}

export function AbortClaimModal({ isOpen, onClose, onConfirm }: AbortClaimModalProps) {
  const [note, setNote]             = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Reset state every time the modal is closed so a previous note doesn't
  // bleed into a future abort dialog.
  useEffect(() => {
    if (!isOpen) {
      setNote('');
      setSubmitting(false);
    }
  }, [isOpen]);

  const canSubmit = note.trim().length > 0 && !submitting;

  const handleConfirm = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    try {
      await onConfirm(note.trim());
    } catch {
      // Errors are surfaced by the parent as a toast; modal stays open so
      // the user can retry without re-typing the note.
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={submitting ? () => { /* block close while submitting */ } : onClose}
      title="Are you sure you want to discard this claim?"
      maxWidth="sm"
      closeOnBackdropClick={!submitting}
    >
      <div className="flex flex-col gap-4 p-5">
        <p className="text-sm text-foreground">
          The claim will stay in the database, but will not be visible anymore in the existing claim page.
        </p>
        <div className="flex flex-col gap-2">
          <label htmlFor="abort-claim-note" className="text-sm font-medium text-foreground">
            Add a claim status note <span className="text-destructive">*</span>
          </label>
          <Textarea
            id="abort-claim-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={4}
            placeholder="Why is this claim being discarded?"
          />
        </div>
      </div>

      <div className="shrink-0 border-t border-border bg-background p-4">
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button
            variant="destructive"
            size="sm"
            disabled={!canSubmit}
            isLoading={submitting}
            onClick={() => void handleConfirm()}
          >
            Discard this claim
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={submitting}
            onClick={onClose}
          >
            Cancel
          </Button>
        </div>
      </div>
    </Modal>
  );
}
