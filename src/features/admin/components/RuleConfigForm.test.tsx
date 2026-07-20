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
    // overridden field: shows its own value + the override highlight class
    const oem = screen.getByLabelText('OEM');
    expect(oem).toHaveValue(20);
    expect(oem).toHaveClass('border-primary');
    // not overridden here → the parent's value shows IN the field (muted italic),
    // not as a placeholder, so it reads as an applied inherited value.
    // ("Foreign/Domestic Windshield" also label a labour field, so take the glass-discount one)
    const fw = screen.getAllByLabelText('Foreign Windshield')[0];
    expect(fw).toHaveValue(5);
    expect(fw).toHaveClass('italic');
    expect(fw).not.toHaveClass('border-primary'); // inherited, not overridden
    // a field the parent doesn't set either says so (not the bare "inherited")
    expect(screen.getAllByLabelText('Domestic Windshield')[0]).toHaveAttribute(
      'placeholder',
      'not set in parent',
    );
  });

  it('with NO parent attached, unset fields show the plain "inherited" placeholder', () => {
    render(<RuleConfigForm value={{}} onChange={vi.fn()} />);
    expect(screen.getByLabelText('OEM')).toHaveAttribute('placeholder', 'inherited');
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
    fireEvent.change(screen.getByLabelText('Moulding pricing'), {
      target: { value: 'PERCENT_OFF_LIST' },
    });
    expect(onChange).toHaveBeenCalledWith({ moulding: { mode: 'PERCENT_OFF_LIST', percentOff: 0 } });
  });

  it('prices gel pad as its own field, separate from rain sensor', () => {
    const onChange = vi.fn();
    render(<RuleConfigForm value={{ rainSensor: { mode: 'FLAT', amount: 44 } }} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('Gel pad'), { target: { value: 'FLAT' } });
    // rainSensor untouched; gelPad added as a distinct key
    expect(onChange).toHaveBeenCalledWith({
      rainSensor: { mode: 'FLAT', amount: 44 },
      gelPad: { mode: 'FLAT', amount: 0 },
    });
  });
});
