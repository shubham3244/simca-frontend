import { fireEvent, render, screen } from '@testing-library/react';
import { RuleConfigForm } from './RuleConfigForm';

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
