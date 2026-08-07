import { useForm } from 'react-hook-form';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '../../../test-utils';
import { ClaimInformationSection, defaultValues } from './NewClaimPage';

/**
 * Drives the real ClaimInformationSection to exercise the loss-date coverage-
 * window advisory. Like the policy-number check it is a SOFT amber hint (never a
 * react-hook-form error, never blocks save). Dates are pre-seeded via
 * defaultValues so we assert the wire-up without driving the calendar popover —
 * the helper's branch logic is unit-tested in policyDateValidators.test.ts.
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

function Harness({ overrides }: { overrides?: Partial<ReturnType<typeof defaultValues>> }) {
  const {
    register,
    trigger,
    watch,
    control,
    formState: { errors },
  } = useForm({ defaultValues: { ...defaultValues(), ...overrides } });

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

const BEFORE = /before the policy's effective date/i;
const AFTER = /after the policy's expiry date/i;

describe('New Claim — loss-date coverage-window advisory (FE)', () => {
  it('flags a loss date before the policy effective date', () => {
    renderWithProviders(
      <Harness overrides={{ effectiveDate: '2022-06-01', lossDate: '2022-05-01' }} />,
    );
    expect(screen.getByText(BEFORE)).toBeInTheDocument();
  });

  it('flags a loss date after the policy expiry date (expired policy)', () => {
    renderWithProviders(
      <Harness overrides={{ expiryDate: '2022-06-01', lossDate: '2022-07-01' }} />,
    );
    expect(screen.getByText(AFTER)).toBeInTheDocument();
  });

  it('shows no advisory when the loss date is within the window', () => {
    renderWithProviders(
      <Harness
        overrides={{ effectiveDate: '2022-01-01', expiryDate: '2022-12-31', lossDate: '2022-06-15' }}
      />,
    );
    expect(screen.queryByText(BEFORE)).not.toBeInTheDocument();
    expect(screen.queryByText(AFTER)).not.toBeInTheDocument();
  });
});
