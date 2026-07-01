import { Outlet } from 'react-router-dom';
import { Sidebar } from '../components/shell/Sidebar';
import { Topbar } from '../components/shell/Topbar';

export function CallCenterV2Layout() {
  return (
    <div
      className="flex h-screen overflow-hidden bg-cc2-bg text-cc2-ink"
      style={{ fontFamily: 'var(--font-cc2-sans)' }}
    >
      <Sidebar />
      <div className="flex flex-1 flex-col overflow-hidden">
        <Topbar />
        <main className="flex-1 overflow-y-auto px-7 py-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
