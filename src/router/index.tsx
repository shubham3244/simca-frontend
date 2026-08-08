import { lazy, Suspense } from 'react';
import { createBrowserRouter, Navigate } from 'react-router-dom';
import { FullPageSpinner } from '../components/ui/FullPageSpinner';
import { CallCenterLoginPage } from '../features/auth/pages/CallCenterLoginPage';
import { CustomerLoginPage } from '../features/auth/pages/CustomerLoginPage';
import { InsurerLoginPage } from '../features/auth/pages/InsurerLoginPage';
import { WorkshopLoginPage } from '../features/auth/pages/WorkshopLoginPage';
import { ForgotPasswordPage } from '../features/auth/pages/ForgotPasswordPage';
import { ResetPasswordPage } from '../features/auth/pages/ResetPasswordPage';
import { RequireAnon } from './guards/RequireAnon';
import { RequireAuth } from './guards/RequireAuth';
import { RequireRole } from './guards/RequireRole';
// Layout shells are EAGER (not lazy): they render the sidebar+topbar. A lazy
// layout makes its Suspense fallback replace the WHOLE shell (sidebar included)
// while its chunk downloads — so a refresh on the dashboard then a click to
// Claims flashed a full-page spinner with no sidebar. Eager-loading keeps the
// shell mounted; only the child page (still lazy) suspends, inside the content.
import { CallCenterLayout } from '../features/call-center/layouts/CallCenterLayout';
import { CallCenterV2Layout } from '../features/call-center-v2/layouts/CallCenterV2Layout';

// ─── Per-portal password-reset config (kept here so wording stays close to routes) ──
const PORTAL_RESET_CONFIG = {
  callCenter: {
    portal: 'CALL_CENTER' as const,
    portalLabel: 'Call Center Portal',
    portalTagline:
      'Manage customer claims, track SLA metrics, and coordinate between workshops, customers, and carriers.',
    loginPath: '/call-center/login',
  },
  customer: {
    portal: 'CUSTOMER' as const,
    portalLabel: 'Customer Portal',
    portalTagline:
      'Submit a windshield claim, track its progress, and message the team without leaving home.',
    loginPath: '/customer/login',
  },
  insurer: {
    portal: 'INSURER' as const,
    portalLabel: 'Insurer Portal',
    portalTagline:
      'Review submitted claims, approve recommendations, and audit settlement decisions.',
    loginPath: '/insurer/login',
  },
  workshop: {
    portal: 'WORKSHOP' as const,
    portalLabel: 'Workshop Portal',
    portalTagline:
      'Receive assigned work orders, choose parts, and submit invoices from one place.',
    loginPath: '/workshop/login',
  },
};

// ─── Lazy-loaded portal bundles ────────────────────────────────────────────

// Call Center — layout shells (CallCenterLayout / CallCenterV2Layout) are
// eager-imported at the top of this file. Pages below stay lazy.
const CallCenterV2DashboardPage = lazy(() =>
  import('../features/call-center-v2/pages/DashboardPage').then((m) => ({
    default: m.DashboardPage,
  })),
);
// Placeholder for the non-dashboard v2 routes the shell/body links point at
// (Quotes, Queue, Messages, …) — they aren't in this dashboard-only preview.
const CallCenterV2ComingSoon = lazy(() =>
  import('../features/call-center-v2/pages/ComingSoon').then((m) => ({
    default: m.ComingSoon,
  })),
);
const ClaimsListPage = lazy(() =>
  import('../features/call-center/pages/ClaimsListPage').then((m) => ({
    default: m.ClaimsListPage,
  })),
);
// NOTE: ClaimDetailsPage exists in the codebase but is intentionally not
// routed — /call-center/claims/:controlNo goes to NewClaimPage (edit mode),
// which hosts the PendingCsrAuditBanner for audit approval. Re-add a lazy
// import here if/when the read-only details view returns.
const NewClaimPage = lazy(() =>
  import('../features/call-center/pages/NewClaimPage').then((m) => ({
    default: m.NewClaimPage,
  })),
);
const BatchedInvoicesPage = lazy(() =>
  import('../features/call-center/pages/BatchedInvoicesPage').then((m) => ({
    default: m.BatchedInvoicesPage,
  })),
);
const PricingRulesListPage = lazy(() =>
  import('../features/admin/pages/PricingRulesListPage').then((m) => ({
    default: m.PricingRulesListPage,
  })),
);
const PricingRuleEditorPage = lazy(() =>
  import('../features/admin/pages/PricingRuleEditorPage').then((m) => ({
    default: m.PricingRuleEditorPage,
  })),
);
const GroupsListPage = lazy(() =>
  import('../features/admin/pages/GroupsListPage').then((m) => ({
    default: m.GroupsListPage,
  })),
);
const GroupEditorPage = lazy(() =>
  import('../features/admin/pages/GroupEditorPage').then((m) => ({
    default: m.GroupEditorPage,
  })),
);
const InsurersListPage = lazy(() =>
  import('../features/admin/pages/InsurersListPage').then((m) => ({
    default: m.InsurersListPage,
  })),
);
const InsurerEditorPage = lazy(() =>
  import('../features/admin/pages/InsurerEditorPage').then((m) => ({
    default: m.InsurerEditorPage,
  })),
);
const BatchDetailPage = lazy(() =>
  import('../features/call-center/pages/BatchDetailPage').then((m) => ({
    default: m.BatchDetailPage,
  })),
);

// Insurer
const InsurerLayout = lazy(() =>
  import('../features/insurer/layouts/InsurerLayout').then((m) => ({
    default: m.InsurerLayout,
  })),
);
const InsurerDashboardPage = lazy(() =>
  import('../features/insurer/pages/InsurerDashboardPage').then((m) => ({
    default: m.InsurerDashboardPage,
  })),
);

// Workshop
const WorkshopLayout = lazy(() =>
  import('../features/workshop/layouts/WorkshopLayout').then((m) => ({
    default: m.WorkshopLayout,
  })),
);
const WorkshopDashboardPage = lazy(() =>
  import('../features/workshop/pages/WorkshopDashboardPage').then((m) => ({
    default: m.WorkshopDashboardPage,
  })),
);
const WorkshopWorkOrdersPage = lazy(() =>
  import('../features/workshop/pages/WorkshopWorkOrdersPage').then((m) => ({
    default: m.WorkshopWorkOrdersPage,
  })),
);
const WorkshopJobDetailPage = lazy(() =>
  import('../features/workshop/pages/WorkshopJobDetailPage').then((m) => ({
    default: m.WorkshopJobDetailPage,
  })),
);

// Customer
const CustomerLayout = lazy(() =>
  import('../features/customer/layouts/CustomerLayout').then((m) => ({
    default: m.CustomerLayout,
  })),
);
const MyClaimsPage = lazy(() =>
  import('../features/customer/pages/MyClaimsPage').then((m) => ({
    default: m.MyClaimsPage,
  })),
);
const CustomerClaimDetailPage = lazy(() =>
  import('../features/customer/pages/CustomerClaimDetailPage').then((m) => ({
    default: m.CustomerClaimDetailPage,
  })),
);
const SubmitClaimPage = lazy(() =>
  import('../features/customer/pages/SubmitClaimPage').then((m) => ({
    default: m.SubmitClaimPage,
  })),
);
const ClaimSubmittedPage = lazy(() =>
  import('../features/customer/pages/ClaimSubmittedPage').then((m) => ({
    default: m.ClaimSubmittedPage,
  })),
);

const lazyEl = (Component: React.ComponentType) => (
  <Suspense fallback={<FullPageSpinner />}>
    <Component />
  </Suspense>
);

// Batch posting — the BC365 AP/AR journal export. ADMIN-only; see the guard below.
const RunBatchPage = lazy(() =>
  import('../features/batch-posting/pages/RunBatchPage').then((m) => ({ default: m.RunBatchPage })),
);
// Legacy SIMCA's "Batched Invoice": the batch list and the selected batch's panel on ONE
// screen, running Confirm -> Export batch. This is the Finance landing page; RunBatchPage
// below is the older single-shot "Run batch" surface, kept reachable while the two-step
// screen beds in.
const BatchProcessPage = lazy(() =>
  import('../features/batch-posting/pages/BatchProcessPage').then((m) => ({ default: m.BatchProcessPage })),
);
const BatchExceptionQueuePage = lazy(() =>
  import('../features/batch-posting/pages/ExceptionQueuePage').then((m) => ({ default: m.ExceptionQueuePage })),
);
const BatchPostingHistoryPage = lazy(() =>
  import('../features/batch-posting/pages/BatchHistoryPage').then((m) => ({ default: m.BatchHistoryPage })),
);
// NOT BatchDetailPage — that name is already taken by the INVOICE-batching drill-down at
// /batched-invoices/:batchNo. Two different domains share the word "batch".
const BatchPostingDetailPage = lazy(() =>
  import('../features/batch-posting/pages/BatchPostingDetailPage').then((m) => ({ default: m.BatchPostingDetailPage })),
);
const InsurerRepairPage = lazy(() =>
  import('../features/batch-posting/pages/InsurerRepairPage').then((m) => ({ default: m.InsurerRepairPage })),
);
const ShopRepairPage = lazy(() =>
  import('../features/batch-posting/pages/ShopRepairPage').then((m) => ({ default: m.ShopRepairPage })),
);

const BatchPostingGalleryPage = lazy(() =>
  import('../features/batch-posting/dev/BatchPostingGalleryPage').then((m) => ({
    default: m.BatchPostingGalleryPage,
  })),
);

export const router = createBrowserRouter([
  // Default → Call Center login
  { path: '/', element: <Navigate to="/call-center/login" replace /> },

  // Dev-only states gallery for the batch-posting screens. Unauthenticated and
  // fixture-driven on purpose: those six surfaces were ported pixel-for-pixel from
  // HTML mocks, and tsc proves only that they compile. Spread into the array so it
  // does not exist at all in a production build.
  ...(import.meta.env.DEV
    ? [{ path: '/dev/batch-posting', element: lazyEl(BatchPostingGalleryPage) }]
    : []),

  // Public per-portal login + forgot-password (anon-only — a signed-in user
  // has no reason to start a reset from the login screen).
  {
    element: <RequireAnon />,
    children: [
      { path: '/call-center/login', element: <CallCenterLoginPage /> },
      { path: '/customer/login', element: <CustomerLoginPage /> },
      { path: '/insurer/login', element: <InsurerLoginPage /> },
      { path: '/workshop/login', element: <WorkshopLoginPage /> },

      {
        path: '/call-center/forgot-password',
        element: <ForgotPasswordPage {...PORTAL_RESET_CONFIG.callCenter} />,
      },
      {
        path: '/customer/forgot-password',
        element: <ForgotPasswordPage {...PORTAL_RESET_CONFIG.customer} />,
      },
      {
        path: '/insurer/forgot-password',
        element: <ForgotPasswordPage {...PORTAL_RESET_CONFIG.insurer} />,
      },
      {
        path: '/workshop/forgot-password',
        element: <ForgotPasswordPage {...PORTAL_RESET_CONFIG.workshop} />,
      },
    ],
  },

  // Reset-password pages — PUBLIC, deliberately NOT anon-gated. The one-time
  // token from the email is the authorization, and the BE supports resetting
  // while signed in (it revokes all sessions on success). Gating these behind
  // RequireAnon would bounce a user who clicks the link while still logged in
  // elsewhere straight to their dashboard, silently dropping the token.
  {
    path: '/call-center/reset-password',
    element: (
      <ResetPasswordPage
        portalLabel={PORTAL_RESET_CONFIG.callCenter.portalLabel}
        portalTagline={PORTAL_RESET_CONFIG.callCenter.portalTagline}
        loginPath={PORTAL_RESET_CONFIG.callCenter.loginPath}
      />
    ),
  },
  {
    path: '/customer/reset-password',
    element: (
      <ResetPasswordPage
        portalLabel={PORTAL_RESET_CONFIG.customer.portalLabel}
        portalTagline={PORTAL_RESET_CONFIG.customer.portalTagline}
        loginPath={PORTAL_RESET_CONFIG.customer.loginPath}
      />
    ),
  },
  {
    path: '/insurer/reset-password',
    element: (
      <ResetPasswordPage
        portalLabel={PORTAL_RESET_CONFIG.insurer.portalLabel}
        portalTagline={PORTAL_RESET_CONFIG.insurer.portalTagline}
        loginPath={PORTAL_RESET_CONFIG.insurer.loginPath}
      />
    ),
  },
  {
    path: '/workshop/reset-password',
    element: (
      <ResetPasswordPage
        portalLabel={PORTAL_RESET_CONFIG.workshop.portalLabel}
        portalTagline={PORTAL_RESET_CONFIG.workshop.portalTagline}
        loginPath={PORTAL_RESET_CONFIG.workshop.loginPath}
      />
    ),
  },

  // Call Center v2 — dashboard preview (mock data, no auth gate yet). Lives at
  // /call-center-v2 alongside v1 so it can be demoed without touching v1.
  {
    path: '/call-center-v2',
    element: <CallCenterV2Layout />,
    children: [
      { index: true, element: lazyEl(CallCenterV2DashboardPage) },
      // Every other v2 sub-path (nav + in-body links to Quotes, Queue,
      // Messages, etc.) renders a "coming soon" panel INSIDE the v2 shell
      // rather than falling through to the global 404 — the rest of v2 isn't
      // in this dashboard-only preview.
      { path: '*', element: lazyEl(CallCenterV2ComingSoon) },
    ],
  },

  // Protected — Call Center
  {
    element: <RequireAuth loginPath="/call-center/login" />,
    children: [
      {
        element: (
          <RequireRole
            allowed={['CALL_CENTER_AGENT', 'CSR', 'MANAGER', 'ADMIN']}
          />
        ),
        children: [
          {
            path: '/call-center',
            element: <CallCenterLayout />,
            children: [
              // Landing swapped to the v2 dashboard (the old v1 dashboard was a
              // mock stub). The real pages below stay at /call-center/*.
              { index: true, element: <Navigate to="/call-center-v2" replace /> },
              { path: 'claims', element: lazyEl(ClaimsListPage) },
              { path: 'claims/new', element: lazyEl(NewClaimPage) },
              // Edit existing claim — NewClaimPage handles both create and
              // edit by reading useParams().controlNo. The old read-only
              // ClaimDetailsPage stays in the codebase for now but is no
              // longer routed to.
              { path: 'claims/:controlNo', element: lazyEl(NewClaimPage) },
              // Finance bulk-export surface — ADMIN only (the export endpoint
              // is admin-gated). Route-level guard so the page can't leak to a
              // CSR via a stale URL carried across a logout/login; non-admins
              // are redirected to their home.
              {
                element: <RequireRole allowed={['ADMIN']} />,
                children: [
                  { path: 'batched-invoices', element: lazyEl(BatchedInvoicesPage) },
                  { path: 'batched-invoices/:batchNo', element: lazyEl(BatchDetailPage) },
                  // Batch posting — the BC365 AP/AR journal export. Inside this ADMIN
                  // guard because the whole slice is @Roles('ADMIN') server-side, and that
                  // gate is load-bearing rather than cosmetic: Shop, Insurer, Batch and
                  // PostingEntry are all in UNSCOPED_MODELS, so the tenant extension does
                  // not scope them and a shop-scoped caller would otherwise reach every
                  // shop in the network.
                  { path: 'batch-posting', element: lazyEl(BatchProcessPage) },
                  { path: 'batch-posting/run', element: lazyEl(RunBatchPage) },
                  { path: 'batch-posting/exceptions', element: lazyEl(BatchExceptionQueuePage) },
                  { path: 'batch-posting/history', element: lazyEl(BatchPostingHistoryPage) },
                  { path: 'batch-posting/history/:batchId', element: lazyEl(BatchPostingDetailPage) },
                  { path: 'batch-posting/insurers', element: lazyEl(InsurerRepairPage) },
                  { path: 'batch-posting/shops', element: lazyEl(ShopRepairPage) },
                  // Price-rule admin — the /pricing-rules + /groups endpoints are
                  // ADMIN-gated, so this whole tree sits inside the ADMIN guard.
                  { path: 'admin/pricing-rules', element: lazyEl(PricingRulesListPage) },
                  { path: 'admin/pricing-rules/new', element: lazyEl(PricingRuleEditorPage) },
                  { path: 'admin/pricing-rules/:id', element: lazyEl(PricingRuleEditorPage) },
                  { path: 'admin/groups', element: lazyEl(GroupsListPage) },
                  { path: 'admin/groups/new', element: lazyEl(GroupEditorPage) },
                  { path: 'admin/groups/:id', element: lazyEl(GroupEditorPage) },
                  { path: 'admin/insurers', element: lazyEl(InsurersListPage) },
                  { path: 'admin/insurers/new', element: lazyEl(InsurerEditorPage) },
                  { path: 'admin/insurers/:id', element: lazyEl(InsurerEditorPage) },
                ],
              },
              {
                path: 'settings',
                element: (
                  <div className="rounded-lg bg-card p-6">
                    <h1 className="text-xl font-semibold text-foreground">Settings</h1>
                    <p className="mt-2 text-sm text-muted-foreground">
                      Settings configuration coming soon...
                    </p>
                  </div>
                ),
              },
            ],
          },
        ],
      },
    ],
  },

  // Protected — Customer
  {
    element: <RequireAuth loginPath="/customer/login" />,
    children: [
      {
        element: <RequireRole allowed={['CUSTOMER']} />,
        children: [
          {
            path: '/customer',
            element: lazyEl(CustomerLayout),
            children: [
              { index: true, element: <Navigate to="claims" replace /> },
              { path: 'claims', element: lazyEl(MyClaimsPage) },
              { path: 'claims/new', element: lazyEl(SubmitClaimPage) },
              {
                path: 'claims/:referenceNo',
                element: lazyEl(CustomerClaimDetailPage),
              },
              { path: 'submitted', element: lazyEl(ClaimSubmittedPage) },
            ],
          },
        ],
      },
    ],
  },

  // Protected — Insurer
  {
    element: <RequireAuth loginPath="/insurer/login" />,
    children: [
      {
        element: <RequireRole allowed={['INSURER']} />,
        children: [
          {
            path: '/insurer',
            element: lazyEl(InsurerLayout),
            children: [
              { index: true, element: lazyEl(InsurerDashboardPage) },
            ],
          },
        ],
      },
    ],
  },

  // Protected — Workshop
  {
    element: <RequireAuth loginPath="/workshop/login" />,
    children: [
      {
        element: <RequireRole allowed={['WORKSHOP']} />,
        children: [
          {
            path: '/workshop',
            element: lazyEl(WorkshopLayout),
            children: [
              { index: true, element: lazyEl(WorkshopDashboardPage) },
              { path: 'work-orders', element: lazyEl(WorkshopWorkOrdersPage) },
              {
                path: 'work-orders/:workOrderNo',
                element: lazyEl(WorkshopJobDetailPage),
              },
              {
                path: 'settings',
                element: (
                  <div className="rounded-lg bg-card p-6">
                    <h1 className="text-xl font-semibold text-foreground">Settings</h1>
                    <p className="mt-2 text-sm text-muted-foreground">
                      Settings configuration coming soon...
                    </p>
                  </div>
                ),
              },
            ],
          },
        ],
      },
    ],
  },

  { path: '*', element: <div className="p-8">404 — Page not found</div> },
]);
