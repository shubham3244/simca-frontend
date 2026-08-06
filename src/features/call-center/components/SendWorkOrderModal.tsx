import { useEffect, useState } from 'react';
import { toast } from 'sonner';

/**
 * Shared between this modal (which starts the toast) and the claim page (which resolves it once
 * the send is confirmed), so one action produces one notification.
 */
export const workOrderToastId = (controlNo: string) => `work-order-send-${controlNo}`;
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Modal } from '../../../components/ui/Modal';
import { formatChatTimestamp } from '../../../utils/format';
import { claimsApi } from '../api/claims.api';
import { checkPolicyNumber } from '../utils/carrierPolicyValidators';
import type { ClaimDetail } from '../types/claim-detail.types';

interface SendWorkOrderModalProps {
  isOpen:  boolean;
  onClose: () => void;
  /** Saved claim — required (Send WO is gated by isSaved upstream). */
  claim:   ClaimDetail;
  /** Selected shop's email, prefilled into the recipient field on open. The CSR
   *  can still edit it. Empty when the shop has no email on file. */
  defaultEmail?: string;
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
export function findMissingRequiredFields(claim: ClaimDetail): string[] {
  const missing: string[] = [];
  if (!claim.causeOfClaim?.trim())             missing.push('Cause of Claim');
  if (!claim.lossDate)                         missing.push('Loss Date');
  if (!claim.effectiveDate)                    missing.push('Effective Date');
  if (!claim.expiryDate)                       missing.push('Expiry Date');
  if (!claim.source)                           missing.push('Source');
  if (!claim.policyNumber?.trim())             missing.push('Policy Number');
  // Present but wrong shape for the selected carrier — a work order must not go
  // out with a policy number the insurer will reject (root cause of wrong rates
  // → credit + rebuild). Carriers we have no format rule for are not checked.
  else if (!checkPolicyNumber(claim.carrier, claim.policyNumber).ok)
    missing.push('Policy Number (format does not match the carrier)');
  if (!claim.customer.firstName?.trim())       missing.push('First Name');
  if (!claim.customer.lastName?.trim())        missing.push('Last Name');
  if (!claim.customer.address?.trim())         missing.push('Address');
  if (!claim.customer.city?.trim())            missing.push('City');
  if (!claim.customer.provinceState?.trim())   missing.push('Province/State');
  if (!claim.customer.postalCode?.trim())      missing.push('Postal Code');
  if (!claim.vehicle.make?.trim())             missing.push('Vehicle Make');
  if (!claim.vehicle.model?.trim())            missing.push('Vehicle Model');
  if (!claim.vehicle.year || claim.vehicle.year === 0) missing.push('Vehicle Year');
  // Legacy parity (Akash/Maheshwar 2026-06-25): BOTH plate and VIN are
  // mandatory to proceed to the work order (VIN drives pricing; both are on the
  // legacy required-fields list).
  if (!claim.vehicle.licensePlate?.trim())     missing.push('License Plate Number');
  if (!claim.vehicle.vin?.trim())              missing.push('VIN');
  // Akash (2026-06-26): a work order with nothing to action is meaningless —
  // require at least one part/charge or a non-zero estimate before it can be
  // sent. Mirrors the live checklist on the form (fieldsNeededToSend).
  const hasBillableLine =
    claim.parts.length > 0 || claim.labour.length > 0 || claim.totalEstimate > 0;
  if (!hasBillableLine)                        missing.push('At least one part or charge');
  // replacementCost is boolean; only "false" is fine, but we want it set.
  // ClaimDetail stores it as a boolean — there's no distinction between
  // "user said No" and "user never picked". Treating false as set.
  // (Form-side YesNo distinguishes; saved data does not.)
  return missing;
}

export function SendWorkOrderModal({ isOpen, onClose, claim, defaultEmail, onSendComplete }: SendWorkOrderModalProps) {
  const [email, setEmail]                 = useState('');
  const [emailError, setEmailError]       = useState<string | null>(null);
  const [sending, setSending]             = useState(false);
  /**
   * A send has been accepted for this modal session.
   *
   * The backend answers before the mail server does, so `claim.workOrder.sentByEmail` is still
   * false for a second or two after a SUCCESSFUL send. Without remembering this locally, the modal
   * asserted "hasn't been sent yet" and left the send button live — which invited a duplicate work
   * order to the shop. Reset when the modal reopens, alongside the other per-open state.
   */
  const [justSent, setJustSent]           = useState(false);
  const [faxMarking, setFaxMarking]       = useState(false);
  const [downloading, setDownloading]     = useState(false);

  useEffect(() => {
    if (isOpen) {
      // Prefill the recipient with the selected shop's email (still editable).
      // Seeds only on open, so it never clobbers what the CSR is typing.
      setEmail(defaultEmail ?? '');
      setEmailError(null);
    } else {
      setEmail('');
      setEmailError(null);
      setSending(false);
      setFaxMarking(false);
      setDownloading(false);
    }
    setJustSent(false);
    // defaultEmail intentionally omitted from deps: seed only on open/close
    // transitions, not when the prop changes while the modal is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const wo = claim.workOrder;
  const lastSentLabel = (() => {
    if (wo?.sentByEmail && wo.sentAt) {
      return `Sent ${formatChatTimestamp(wo.sentAt)} to ${wo.sentToEmail ?? '—'}`;
    }
    if (wo?.sentByFax && wo.faxMarkedAt) {
      return `Marked sent by fax ${formatChatTimestamp(wo.faxMarkedAt)}`;
    }
    /*
     * Only claim "not sent" when we know it. The backend records the send after the mail server
     * accepts, so for a second or two after a successful send this is simply not known yet —
     * and asserting "hasn't been sent" there is how a CSR was led into sending a duplicate.
     */
    if (justSent) return 'Sending now — this will update once the mail server accepts it.';
    return "The work order hasn't been sent yet.";
  })();

  // Hard validation gate (Maheshwar 2026-06-25): these fields are mandatory
  // before the work order can be sent / the claim moves to In Process. Checked
  // against SAVED data — there is no "send anyway" bypass.
  const missingRequired = findMissingRequiredFields(claim);
  const blocked = missingRequired.length > 0;

  const proceedSend = async (recipient: string) => {
    setSending(true);
    try {
      await claimsApi.sendWorkOrder(claim.controlNo, { email: recipient });
      /*
       * "Sending", not "sent".
       *
       * The server no longer waits for the mail server before replying — that is what stopped
       * this button spinning for the whole SMTP round-trip. So a 200 here means the e-mail was
       * accepted for sending, not that it went. Saying "sent" would be the screen asserting
       * something it cannot know yet, on the one action whose failure means the shop never does
       * the job.
       *
       * The claim's own "work order sent" flag still only appears once the mail server really
       * accepts it, and a failure is written to the audit log, so View Logs is where the truth
       * ends up either way.
       */
      // Remembered so this modal stops asserting "not sent" while the send is in flight, and so
       // the send button cannot be pressed a second time for the same work order.
      setJustSent(true);
      /*
       * ONE toast, replaced in place, not two notifications for one action.
       *
       * The id is derived from the control number so the page's confirmation poll can resolve
       * THIS toast rather than stacking a second one underneath it. Sonner replaces by id, so
       * "Sending…" becomes "Sent" where it already is.
       *
       * `loading` rather than `success`: nothing has succeeded yet — the request returns before
       * the mail server answers, and a green tick at this moment would be claiming delivery we
       * have no basis for.
       */
      toast.loading(`Sending work order to ${recipient}`, { id: workOrderToastId(claim.controlNo) });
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
    if (blocked) return; // hard-gated; Send is disabled, but guard anyway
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
    await proceedSend(trimmed);
  };

  const handleMarkFaxed = async () => {
    if (blocked) return; // hard-gated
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
    setJustSent(false);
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
      {/* Hard validation gate (Maheshwar 2026-06-25): these fields are
          mandatory before the work order can be sent / the claim moves to In
          Process. The PDF is built from SAVED data, so they must be filled +
          saved on the claim first — there is NO "send anyway" bypass. */}
      {blocked && (
        <div className="border-b border-border bg-destructive/10 p-5">
          <h3 className="text-sm font-semibold text-destructive">Required before sending</h3>
          <p className="mt-1 text-sm text-foreground">
            Complete {missingRequired.length === 1 ? 'this item' : 'these items'} on the claim (and save) before the work order can be sent:
          </p>
          <ul className="mt-2 grid list-disc grid-cols-2 gap-x-4 gap-y-1 pl-5 text-sm text-foreground">
            {missingRequired.map((f) => <li key={f}>{f}</li>)}
          </ul>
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
              // `justSent` as well as `inFlight`: the request now returns BEFORE the mail server
              // does, so without this the button goes live again a moment after a successful send
              // and a second click mails the shop a duplicate work order.
              disabled={inFlight || blocked || justSent}
              title={
                blocked   ? 'Complete the required items on the claim first'
                : justSent ? 'Already sent — reopen the claim to send again'
                : undefined
              }
              onClick={() => void handleSend()}
            >
              {justSent ? 'Sent' : 'Send work order'}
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
              disabled={inFlight || blocked}
              title={blocked ? 'Complete the required items on the claim first' : undefined}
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
