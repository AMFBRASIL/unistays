import { ReactNode, useState } from "react";
import { Sidebar } from "./Sidebar";
import { Header } from "./Header";

interface DashboardLayoutProps {
  children: ReactNode;
}

export function DashboardLayout({ children }: DashboardLayoutProps) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  return (
    <div className="min-h-screen bg-background">
      <Sidebar mobileOpen={mobileNavOpen} onMobileClose={() => setMobileNavOpen(false)} />
      <div
        className="transition-all duration-300 md:pl-[var(--dashboard-sidebar-width,16rem)]"
      >
        <Header onMenuClick={() => setMobileNavOpen(true)} />
        <main className="p-3 md:p-6">{children}</main>
      </div>
    </div>
  );
}
