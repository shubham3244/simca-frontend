import { GreetingStrip } from '../components/dashboard/GreetingStrip';
import { KpiStrip } from '../components/dashboard/KpiStrip';
import { MyQueuePanel } from '../components/dashboard/MyQueuePanel';
import { QuickActions } from '../components/dashboard/QuickActions';
import { RecentActivityRail } from '../components/dashboard/RecentActivityRail';
import { WorkshopsPanel } from '../components/dashboard/WorkshopsPanel';
import {
  mockCsrStats,
  mockMyQueue,
  mockRecentActivity,
  mockWorkshopStats,
} from '../data/mockDashboard';

export function DashboardPage() {
  return (
    <div className="flex flex-col gap-5">
      <GreetingStrip
        firstName="Sarah"
        openClaims={mockCsrStats.myOpenClaims}
        slaRisks={3}
        unreadMessages={2}
        pendingQuotes={12}
      />

      <QuickActions messagesUnread={2} batchedInvoicesReady={9} />

      <KpiStrip stats={mockCsrStats} />

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1fr_360px]">
        <MyQueuePanel rows={mockMyQueue} />
        <div className="flex flex-col gap-5">
          <RecentActivityRail events={mockRecentActivity} />
          <WorkshopsPanel workshops={mockWorkshopStats} />
        </div>
      </div>
    </div>
  );
}
