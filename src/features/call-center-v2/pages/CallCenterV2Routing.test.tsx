import { describe, expect, it } from 'vitest';
import { Provider } from 'react-redux';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { configureStore } from '@reduxjs/toolkit';
import { render, screen } from '@testing-library/react';

import { CallCenterV2Layout } from '../layouts/CallCenterV2Layout';
import { DashboardPage } from './DashboardPage';
import { ComingSoon } from './ComingSoon';
import { authReducer } from '../../auth/store/auth.slice';

/**
 * Mirrors the real /call-center-v2 route tree (index -> dashboard, * ->
 * ComingSoon) plus a global 404, to prove the dashboard-only preview never
 * falls through to the global 404 when a shell/body link points at a
 * not-yet-built v2 sub-route.
 */
function renderAt(path: string) {
  const router = createMemoryRouter(
    [
      {
        path: '/call-center-v2',
        element: <CallCenterV2Layout />,
        children: [
          { index: true, element: <DashboardPage /> },
          { path: '*', element: <ComingSoon /> },
        ],
      },
      { path: '*', element: <div>GLOBAL_404</div> },
    ],
    { initialEntries: [path] },
  );
  const store = configureStore({ reducer: { auth: authReducer } });
  return render(
    <Provider store={store}>
      <RouterProvider router={router} />
    </Provider>,
  );
}

describe('call-center-v2 dashboard-only routing', () => {
  it('renders the dashboard at the index route', async () => {
    renderAt('/call-center-v2');
    expect(await screen.findByRole('heading', { name: /Sarah/ })).toBeInTheDocument();
  });

  it('renders ComingSoon inside the shell (not the global 404) for other v2 links', async () => {
    renderAt('/call-center-v2/quotes/new');
    expect(await screen.findByRole('heading', { name: /coming soon/i })).toBeInTheDocument();
    expect(screen.queryByText('GLOBAL_404')).not.toBeInTheDocument();
    // Shell is still present (sidebar brand), so it renders within the v2 layout.
    expect(screen.getByText('Simca Claims')).toBeInTheDocument();
  });
});
