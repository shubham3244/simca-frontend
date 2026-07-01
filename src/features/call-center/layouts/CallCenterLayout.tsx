import { Outlet } from 'react-router-dom';
import { Sidebar } from '../../call-center-v2/components/shell/Sidebar';
import { Topbar } from '../../call-center-v2/components/shell/Topbar';

export function CallCenterLayout() {
  // Unified chrome: the call-center portal uses the v2 sidebar + topbar
  // everywhere (the v2 dashboard AND the real v1 pages), so navigating between
  // them never swaps shells. The <main> keeps .cc-surfaces + the #F4F6FA page
  // bg (== cc2-bg) so the existing pages render unchanged inside the new frame.
  return (
    <div className="flex h-screen overflow-hidden bg-cc2-bg">
      <Sidebar />
      <div className="flex h-full min-w-0 flex-1 flex-col overflow-hidden">
        <Topbar />
        <main className="cc-surfaces flex-1 overflow-y-auto overflow-x-hidden bg-[#F4F6FA] p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
