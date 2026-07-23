import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RuleConfigForm } from './RuleConfigForm';

/** Stateful wrapper so re-renders happen on each keystroke (as in the real page). */
function Harness() {
  const [cfg, setCfg] = useState<Record<string, unknown>>({});
  return <RuleConfigForm value={cfg} onChange={setCfg} />;
}

/**
 * The form's contract with the partial-override model: a filled field writes a
 * nested key, a cleared field DELETES it (inherit from parent), dotted kit keys
 * address correctly, and config keys the form doesn't render survive untouched.
 */
describe('RuleConfigForm', () => {
  it('writes a nested numeric field', () => {
    const onChange = vi.fn();
    render(<RuleConfigForm value={{}} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('OEM'), { target: { value: '8' } });
    expect(onChange).toHaveBeenCalledWith({ glassDiscountPct: { oem: 8 } });
  });

  it('addresses the dotted adhesive-kit keys (1.5) correctly', () => {
    const onChange = vi.fn();
    render(<RuleConfigForm value={{}} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText(/Kit — 1\.5/), { target: { value: '37' } });
    expect(onChange).toHaveBeenCalledWith({ kitFlatByHours: { '1.5': 37 } });
  });

  it('clearing a field deletes the key (inherit) and prunes the empty parent', () => {
    const onChange = vi.fn();
    render(<RuleConfigForm value={{ glassDiscountPct: { oem: 8 } }} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('OEM'), { target: { value: '' } });
    expect(onChange).toHaveBeenCalledWith({});
  });

  it('preserves config keys the form does not render (e.g. taxBreakdown)', () => {
    const onChange = vi.fn();
    const tax = [{ name: 'HST', rate: 13, base: 'PRE_TAX' }];
    render(<RuleConfigForm value={{ taxBreakdown: tax }} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('OEM'), { target: { value: '5' } });
    expect(onChange).toHaveBeenCalledWith({ taxBreakdown: tax, glassDiscountPct: { oem: 5 } });
  });

  describe('adhesive mode (PER_TUBE)', () => {
    it('selecting Per tube + typing a rate writes { mode: PER_TUBE, perTube }', () => {
      const onChange = vi.fn();
      render(<RuleConfigForm value={{ adhesive: { mode: 'PER_TUBE', perTube: 0 } }} onChange={onChange} />);
      fireEvent.change(screen.getByLabelText('Per-tube $'), { target: { value: '18' } });
      expect(onChange).toHaveBeenCalledWith({ adhesive: { mode: 'PER_TUBE', perTube: 18 } });
    });

    it('selecting the mode from blank writes the object; clearing it deletes the key', () => {
      const onChange = vi.fn();
      render(<RuleConfigForm value={{}} onChange={onChange} />);
      fireEvent.change(screen.getByLabelText('Adhesive mode'), { target: { value: 'PER_TUBE' } });
      // perTube left UNSET (not 0) so the backend FLAT fallback fires, not $0 pricing
      expect(onChange).toHaveBeenCalledWith({ adhesive: { mode: 'PER_TUBE' } });

      const onChange2 = vi.fn();
      render(<RuleConfigForm value={{ adhesive: { mode: 'PER_TUBE', perTube: 18 } }} onChange={onChange2} />);
      fireEvent.change(screen.getAllByLabelText('Adhesive mode')[1], { target: { value: '' } });
      expect(onChange2).toHaveBeenCalledWith({});
    });

    it('per-tube input is disabled unless mode = PER_TUBE', () => {
      render(<RuleConfigForm value={{}} onChange={vi.fn()} />);
      expect(screen.getByLabelText('Per-tube $')).toBeDisabled();
    });
  });

  it('keeps focus while typing a multi-digit value (fields are not remounted each render)', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const oem = screen.getByLabelText('OEM');
    // If NumField were re-created every render, the input would remount after the
    // first digit and drop focus — so '5' would never reach it and value stays 8.
    await user.type(oem, '85');
    expect(oem).toHaveValue(85);
  });

  it('shows the parent value as the placeholder for un-overridden fields, and marks overrides', () => {
    const onChange = vi.fn();
    render(
      <RuleConfigForm
        value={{ glassDiscountPct: { oem: 20 } }}
        inherited={{ glassDiscountPct: { oem: 8, foreignWindshield: 5 } }}
        onChange={onChange}
      />,
    );
    // overridden field: shows its own value coloured + a reset-to-inherited link
    const oem = screen.getByLabelText('OEM');
    expect(oem).toHaveValue(20);
    expect(oem).toHaveClass('border-primary');
    expect(screen.getByRole('button', { name: /reset to 8/i })).toBeInTheDocument();
    // not overridden → the inherited value sits IN the box (greyed italic), applied
    // ("Foreign/Domestic Windshield" also label a labour field, so take the glass-discount one)
    const fw = screen.getAllByLabelText('Foreign Windshield')[0];
    expect(fw).toHaveValue(5);
    expect(fw).toHaveClass('italic');
    expect(fw).not.toHaveClass('border-primary');
    // a field the parent doesn't set either says so (not the bare "inherited")
    expect(screen.getAllByText('not set in parent').length).toBeGreaterThan(0);
  });

  it('reset reverts an override back to inheriting (removes the key)', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <RuleConfigForm
        value={{ glassDiscountPct: { oem: 20 } }}
        inherited={{ glassDiscountPct: { oem: 8 } }}
        onChange={onChange}
      />,
    );
    await user.click(screen.getByRole('button', { name: /reset to 8/i }));
    expect(onChange).toHaveBeenCalledWith({}); // oem key removed → back to inheriting
  });

  it('with NO parent attached (base rule), unset fields show "—", not "inherited"', () => {
    render(<RuleConfigForm value={{}} onChange={vi.fn()} />);
    expect(screen.getByLabelText('OEM')).toHaveAttribute('placeholder', '—');
  });

  it('exposes the carrier fee that GlassBooking lacks', () => {
    const onChange = vi.fn();
    render(<RuleConfigForm value={{}} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText(/carrier fee/i), { target: { value: '25' } });
    expect(onChange).toHaveBeenCalledWith({ adminFees: { carrier: 25 } });
  });

  it('maps a MoneySpec (moulding % off list) into the union shape', () => {
    const onChange = vi.fn();
    render(<RuleConfigForm value={{}} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText(/^Moulding pricing/), {
      target: { value: 'PERCENT_OFF_LIST' },
    });
    expect(onChange).toHaveBeenCalledWith({ moulding: { mode: 'PERCENT_OFF_LIST', percentOff: 0 } });
  });

  it('prices gel pad as its own field, separate from rain sensor', () => {
    const onChange = vi.fn();
    render(<RuleConfigForm value={{ rainSensor: { mode: 'FLAT', amount: 44 } }} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText(/^Gel pad/), { target: { value: 'FLAT' } });
    // rainSensor untouched; gelPad added as a distinct key
    expect(onChange).toHaveBeenCalledWith({
      rainSensor: { mode: 'FLAT', amount: 44 },
      gelPad: { mode: 'FLAT', amount: 0 },
    });
  });
});
