import { Button } from '../../../components/ui/Button';
import { Modal } from '../../../components/ui/Modal';
import { formatCurrency, formatYesNo } from '../../../utils/format';
import { CopyBlockCard, type CopyBlockCardField } from './CopyBlockCard';
import type { UseClaimCopyBlocks } from '../hooks/useClaimCopyBlocks';

interface CopyBlocksModalProps {
  copyBlocks:      UseClaimCopyBlocks;
  targetControlNo: string | undefined;
}

const EM_DASH = '—';

function valueOrDash(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return EM_DASH;
  if (typeof v === 'string' && v.trim() === '') return EM_DASH;
  if (typeof v === 'number' && !Number.isFinite(v)) return EM_DASH;
  return String(v);
}

export function CopyBlocksModal({ copyBlocks, targetControlNo }: CopyBlocksModalProps) {
  const {
    isOpen,
    source,
    detail,
    isLoading,
    error,
    selected,
    canConfirm,
    close,
    toggle,
    retry,
    confirm,
  } = copyBlocks;

  const sourceEqualsTarget =
    !!targetControlNo && !!source && source.controlNo === targetControlNo;

  // ── Per-block field lists (only meaningful when detail is loaded) ─────────
  const insurerFields: CopyBlockCardField[] = detail
    ? [
        { label: 'Carrier',          value: valueOrDash(detail.carrier) },
        { label: 'Policy #',         value: valueOrDash(detail.policyNumber) },
        { label: 'Claim #',          value: valueOrDash(detail.claimNumber) },
        { label: 'Deductible',       value: detail.deductible ? formatCurrency(detail.deductible) : EM_DASH },
        { label: 'Replacement Cost', value: typeof detail.replacementCost === 'boolean' ? formatYesNo(detail.replacementCost) : EM_DASH },
      ]
    : [];

  const customerFields: CopyBlockCardField[] = detail
    ? [
        { label: 'First Name',     value: valueOrDash(detail.customer.firstName) },
        { label: 'Last Name',      value: valueOrDash(detail.customer.lastName) },
        { label: 'Address',        value: valueOrDash(detail.customer.address) },
        { label: 'City',           value: valueOrDash(detail.customer.city) },
        { label: 'Province/State', value: valueOrDash(detail.customer.provinceState) },
        { label: 'Postal Code',    value: valueOrDash(detail.customer.postalCode) },
        { label: 'Email',          value: valueOrDash(detail.customer.email) },
        { label: 'Phone',          value: valueOrDash(detail.customer.phone) },
      ]
    : [];

  const vehicleFields: CopyBlockCardField[] = detail
    ? [
        { label: 'Year',          value: detail.vehicle.year   ? String(detail.vehicle.year) : EM_DASH },
        { label: 'Make',          value: valueOrDash(detail.vehicle.make) },
        { label: 'Model',         value: valueOrDash(detail.vehicle.model) },
        { label: 'Body Style',    value: valueOrDash(detail.vehicle.bodyStyle) },
        { label: 'VIN',           value: valueOrDash(detail.vehicle.vin) },
        { label: 'License Plate', value: valueOrDash(detail.vehicle.licensePlate) },
        { label: 'Odometer (km)', value: detail.vehicle.odometerKm ? detail.vehicle.odometerKm.toLocaleString('en-US') : EM_DASH },
      ]
    : [];

  // Shop block — only shopName is available today (per deferred schema decision).
  const shopFields: CopyBlockCardField[] = source
    ? [{ label: 'Shop Name', value: valueOrDash(source.shopName) }]
    : [];

  return (
    <Modal
      isOpen={isOpen}
      onClose={close}
      title={source ? `Copy from ${source.controlNo}` : 'Copy from existing claim'}
      maxWidth="xl"
    >
      <div className="max-h-[65vh] overflow-y-auto p-5">
        <p className="mb-4 text-sm text-muted-foreground">
          Select the block of information you want to copy into the current claim and press Confirm.
          Your already-edited fields will be preserved.
        </p>

        {sourceEqualsTarget && (
          <div className="mb-4 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
            Source claim is the same as the current claim. Pick a different claim from the search.
          </div>
        )}

        {isLoading && (
          <p className="text-sm text-muted-foreground">Loading source claim…</p>
        )}

        {error && !isLoading && (
          <div className="flex flex-col gap-3 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
            <span>Could not load source claim: {error}</span>
            <div>
              <Button variant="outline" size="sm" onClick={retry}>
                Retry
              </Button>
            </div>
          </div>
        )}

        {!isLoading && !error && detail && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <CopyBlockCard
              title="Insurer / Carrier"
              fields={insurerFields}
              selected={selected.insurer}
              onToggle={() => toggle('insurer')}
            />
            <CopyBlockCard
              title="Shop"
              fields={shopFields}
              selected={false}
              disabled
              disabledHint="Shop will remain as currently selected; source claim's shop is not transferred."
              helperText="Shop is not transferred from the source claim"
              onToggle={() => {/* noop — disabled */}}
            />
            <CopyBlockCard
              title="Customer"
              fields={customerFields}
              selected={selected.customer}
              onToggle={() => toggle('customer')}
            />
            <CopyBlockCard
              title="Vehicle"
              fields={vehicleFields}
              selected={selected.vehicle}
              onToggle={() => toggle('vehicle')}
            />
          </div>
        )}
      </div>

      <div className="shrink-0 border-t border-border bg-background p-4">
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button
            variant="primary"
            size="sm"
            disabled={!canConfirm}
            onClick={() => void confirm()}
            title={
              !canConfirm && !isLoading && !error
                ? sourceEqualsTarget
                  ? 'Source claim is the same as the current claim.'
                  : 'Select at least one block.'
                : undefined
            }
          >
            Confirm
          </Button>
          <Button variant="outline" size="sm" onClick={close}>
            Cancel
          </Button>
        </div>
      </div>
    </Modal>
  );
}
