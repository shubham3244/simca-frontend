import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { ErrorBoundary } from './ErrorBoundary';

function Boom({ explode }: { explode: boolean }) {
  if (explode) throw new Error('kaboom-detail');
  return <div>child-ok</div>;
}

describe('ErrorBoundary', () => {
  // React logs caught render errors to console.error — silence the noise.
  let spy: ReturnType<typeof vi.spyOn>;
  beforeEach(() => { spy = vi.spyOn(console, 'error').mockImplementation(() => {}); });
  afterEach(() => spy.mockRestore());

  it('renders children when nothing throws', () => {
    render(<ErrorBoundary label="totals"><div>child-ok</div></ErrorBoundary>);
    expect(screen.getByText('child-ok')).toBeInTheDocument();
  });

  it('shows the default fallback (label + caught message) when a child throws', () => {
    render(<ErrorBoundary label="totals"><Boom explode /></ErrorBoundary>);
    expect(screen.getByText(/something went wrong with totals/i)).toBeInTheDocument();
    expect(screen.getByText('kaboom-detail')).toBeInTheDocument();
  });

  it('invokes a custom fallback with the error', () => {
    render(
      <ErrorBoundary fallback={(err) => <div>custom: {err.message}</div>}>
        <Boom explode />
      </ErrorBoundary>,
    );
    expect(screen.getByText('custom: kaboom-detail')).toBeInTheDocument();
  });

  it('recovers via "Try again" once the child stops throwing', () => {
    function Harness() {
      const [explode, setExplode] = useState(true);
      return (
        <>
          <button type="button" onClick={() => setExplode(false)}>fix</button>
          <ErrorBoundary label="totals"><Boom explode={explode} /></ErrorBoundary>
        </>
      );
    }
    render(<Harness />);
    expect(screen.getByText(/something went wrong/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'fix' }));        // stop throwing
    fireEvent.click(screen.getByRole('button', { name: /try again/i })); // reset the boundary
    expect(screen.getByText('child-ok')).toBeInTheDocument();
  });
});
