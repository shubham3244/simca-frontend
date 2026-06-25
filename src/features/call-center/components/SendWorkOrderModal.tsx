import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Modal } from '../../../components/ui/Modal';
import { formatChatTimestamp } from '../../../utils/format';
import { claimsApi } from '../api/claims.api';
import type { ClaimDetail } from '../types/claim-detail.types';

interface SendWorkOrderModalProps {
  isOpen:  boolean;
  onClose: () => void;
  /** Saved claim — required (Send WO is gated by isSaved upstream). */
  claim:   ClaimDetail;
  /** Called after successful send/fax so parent can refresh state. */
  onSendComplete: () => void;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Required-field check before sending the Work Order. Returns a list of
 * humanized missing-field labels; empty array means OK to send. We check
 * against the SAVED claim (not the form's current values) since the BE
 * generates the PDF from saved data — unsaved edits won't appear in the
 * attachment.
 */
function findMissingRequiredFields(claim: ClaimDetail): string[] {
  const missing: string[] = [];
  if (!claim.causeOfClaim?.trim())             missing.push('Cause of Claim');
  if (!claim.effectiveDate)                    missing.push('Effective Date');
  if (!claim.expiryDate)                       missing.push('Expiry Date');
  if (!claim.source)                           missing.push('Source');
  if (!claim.policyNumber?.trim())             missing.push('Policy Number');
  if (!claim.customer.firstName?.trim())       missing.push('First Name');
  if (!claim.customer.lastName?.trim())        missing.push('Last Name');
  if (!claim.customer.address?.trim())         missing.push('Address');
  if (!claim.customer.city?.trim())            missing.push('City');
  if (!claim.customer.provinceState?.trim())   missing.push('Province/State');
  if (!claim.customer.postalCode?.trim())      missing.push('Postal Code');
  if (!claim.vehicle.make?.trim())             missing.push('Vehicle Make');
  if (!claim.vehicle.model?.trim())            missing.push('Vehicle Model');
  if (!claim.vehicle.year || claim.vehicle.year === 0) missing.push('Vehicle Year');
  // A vehicle is identified by EITHER its licence plate OR its VIN — requiring
  // both was wrong (shops/insurers accept either). Only warn when BOTH are
  // missing, i.e. the claim has no vehicle identifier at all.
  if (!claim.vehicle.licensePlate?.trim() && !claim.vehicle.vin?.trim()) {
    missing.push('License Plate Number or VIN');
  }
  // replacementCost is boolean; only "false" is fine, but we want it set.
  // ClaimDetail stores it as a boolean — there's no distinction between
  // "user said No" and "user never picked". Treating false as set.
  // (Form-side YesNo distinguishes; saved data does not.)
  return missing;
}

export function SendWorkOrderModal({ isOpen, onClose, claim, onSendComplete }: SendWorkOrderModalProps) {
  const [email, setEmail]                 = useState('');
  const [emailError, setEmailError]       = useState<string | null>(null);
  const [sending, setSending]             = useState(false);
  const [faxMarking, setFaxMarking]       = useState(false);
  const [downloading, setDownloading]     = useState(false);
  const [confirmMissing, setConfirmMissing] = useState<string[] | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setEmail('');
      setEmailError(null);
      setSending(false);
      setFaxMarking(false);
      setDownloading(false);
      setConfirmMissing(null);
    }
  }, [isOpen]);

  const wo = claim.workOrder;
  const lastSentLabel = (() => {
    if (wo?.sentByEmail && wo.sentAt) {
      return `Sent ${formatChatTimestamp(wo.sentAt)} to ${wo.sentToEmail ?? '—'}`;
    }
    if (wo?.sentByFax && wo.faxMarkedAt) {
      return `Marked sent by fax ${formatChatTimestamp(wo.faxMarkedAt)}`;
    }
    return "The work order hasn't been sent yet.";
  })();

  const proceedSend = async (recipient: string) => {
    setSending(true);
    try {
      await claimsApi.sendWorkOrder(claim.controlNo, { email: recipient });
      toast.success(`Work order sent to ${recipient}`);
      onSendComplete();
      onClose();
    } catch (err) {
      const message = (err as { message?: string })?.message ?? 'Failed to send work order';
      toast.error(message);
    } finally {
      setSending(false);
    }
  };

  const handleSend = async () => {
    setEmailError(null);
    const trimmed = email.trim();
    if (!trimmed) {
      setEmailError('Email is required');
      return;
    }
    if (!EMAIL_REGEX.test(trimmed)) {
      setEmailError('Enter a valid email address');
      return;
    }
    const missing = findMissingRequiredFields(claim);
    if (missing.length > 0) {
      setConfirmMissing(missing);
      return;
    }
    await proceedSend(trimmed);
  };

  const handleMarkFaxed = async () => {
    setFaxMarking(true);
    try {
      await claimsApi.markWorkOrderFaxed(claim.controlNo);
      toast.success('Work order marked as sent by fax');
      onSendComplete();
      onClose();
    } catch (err) {
      const message = (err as { message?: string })?.message ?? 'Failed to mark as faxed';
      toast.error(message);
    } finally {
      setFaxMarking(false);
    }
  };

  const handleDownload = async () => {
    setDownloading(true);
    try {
      await claimsApi.downloadWorkOrderPdf(claim.controlNo);
    } catch (err) {
      const message = (err as { message?: string })?.message ?? 'Failed to download work order';
      toast.error(message);
    } finally {
      setDownloading(false);
    }
  };

  const inFlight = sending || faxMarking || downloading;

  return (
    <Modal
      isOpen={isOpen}
      onClose={inFlight ? () => { /* block close while in flight */ } : onClose}
      title={`Send work order — ${claim.controlNo}`}
      maxWidth="lg"
      closeOnBackdropClick={!inFlight}
    >
      {/* The "missing required fields" confirmation overlay. Rendered
          inside the modal body for layout simplicity; useConfirm() would
          stack a second Modal which feels heavy here. */}
      {confirmMissing && (
        <div className="border-b border-border bg-destructive/10 p-5">
          <h3 className="text-sm font-semibold text-destructive">Missing required information</h3>
          <p className="mt-1 text-sm text-foreground">
            The following field{confirmMissing.length === 1 ? ' is' : 's are'} missing on this claim:
          </p>
          <ul className="mt-2 list-disc pl-5 text-sm text-foreground">
            {confirmMissing.map((f) => <li key={f}>{f}</li>)}
          </ul>
          <p className="mt-2 text-sm text-muted-foreground">
            The PDF will be generated from the saved claim — unsaved edits won't appear.
            Continue anyway, or return to fill the fields first.
          </p>
          <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setConfirmMissing(null);
                void proceedSend(email.trim());
              }}
            >
              Continue
            </Button>
            <Button variant="outline" size="sm" onClick={() => setConfirmMissing(null)}>
              Return
            </Button>
          </div>
        </div>
      )}

      <div className="flex flex-col gap-5 p-5">
        {/* Status line */}
        <div className={
          wo?.sentByEmail || wo?.sentByFax
            ? 'rounded-md border border-border bg-secondary p-3 text-sm text-foreground'
            : 'rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive'
        }>
          {lastSentLabel}
        </div>

        {/* Email path */}
        <section className="flex flex-col gap-3">
          <p className="text-sm font-medium text-foreground">The work order will be sent to:</p>
          <Input
            type="email"
            placeholder="bodyshop@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={emailError ?? undefined}
            disabled={inFlight}
          />
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              variant="primary"
              size="sm"
              isLoading={sending}
              disabled={inFlight}
              onClick={() => void handleSend()}
            >
              Send work order
            </Button>
          </div>
        </section>

        <div className="relative flex items-center">
          <div className="flex-1 border-t border-border" />
          <span className="px-3 text-xs font-semibold tracking-wider text-muted-foreground">OR</span>
          <div className="flex-1 border-t border-border" />
        </div>

        {/* Fax path */}
        <section className="flex flex-col gap-3">
          <p className="text-sm font-medium text-foreground">I've sent the work order by fax.</p>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="outline"
              size="sm"
              isLoading={faxMarking}
              disabled={inFlight}
              onClick={() => void handleMarkFaxed()}
            >
              Sent by fax
            </Button>
            <Button
              variant="ghost"
              size="sm"
              isLoading={downloading}
              disabled={inFlight}
              onClick={() => void handleDownload()}
            >
              Download the work order
            </Button>
          </div>
        </section>
      </div>

      <div className="shrink-0 border-t border-border bg-background p-4">
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button variant="outline" size="sm" onClick={onClose} disabled={inFlight}>
            Cancel
          </Button>
        </div>
      </div>
    </Modal>
  );
}
