import { useForm } from 'react-hook-form';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../../../test-utils';
import { WorkshopSection, defaultValues } from './NewClaimPage';

/**
 * Drives the real WorkshopSection with a live react-hook-form instance to
 * exercise the location NUDGE: on a NEW claim the shop picker shows a
 * "enter the location first" hint until the CSR has entered a city/postal, so
 * the shop is chosen with the address on screen. The field is deliberately NOT
 * disabled — shopId is a save-tier field while city/postal are send-tier, so
 * hard-gating would make location a de-facto save requirement.
 */
const SHOPS = [
  { id: 'shop-1', name: 'Downtown Auto Glass', email: 'a@example.com', jobCount: 142, priority: 10 },
  { id: 'shop-3', name: 'Eastside Glass', email: 'c@example.com', jobCount: 1, priority: 0 },
  { id: 'shop-2', name: 'Westside Windshields', email: 'b@example.com', jobCount: 0, priority: 0 },
];

function Harness() {
  const {
    register,
    watch,
    formState: { errors },
  } = useForm({ defaultValues: defaultValues() });

  return (
    <div>
      {/* Minimal city field so the test can fill the location and watch the
          nudge clear, mirroring the real Customer Information section. */}
      <label>
        City
        <input {...register('customerCity')} />
      </label>
      <WorkshopSection
        register={register}
        errors={errors}
        watch={watch}
        shops={SHOPS}
        shopsLoading={false}
        lockCreationFields={false}
      />
    </div>
  );
}

describe('New Claim — Workshop/Shop location nudge (FE)', () => {
  it('nudges for the location first — but leaves the picker enabled (save-tier)', () => {
    renderWithProviders(<Harness />);

    // Enabled, not gated — shopId must stay settable so a claim can be saved
    // before the address is collected.
    expect(screen.getByLabelText(/workshop\/shop/i)).toBeEnabled();
    expect(
      screen.getByText(/tip: enter the customer.s location above first/i),
    ).toBeInTheDocument();
  });

  it('clears the location hint once the customer city is filled', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />);

    await user.type(screen.getByLabelText(/^city$/i), 'Vancouver');

    expect(
      screen.queryByText(/tip: enter the customer.s location above first/i),
    ).not.toBeInTheDocument();
    expect(screen.getByLabelText(/workshop\/shop/i)).toBeEnabled();
    // Options show the job count (ranked most-used first); a shop with 0 jobs
    // shows just its name.
    // preferred shop (priority > 0) is marked with a star
    expect(
      screen.getByRole('option', { name: /★\s*Downtown Auto Glass\s+.\s+142 jobs/i }),
    ).toBeInTheDocument();
    // singular label for exactly 1 job
    expect(
      screen.getByRole('option', { name: /Eastside Glass\s+.\s+1 job\b/i }),
    ).toBeInTheDocument();
    // 0 jobs → name only, no count suffix
    expect(
      screen.getByRole('option', { name: 'Westside Windshields' }),
    ).toBeInTheDocument();
  });
});
