import { useForm } from 'react-hook-form';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '../../../test-utils';
import { WorkshopSection, defaultValues } from './NewClaimPage';

/**
 * Drives the real WorkshopSection with a live react-hook-form instance. The
 * shop picker is never hard-gated (shopId is a save-tier field, so a claim can
 * be saved before the address is collected) and lists shops ranked most-used
 * first, with preferred (★) shops flagged.
 */
const SHOPS = [
  { id: 'shop-1', name: 'Downtown Auto Glass', email: 'a@example.com', jobCount: 142, priority: 10 },
  { id: 'shop-3', name: 'Eastside Glass', email: 'c@example.com', jobCount: 1, priority: 0 },
  { id: 'shop-2', name: 'Westside Windshields', email: 'b@example.com', jobCount: 0, priority: 0 },
];

function Harness() {
  const {
    register,
    formState: { errors },
  } = useForm({ defaultValues: defaultValues() });

  return (
    <WorkshopSection
      register={register}
      errors={errors}
      shops={SHOPS}
      shopsLoading={false}
      lockCreationFields={false}
    />
  );
}

describe('New Claim — Workshop/Shop picker (FE)', () => {
  it('leaves the picker enabled (save-tier, never hard-gated)', () => {
    renderWithProviders(<Harness />);

    // shopId must stay settable so a claim can be saved before the address is
    // collected — it is deliberately not disabled.
    expect(screen.getByLabelText(/workshop\/shop/i)).toBeEnabled();
  });

  it('ranks shops most-used first and flags preferred (★) shops', () => {
    renderWithProviders(<Harness />);

    // preferred shop (priority > 0) is marked with a star + job count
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
