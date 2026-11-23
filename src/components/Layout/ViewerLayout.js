import React, { useState, useEffect } from 'react';
import { Link, Outlet } from 'react-router-dom';
import { Home, LogOut, FolderKanban, Users, ChevronLeft, ChevronRight, Menu, X } from 'lucide-react';
import NotificationBanner from '../NotificationBanner';
import SubscriptionBanner from '../SubscriptionBanner';
import { getSidebarUserDisplay } from '../../utils/authUtils';

function ViewerLayout({ onLogout, userEmail, userName, activeMenuItem, customerName, headerTitle, systemNotifications, subscriptionStatus, subscriptionEndDate }) {
  const roleLabel = 'Viewer';
  const userDisplay = getSidebarUserDisplay({
    userEmail,
    userName,
    roleLabel,
    fallbackInitials: 'VW',
  });
  const orgAndRoleSubtitle = customerName
    ? `${customerName} · ${roleLabel}`
    : roleLabel;
  const isDashboard = activeMenuItem === 'end-user-dashboard';
  const isGracePeriod = subscriptionStatus === 'grace';
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(() => {
    try {
      return localStorage.getItem('sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('sidebar_collapsed', String(isCollapsed));
    } catch {}
    const timer = setTimeout(() => {
      window.dispatchEvent(new Event('resize'));
    }, 320);
    return () => clearTimeout(timer);
  }, [isCollapsed]);

  const renderNavLinks = (collapsed = false, onNavigate = null) => (
    <>
      <Link
        to="/end-user/dashboard"
        onClick={onNavigate}
        title={collapsed ? "Dashboard" : ""}
        className={`flex items-center px-3 py-2.5 rounded-lg transition-all duration-200 text-sm ${activeMenuItem === 'end-user-dashboard' ? 'font-semibold' : 'text-slate-300 hover:text-white hover:bg-white/[0.07]'}`}
        style={activeMenuItem === 'end-user-dashboard' ? { backgroundColor: 'rgba(96,165,250,0.15)', color: '#60a5fa' } : undefined}
      >
        <Home className="h-5 w-5 flex-shrink-0" />
        {!collapsed && <span className="ml-3">Dashboard</span>}
      </Link>
      <Link
        to="/end-user/lg-records"
        onClick={onNavigate}
        title={collapsed ? "Manage LG Records" : ""}
        className={`flex items-center px-3 py-2.5 rounded-lg transition-all duration-200 text-sm ${activeMenuItem === 'end-user-manage-lg-records' ? 'font-semibold' : 'text-slate-300 hover:text-white hover:bg-white/[0.07]'}`}
        style={activeMenuItem === 'end-user-manage-lg-records' ? { backgroundColor: 'rgba(96,165,250,0.15)', color: '#60a5fa' } : undefined}
      >
        <FolderKanban className="h-5 w-5 flex-shrink-0" />
        {!collapsed && <span className="ml-3">Manage LG Records</span>}
      </Link>
      <Link
        to="/end-user/internal-owners"
        onClick={onNavigate}
        title={collapsed ? "Manage Internal Data" : ""}
        className={`flex items-center px-3 py-2.5 rounded-lg transition-all duration-200 text-sm ${activeMenuItem === 'end-user-internal-owners' ? 'font-semibold' : 'text-slate-300 hover:text-white hover:bg-white/[0.07]'}`}
        style={activeMenuItem === 'end-user-internal-owners' ? { backgroundColor: 'rgba(96,165,250,0.15)', color: '#60a5fa' } : undefined}
      >
        <Users className="h-5 w-5 flex-shrink-0" />
        {!collapsed && <span className="ml-3">Manage Internal Data</span>}
      </Link>
    </>
  );

  return (
    <div className="relative flex flex-col md:flex-row h-screen-safe bg-[#f8fafc] overflow-hidden" style={{ fontFamily: "'Inter', 'Segoe UI', sans-serif" }}>
      {/* MOBILE TOPBAR */}
      <header className="md:hidden flex items-center justify-between px-4 py-3 bg-[#1e2a4a] text-white border-b border-white/10 relative z-20 flex-shrink-0 shadow-md">
        <div className="flex items-center space-x-3">
          <button
            onClick={() => setIsMobileMenuOpen(true)}
            className="p-1.5 rounded-lg hover:bg-white/10 text-slate-200 transition-colors focus:outline-none"
            aria-label="Open Menu"
          >
            <Menu className="w-6 h-6 text-blue-300" />
          </button>
          <Link to="/end-user/dashboard" className="flex items-center space-x-2">
            <img src="/Grow logo Leaf Only NoBG.svg" alt="Logo" className="w-7 h-auto" />
            <span className="font-bold text-base tracking-tight text-white">Grow <span className="text-blue-400 text-xs font-normal">Treasury</span></span>
          </Link>
        </div>
        <span
          title={userDisplay.tooltip}
          className="inline-flex items-center justify-center h-7 w-7 rounded-full text-white text-[10px] font-bold bg-blue-600"
        >
          {userDisplay.initials}
        </span>
      </header>

      {/* MOBILE DRAWER */}
      {isMobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={() => setIsMobileMenuOpen(false)} />
          <aside className="relative flex flex-col w-72 max-w-[82vw] h-full z-10 shadow-2xl" style={{ backgroundColor: '#1e2a4a' }}>
            <div className="px-4 py-4 flex items-center justify-between border-b border-white/10">
              <div className="flex items-center space-x-2.5">
                <img src="/Grow logo Leaf Only NoBG.svg" alt="Logo" className="w-8 h-auto" />
                <div>
                  <span className="text-base font-bold text-white tracking-tight">Grow</span>
                  <span className="text-xs font-medium ml-1.5 text-blue-400">Treasury</span>
                </div>
              </div>
              <button onClick={() => setIsMobileMenuOpen(false)} className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10">
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-grow p-3 space-y-1 overflow-y-auto dark-sidebar-nav">
              {renderNavLinks(false, () => setIsMobileMenuOpen(false))}
            </nav>
            <div className="p-4 flex-shrink-0 border-t border-white/10">
              <div className="flex items-center mb-3">
                <span className="inline-flex items-center justify-center h-8 w-8 rounded-full text-white text-xs font-bold flex-shrink-0 bg-blue-600">
                  {userDisplay.initials}
                </span>
                <div className="ml-2.5 overflow-hidden flex-1 min-w-0">
                  <p className="text-xs font-semibold text-white truncate">{userDisplay.primaryLabel}</p>
                  <p className="text-[10px] text-slate-400 truncate">{orgAndRoleSubtitle}</p>
                </div>
              </div>
              <button
                onClick={onLogout}
                className="w-full flex items-center justify-center p-2 rounded-lg text-red-400 hover:bg-white/10 transition-colors"
              >
                <LogOut className="h-5 w-5 flex-shrink-0" />
                <span className="ml-2 text-sm font-medium">Sign Out</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* SIDEBAR — Dark Navy (Desktop) */}
      <aside
        className={`${isCollapsed ? 'w-20' : 'w-72'
          } hidden md:flex flex-col flex-shrink-0 transition-all duration-300 ease-in-out relative z-10`}
        style={{ backgroundColor: '#1e2a4a', borderRight: '1px solid rgba(255,255,255,0.08)' }}
      >
        {/* Decorative circles */}
        <div className="absolute top-0 right-0 w-48 h-48 rounded-full opacity-[0.04] bg-white -mr-24 -mt-24 pointer-events-none" />
        <div className="absolute bottom-0 left-0 w-32 h-32 rounded-full opacity-[0.03] bg-blue-400 -ml-16 -mb-16 pointer-events-none" />

        <button
          onClick={() => setIsCollapsed(!isCollapsed)}
          className="absolute -right-4 top-12 rounded-full p-2 shadow-md z-50 transition-colors border"
          style={{ backgroundColor: '#1e2a4a', borderColor: 'rgba(255,255,255,0.15)', color: '#93bbfc' }}
          onMouseEnter={e => { e.currentTarget.style.color = '#60a5fa'; e.currentTarget.style.borderColor = '#60a5fa'; }}
          onMouseLeave={e => { e.currentTarget.style.color = '#93bbfc'; e.currentTarget.style.borderColor = 'rgba(255,255,255,0.15)'; }}
        >
          {isCollapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
        </button>

        {/* Logo area */}
        <div className="py-5 px-4 flex-shrink-0 flex flex-col items-center" style={{ borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
          <img src="/Grow logo Leaf Only NoBG.svg" alt="Logo" style={{ width: isCollapsed ? '36px' : '120px', height: 'auto', transition: 'width 0.3s ease' }} />
          {!isCollapsed && (
            <div className="mt-2 text-center">
              <span className="text-xl font-bold text-white tracking-tight">Grow</span>
              <span className="text-sm font-medium ml-1.5" style={{ color: '#60a5fa' }}>Treasury</span>
            </div>
          )}
        </div>

        {/* Navigation */}
        <nav className="flex-grow p-3 space-y-1 overflow-y-auto relative z-10 dark-sidebar-nav">
          {renderNavLinks(isCollapsed)}
        </nav>

        {/* User info & Logout */}
        <div className="p-4 flex-shrink-0 relative z-10" style={{ borderTop: '1px solid rgba(255,255,255,0.08)' }}>
          <div
            className={`flex items-center mb-4 ${isCollapsed ? 'justify-center' : 'ml-1'}`}
            title={userDisplay.tooltip}
          >
            <span className="inline-flex items-center justify-center h-8 w-8 rounded-full text-white text-xs font-bold flex-shrink-0"
              style={{ backgroundColor: '#2563eb' }}>
              {userDisplay.initials}
            </span>
            {!isCollapsed && (
              <div className="ml-2.5 overflow-hidden flex-1 min-w-0">
                <p className="text-xs font-semibold text-white truncate">{userDisplay.primaryLabel}</p>
                <p className="text-[10px] truncate" style={{ color: '#94a3b8' }}>{orgAndRoleSubtitle}</p>
              </div>
            )}
          </div>
          <button
            onClick={onLogout}
            title={isCollapsed ? "Sign Out" : ""}
            className="w-full flex items-center justify-center p-2 rounded-lg transition-colors duration-200"
            style={{ color: '#f87171' }}
            onMouseEnter={e => e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.07)'}
            onMouseLeave={e => e.currentTarget.style.backgroundColor = 'transparent'}
          >
            <LogOut className="h-5 w-5 flex-shrink-0" />
            {!isCollapsed && <span className="ml-2 text-sm font-medium">Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* MAIN CONTENT AREA */}
      <main className="flex-1 pb-12 overflow-y-auto overflow-x-hidden relative z-10 flex flex-col min-w-0">
        {isGracePeriod && (
          <div className="sticky top-0 z-20">
            <SubscriptionBanner subscriptionEndDate={subscriptionEndDate} />
          </div>
        )}

        <div className="p-3.5 sm:p-4 md:p-5 flex-1 min-w-0">
          {isDashboard && (
            <div className="mb-4">
              <NotificationBanner notifications={systemNotifications} />
            </div>
          )}
          <div className="w-full min-w-0">
            <Outlet />
          </div>
        </div>
      </main>

      <style dangerouslySetInnerHTML={{
        __html: `
        @keyframes float { 0%, 100% { transform: translateY(0) scale(1); } 50% { transform: translateY(-40px) scale(1.05); } }
        @keyframes float-delayed { 0%, 100% { transform: translateY(0) scale(1.05); } 50% { transform: translateY(40px) scale(1); } }
        .animate-float { animation: float 10s ease-in-out infinite; }
        .animate-float-delayed { animation: float-delayed 12s ease-in-out infinite; }
        /* Dark sidebar scrollbar */
        .dark-sidebar-nav::-webkit-scrollbar { width: 6px; }
        .dark-sidebar-nav::-webkit-scrollbar-track { background: rgba(255,255,255,0.05); border-radius: 6px; }
        .dark-sidebar-nav::-webkit-scrollbar-thumb { background: rgba(148,163,184,0.45); border-radius: 6px; }
        .dark-sidebar-nav::-webkit-scrollbar-thumb:hover { background: rgba(148,163,184,0.65); }
      `}} />
    </div>
  );
}

export default ViewerLayout;