import React, { useCallback, useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Briefcase,
  ShoppingCart,
  Boxes,
  Factory,
  FolderKanban,
  IndianRupee,
  Users,
  Wrench,
  ShieldCheck,
  Headphones,
  BarChart3,
  Sparkles,
  Settings,
  ClipboardCheck,
  Bell,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { api, can, getStoredToken, setStoredToken } from './lib/api';
import type { AuthUser, OrgMeta } from './types/erp';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { CrmPage } from './pages/CrmPage';
import { PurchasePage } from './pages/PurchasePage';
import { InventoryPage } from './pages/InventoryPage';
import { ProductionPage } from './pages/ProductionPage';
import { ProjectsPage } from './pages/ProjectsPage';
import { FinancePage } from './pages/FinancePage';
import { HrPage } from './pages/HrPage';
import { MaintenancePage } from './pages/MaintenancePage';
import { QualityPage } from './pages/QualityPage';
import { ServicePage } from './pages/ServicePage';
import { ReportsPage } from './pages/ReportsPage';
import { AiAssistantPage } from './pages/AiAssistantPage';
import { ApprovalsPage } from './pages/ApprovalsPage';
import { SettingsPage } from './pages/SettingsPage';

interface NavItem {
  id: string;
  label: string;
  permModule: string;
  icon: React.ReactNode;
}

const SIDEBAR_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', permModule: 'dashboard', icon: <LayoutDashboard className="h-4 w-4" /> },
  { id: 'crm', label: 'CRM & Sales', permModule: 'crm', icon: <Briefcase className="h-4 w-4" /> },
  { id: 'purchase', label: 'Purchase', permModule: 'purchase', icon: <ShoppingCart className="h-4 w-4" /> },
  { id: 'inventory', label: 'Inventory', permModule: 'inventory', icon: <Boxes className="h-4 w-4" /> },
  { id: 'production', label: 'Production', permModule: 'production', icon: <Factory className="h-4 w-4" /> },
  { id: 'projects', label: 'Projects', permModule: 'projects', icon: <FolderKanban className="h-4 w-4" /> },
  { id: 'finance', label: 'Finance', permModule: 'finance', icon: <IndianRupee className="h-4 w-4" /> },
  { id: 'hr', label: 'HR', permModule: 'hr', icon: <Users className="h-4 w-4" /> },
  { id: 'maintenance', label: 'Maintenance', permModule: 'maintenance', icon: <Wrench className="h-4 w-4" /> },
  { id: 'quality', label: 'Quality', permModule: 'quality', icon: <ShieldCheck className="h-4 w-4" /> },
  { id: 'service', label: 'Customer Service', permModule: 'service', icon: <Headphones className="h-4 w-4" /> },
  { id: 'reports', label: 'Reports', permModule: 'reports', icon: <BarChart3 className="h-4 w-4" /> },
  { id: 'ai', label: 'AI Assistant', permModule: 'ai', icon: <Sparkles className="h-4 w-4" /> },
  { id: 'settings', label: 'Settings', permModule: 'settings', icon: <Settings className="h-4 w-4" /> },
];

export function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [orgMeta, setOrgMeta] = useState<OrgMeta | null>(null);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [showNotifDrawer, setShowNotifDrawer] = useState(false);
  const [bootstrapping, setBootstrapping] = useState(true);

  const loadOrgAndNotifs = useCallback(async () => {
    const [org, notifs] = await Promise.all([
      api<OrgMeta>('/settings/org-meta'),
      api<{ notifications: any[] }>('/approvals/notifications').catch(() => ({ notifications: [] })),
    ]);
    setOrgMeta(org);
    setNotifications(notifs.notifications);
  }, []);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setBootstrapping(false);
      return;
    }
    api<{ user: AuthUser }>('/auth/me')
      .then((res) => {
        setUser(res.user);
        return loadOrgAndNotifs();
      })
      .catch(() => {
        setStoredToken('');
      })
      .finally(() => setBootstrapping(false));
  }, [loadOrgAndNotifs]);

  const handleLogin = (loggedUser: AuthUser) => {
    setUser(loggedUser);
    setActiveTab('dashboard');
    loadOrgAndNotifs().catch(() => {});
  };

  const handleLogout = async () => {
    try {
      await api('/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setStoredToken('');
    setUser(null);
  };

  if (bootstrapping) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-950 text-slate-300 text-sm">
        Initializing Omneity ERP — Powered by AI7 Control Intelligence...
      </div>
    );
  }

  if (!user) {
    return <LoginPage onLogin={handleLogin} />;
  }

  const visibleSidebar = SIDEBAR_ITEMS.filter((item) => can(user, item.permModule, 'view'));
  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const activeTitle =
    activeTab === 'approvals'
      ? 'Approval Workflows'
      : SIDEBAR_ITEMS.find((x) => x.id === activeTab)?.label || 'Dashboard';

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Mobile Sidebar Overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden" onClick={() => setMobileMenuOpen(false)} />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-slate-950 text-slate-200 flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <div>
            <div className="flex items-center gap-2">
              <div className="h-7 w-7 rounded-lg bg-sky-500 flex items-center justify-center text-slate-950 font-black text-sm">
                O
              </div>
              <span className="text-base font-bold tracking-tight text-white">Omneity ERP</span>
            </div>
            <p className="mt-1 text-[10px] font-medium uppercase tracking-widest text-sky-400">
              AI7 • Control Intelligence
            </p>
          </div>
          <button onClick={() => setMobileMenuOpen(false)} className="lg:hidden text-slate-400 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {visibleSidebar.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium transition ${
                  active ? 'bg-sky-600 text-white shadow-sm' : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}

          {can(user, 'approvals', 'view') && (
            <button
              onClick={() => {
                setActiveTab('approvals');
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium transition mt-2 border-t border-slate-800 pt-3 ${
                activeTab === 'approvals' ? 'bg-sky-600 text-white' : 'text-amber-300 hover:bg-slate-900'
              }`}
            >
              <ClipboardCheck className="h-4 w-4" />
              <span>Approvals Inbox</span>
            </button>
          )}
        </nav>

        <div className="border-t border-slate-800 p-4 text-xs">
          <div className="font-semibold text-white truncate">{user.fullName}</div>
          <div className="text-[11px] text-sky-400 truncate">{user.roleName}</div>
          <button
            onClick={handleLogout}
            className="mt-3 w-full flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" /> Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-slate-200 bg-white/95 backdrop-blur-xs px-4 lg:px-7 py-3">
          <div className="flex items-center gap-3">
            <button onClick={() => setMobileMenuOpen(true)} className="lg:hidden rounded-lg p-1.5 text-slate-600 hover:bg-slate-100">
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <h1 className="text-base lg:text-lg font-bold text-slate-900">{activeTitle}</h1>
              <p className="text-[11px] text-slate-500 hidden sm:block">
                {orgMeta?.company?.name || 'Omneity Group'} • Powered by AI7 Control Intelligence
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden sm:inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-800">
              Demo Data Workspace
            </span>

            <div className="relative">
              <button
                onClick={() => setShowNotifDrawer((s) => !s)}
                className="relative rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
                title="Notifications"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-rose-600 text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                )}
              </button>

              {showNotifDrawer && (
                <div className="absolute right-0 mt-2 w-80 rounded-xl border border-slate-200 bg-white shadow-xl z-50 p-3">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                    <span className="text-xs font-bold text-slate-900">Notifications</span>
                    <button
                      onClick={async () => {
                        await api('/approvals/notifications/read-all', { method: 'POST' });
                        loadOrgAndNotifs();
                      }}
                      className="text-[11px] font-semibold text-sky-600 hover:underline"
                    >
                      Mark all read
                    </button>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <p className="py-4 text-center text-xs text-slate-400">No notifications</p>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          onClick={() => {
                            if (n.link_module) setActiveTab(n.link_module);
                            setShowNotifDrawer(false);
                          }}
                          className={`py-2.5 cursor-pointer hover:bg-slate-50 px-1 rounded ${!n.is_read ? 'bg-sky-50/40' : ''}`}
                        >
                          <div className="text-xs font-semibold text-slate-900">{n.title}</div>
                          <div className="text-[11px] text-slate-600 mt-0.5">{n.message}</div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-7 max-w-[1600px] w-full mx-auto">
          {activeTab === 'dashboard' && <DashboardPage user={user} orgMeta={orgMeta} onNavigate={setActiveTab} />}
          {activeTab === 'crm' && <CrmPage user={user} orgMeta={orgMeta} />}
          {activeTab === 'purchase' && <PurchasePage user={user} />}
          {activeTab === 'inventory' && <InventoryPage user={user} />}
          {activeTab === 'production' && <ProductionPage user={user} />}
          {activeTab === 'projects' && <ProjectsPage user={user} orgMeta={orgMeta} />}
          {activeTab === 'finance' && <FinancePage user={user} orgMeta={orgMeta} />}
          {activeTab === 'hr' && <HrPage user={user} orgMeta={orgMeta} />}
          {activeTab === 'maintenance' && <MaintenancePage user={user} orgMeta={orgMeta} />}
          {activeTab === 'quality' && <QualityPage user={user} />}
          {activeTab === 'service' && <ServicePage user={user} />}
          {activeTab === 'reports' && <ReportsPage user={user} />}
          {activeTab === 'ai' && <AiAssistantPage />}
          {activeTab === 'approvals' && <ApprovalsPage user={user} />}
          {activeTab === 'settings' && <SettingsPage user={user} orgMeta={orgMeta} onRefreshOrg={loadOrgAndNotifs} />}
        </main>
      </div>
    </div>
  );
}

export default App;
