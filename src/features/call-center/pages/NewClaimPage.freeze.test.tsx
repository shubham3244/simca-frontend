import { useForm } from 'react-hook-form';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '../../../test-utils';
import {
  ClaimInformationSection,
  PartsAndInvoiceTab,
  defaultValues,
} from './NewClaimPage';

/**
 * What an AUDITED claim must refuse, in the UI.
 *
 * The backend is the authority — claims.service calls assertNotAudited on every
 * add/change/remove and assertNoFrozenFieldChange on carrier/deductible/status, so
 * none of this is a security boundary. It is a HONESTY boundary: a control that
 * stays live on a frozen claim lets the CSR do the work (open the modal, pick a
 * part, price it, submit) before the server tells them it was never going to be
 * allowed. Every gap here costs someone a wasted minute and a moment of doubt
 * about whether the app is broken.
 *
 * Both cases below are regressions found in manual testing on 2026-08-07, after
 * the freeze was built and reviewed. The freeze itself was correct in both; what
 * was wrong was which controls knew about it.
 */

// PartsAndInvoiceTab reads the country via useCountry(); the test store has no
// country slice, so stub it (matches the sibling partsflags/vin/address tests).
vi.mock('../../../store/country.slice', () => ({
  useCountry: () => ({
    code: 'CA',
    country: { code: 'CA', name: 'Canada' },
    setCountry: vi.fn(),
  }),
}));

const AUDITED = { at: '2026-08-07T14:22:00.000Z', by: 'admin@simca.local' };

/** Everything the add-line toolbar needs to be otherwise ENABLED: a saved claim,
 *  a carrier, a workshop and a fully resolved vehicle. With these present the
 *  only thing that can disable a button is the freeze — which is the point. */
function renderToolbar(audited: { at: string; by: string | null } | null) {
  return renderWithProviders(
    <PartsAndInvoiceTab
      claimIdOrRef="2000164"
      isClaimSaved
      carrierValue="Allstate"
      workshopValue="Dev Shop A"
      vehicleYear={2020}
      vehicleMake="Toyota"
      vehicleModel="Corolla"
      vehicleBodyStyle="4 Door Sedan"
      deductible={500}
      parts={[]}
      audited={audited}
      onItemsChanged={() => {}}
    />,
  );
}

/** Every button that opens a "put a line on this claim" modal. The catalog ones
 *  (NAGS, Calibration) and the ones that need no vehicle (Custom Part, Buy Back)
 *  reach the same POST /claims/:id/parts, so the freeze applies identically. */
const ADD_BUTTONS = [
  /add from nags/i,
  /add custom part/i,
  /add deductible buy back/i,
  /add calibration/i,
];

describe('an audited claim — the add-line toolbar', () => {
  /*
   * THE BUG: `disabled` read
   *     (!canAddParts && (category === 'PART' || category === 'CALIBRATION')) ||
   *     (needsClaimOnly && !claimIdOrRef)
   * and the freeze lived only inside canAddParts. So the two buttons that skip
   * the VEHICLE gate skipped the AUDIT gate with it: on an audited claim, Add
   * Custom Part and Add Deductible Buy Back stayed live, the modal opened, and
   * the CSR only found out at the 409. Asserting all four together is what makes
   * this test worth having — checking NAGS alone passed the whole time.
   */
  it('disables every add-line button, not just the catalog ones', () => {
    renderToolbar(AUDITED);
    for (const name of ADD_BUTTONS) {
      expect(screen.getByRole('button', { name })).toBeDisabled();
    }
  });

  it('says why, in the toolbar itself rather than only on hover', () => {
    renderToolbar(AUDITED);
    expect(
      screen.getByText(/audited — its parts and labour are locked/i),
    ).toBeInTheDocument();
  });

  it('leaves all four live on a claim that has NOT been audited', () => {
    // The other half of the fix: the freeze must not be so broad that it takes
    // the toolbar away from a normal claim.
    renderToolbar(null);
    for (const name of ADD_BUTTONS) {
      expect(screen.getByRole('button', { name })).toBeEnabled();
    }
  });
});

function InfoHarness({ amountsFrozen }: { amountsFrozen: boolean }) {
  const {
    register,
    trigger,
    watch,
    control,
    formState: { errors },
  } = useForm({ defaultValues: defaultValues() });

  return (
    <ClaimInformationSection
      controlNo="2000164"
      register={register}
      trigger={trigger}
      watch={watch}
      errors={errors}
      control={control}
      lockCreationFields
      amountsFrozen={amountsFrozen}
      // The section takes its carrier options as a prop now (from the Insurer
      // table), so a frozen/unfrozen assertion still needs something in the list.
      carriers={[{ code: 'ALLSTATE', name: 'Allstate' }]}
    />
  );
}

describe('an audited claim — the frozen money fields on Claim Info', () => {
  /*
   * THE BUG: carrier and deductible stayed editable. The backend refused the
   * change (409, with a sentence explaining itself) but this form AUTO-SAVES the
   * whole payload — so the rejected carrier sat in the input and every later edit
   * shipped it again and was refused too. A CSR who opened the carrier dropdown
   * on an audited claim could no longer save an internal note, and the footer's
   * Retry button retried something that could never succeed.
   */
  it('makes carrier and deductible read-only', () => {
    renderWithProviders(<InfoHarness amountsFrozen />);
    expect(screen.getByLabelText(/carrier/i)).toBeDisabled();
    expect(screen.getByLabelText(/deductible/i)).toBeDisabled();
  });

  it('explains the padlock instead of leaving two greyed fields unexplained', () => {
    renderWithProviders(<InfoHarness amountsFrozen />);
    expect(screen.getByTestId('claim-frozen-notice')).toHaveTextContent(
      /audited.*carrier and deductible are locked/i,
    );
  });

  it('leaves both editable on a claim that has NOT been audited', () => {
    renderWithProviders(<InfoHarness amountsFrozen={false} />);
    expect(screen.getByLabelText(/carrier/i)).toBeEnabled();
    expect(screen.getByLabelText(/deductible/i)).toBeEnabled();
    expect(screen.queryByTestId('claim-frozen-notice')).not.toBeInTheDocument();
  });
});
