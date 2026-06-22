import type { ReactNode } from 'react';
import { TagNetworkBrand } from '../../../components/ui/TagNetworkBrand';

interface AuthShellProps {
  portalLabel: string;
  portalTagline: string;
  children: ReactNode;
}

const dotPatternStyle = {
  backgroundImage:
    'radial-gradient(circle, rgba(255,255,255,0.04) 1px, transparent 1px)',
  backgroundSize: '24px 24px',
};

/**
 * Split-panel layout reused by login, forgot-password, and reset-password
 * screens. Renders a brand panel on the left (hidden on mobile) and a form
 * panel on the right where the caller drops in its own form.
 */
export function AuthShell({
  portalLabel,
  portalTagline,
  children,
}: AuthShellProps) {
  const year = new Date().getFullYear();

  return (
    <div className="grid min-h-screen grid-cols-1 md:grid-cols-2">
      <aside
        className="hidden bg-primary text-primary-foreground md:flex md:flex-col md:justify-between md:p-12"
        style={dotPatternStyle}
      >
        <div>
          <TagNetworkBrand size="md" />
        </div>

        <div className="max-w-md">
          <h2 className="text-3xl font-bold leading-tight">
            Windshield Claims Platform
          </h2>
          <p className="mt-4 text-base leading-relaxed text-primary-foreground/75">
            {portalTagline}
          </p>
        </div>

        <p className="text-xs text-primary-foreground/60">
          © {year} TAG Network · {portalLabel}
        </p>
      </aside>

      <main className="flex items-center justify-center bg-background px-6 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex justify-center md:hidden">
            <TagNetworkBrand size="md" />
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}
