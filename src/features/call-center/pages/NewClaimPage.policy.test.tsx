import { useForm } from 'react-hook-form';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../../../test-utils';
import { ClaimInformationSection, defaultValues } from './NewClaimPage';

/**
 * Drives the real ClaimInformationSection with a live react-hook-form instance
 * to exercise the per-carrier policy-number format check. It is a SOFT advisory
 * (an amber hint), never a react-hook-form error — policyNumber is send-tier, so
 * a malformed number must not block save/autosave. We assert the hint shows for
 * a mismatch, clears when corrected, and stays silent for carriers we have no
 * rule for.
 */
/**
 * The section reads its carrier options from the Insurer table via props now, so a
 * test that selects a carrier has to supply it. Previously the list was hardcoded
 * inside the component and every test got it for free — which is exactly how four
 * carriers that no Insurer row backed stayed in the dropdown unnoticed.
 */
const CARRIERS = [
  { code: 'BCAA INSURANCE', name: 'BCAA Insurance' },
  { code: 'ALLSTATE',       name: 'Allstate' },
  { code: 'STRATFORD',      name: 'Stratford' },
];

function Harness() {
  const {
    register,
    trigger,
    watch,
    control,
    formState: { errors },
  } = useForm({ defaultValues: defaultValues() });

  return (
    <ClaimInformationSection
      carriers={CARRIERS}
      controlNo={undefined}
      register={register}
      trigger={trigger}
      watch={watch}
      errors={errors}
      control={control}
      lockCreationFields={false}
    />
  );
}

const WARNING = /BCAA policy numbers look like CAR1234567/i;

describe('New Claim — per-carrier policy number format (FE)', () => {
  it('flags a policy number that does not match the selected carrier', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />);

    await user.selectOptions(
      screen.getByLabelText(/carrier\/insurance company/i),
      'BCAA Insurance',
    );
    await user.type(screen.getByLabelText(/policy number/i), '12345');

    expect(screen.getByText(WARNING)).toBeInTheDocument();
    // It is advisory only — the field itself is never marked invalid.
    expect(screen.getByLabelText(/policy number/i)).toBeValid();
  });

  it('clears the hint once a valid BCAA number is entered', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />);

    await user.selectOptions(
      screen.getByLabelText(/carrier\/insurance company/i),
      'BCAA Insurance',
    );
    const policy = screen.getByLabelText(/policy number/i);
    await user.type(policy, '12345');
    expect(screen.getByText(WARNING)).toBeInTheDocument();

    await user.clear(policy);
    await user.type(policy, 'CAR1234567');
    expect(screen.queryByText(WARNING)).not.toBeInTheDocument();
  });

  it('does not flag carriers we have no format rule for', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />);

    /*
     * Was 'State Farm', which is no longer selectable: the dropdown reads the
     * Insurer table now and State Farm has no row — it was one of the four the
     * hardcoded list offered and the finance batch could never process.
     *
     * Allstate keeps the test honest for the same reason State Farm did: it is a
     * real, selectable carrier with NO entry in CARRIER_POLICY_RULES, so an
     * unrecognised policy-number format must pass unflagged.
     */
    await user.selectOptions(
      screen.getByLabelText(/carrier\/insurance company/i),
      'Allstate',
    );
    await user.type(screen.getByLabelText(/policy number/i), 'anything-goes');

    expect(screen.queryByText(WARNING)).not.toBeInTheDocument();
  });
});
