import { useForm } from 'react-hook-form';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../../../test-utils';
import { ClaimInformationSection, defaultValues } from './NewClaimPage';

/**
 * Drives the real ClaimInformationSection with a live react-hook-form instance,
 * so we exercise the actual deductible field wiring (register min/max +
 * on-blur trigger) — the piece the backend @Max(9999) can't cover: that the
 * error surfaces in the UI, and does so the moment the CSR leaves the field
 * (even before the required fields / autosave gate).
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

describe('New Claim — deductible field validation (FE)', () => {
  it('shows the cap error on blur when the value exceeds 9,999', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />);

    const input = screen.getByLabelText(/deductible/i);
    await user.type(input, '33333');
    await user.tab(); // blur → onBlur runs trigger('deductible')

    expect(
      await screen.findByText(/deductible cannot exceed 9,999/i),
    ).toBeInTheDocument();
  });

  it('shows no cap error for an in-range value', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />);

    const input = screen.getByLabelText(/deductible/i);
    await user.type(input, '500');
    await user.tab();

    expect(
      screen.queryByText(/deductible cannot exceed 9,999/i),
    ).not.toBeInTheDocument();
  });
});
