import { useState } from 'react';

import { Modal } from '../../../components/ui/Modal';
import { cn } from '../../../utils/cn';
import { plural } from '../format';
import {
  bpBtnGhost,
  bpHint,
  bpInput,
  bpLabel,
  bpLabelReq,
  IcWarn,
} from './BatchPostingShared';

/**
 * Void confirmation — ONE dialog, used by the run screen and by batch detail.
 *
 * It existed twice before this. The handoff said to reuse the Run-a-batch dialog verbatim on
 * batch detail; instead each screen grew its own copy, with different field ids
 * (`void-reason` vs `detail-void-reason`) and independently written prose. Nothing was
 * broken, which is the point — two copies of a consequence statement drift silently, and the
 * consequence here is the one an operator relies on to know whether their mistake is still
 * recoverable.
 *
 * Found by a live browser test filling `#void-reason` on the detail screen and timing out.
 * The test was wrong; the divergence it tripped over was not.
 */

const REASON_MIN = 10;

export interface VoidBatchDialogProps {
  /** Documents that go back to the pending pool. */
  emitted: number;
  /** Files that get nullified. Absent counts as none rather than throwing. */
  fileCount?: number;
  onConfirm: (reason: string) => void;
  onCancel: () => void;
}

export function VoidBatchDialog({
  emitted,
  fileCount = 0,
  onConfirm,
  onCancel,
}: VoidBatchDialogProps) {
  const [reason, setReason] = useState('');
  const tooShort = reason.trim().length < REASON_MIN;

  return (
    <Modal isOpen onClose={onCancel} maxWidth="md" ariaLabel="Void this batch?" contentClassName="p-0">
      <div className="flex items-start gap-[13px] px-[22px] pt-5 pb-[14px]">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-bp-warn-soft text-bp-warn">
          <IcWarn s={15} />
        </div>
        <div>
          <h3 className="m-0 text-[16px] font-bold text-bp-navy">Void this batch?</h3>
          {/*
            States the consequence BEFORE it happens, and includes the one reassurance an
            operator needs to act: voiding does not penalise the documents. Without it, a
            careful person hesitates over whether undoing their own mistake will make the
            queue look worse.
          */}
          <p className="m-0 mt-1 text-[12.5px] leading-[1.55] text-bp-muted">
            All <b>{plural(emitted, 'document', 'documents')}</b> go back to the pending pool and
            are re-exported by the next run: voiding <b>does not count against them</b>, so their
            held count does not go up. The {plural(fileCount, 'file', 'files')}{' '}
            {fileCount === 1 ? 'is' : 'are'} nullified. The batch stays in history marked VOIDED
            with your reason recorded.
          </p>
        </div>
      </div>

      <div className="px-[22px] pb-[18px]">
        <label className={bpLabel} htmlFor="void-reason">
          Reason <span className={bpLabelReq}>*</span>
        </label>
        {/*
          One id, because there is now one dialog. Both screens previously had their own and a
          test written against either was wrong on the other.
        */}
        <input
          id="void-reason"
          type="text"
          required
          aria-required="true"
          minLength={REASON_MIN}
          aria-describedby="void-reason-hint"
          placeholder="Why is this batch being voided?"
          className={bpInput}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
        <div className={bpHint} id="void-reason-hint">
          Recorded on the batch and shown in history — write what someone reading this in six
          months would need.
        </div>
      </div>

      <div className="flex justify-end gap-2.5 border-t border-bp-line-2 bg-[#FAFBFC] px-[22px] py-[14px]">
        <button type="button" className={bpBtnGhost} onClick={onCancel}>Cancel</button>
        <button
          type="button"
          className={cn(
            'inline-flex cursor-pointer items-center gap-2 rounded-[9px] border border-transparent',
            'bg-bp-danger px-[18px] py-[11px] text-[13.5px] font-semibold text-white hover:bg-[#A82820]',
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bp-brand',
            'disabled:cursor-not-allowed disabled:bg-[#E3E7EE] disabled:text-bp-muted-2 disabled:hover:bg-[#E3E7EE]',
          )}
          // A real minimum, not a non-empty check: "wrong" is not something a person reading
          // history in six months can act on, and this reason is the only record of WHY.
          disabled={tooShort}
          aria-describedby="void-reason-hint"
          onClick={() => onConfirm(reason.trim())}
        >
          Void batch
        </button>
      </div>
    </Modal>
  );
}
