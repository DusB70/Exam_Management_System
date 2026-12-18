'use client';

import './dashboard.css';
import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuthStore } from '../../store/authStore';
import { apiClient } from '../../lib/api-client';
import { useToast } from '../../hooks/use-toast';
import { useConfirm } from '../../hooks/use-confirm';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import RouteGuard from '../../components/auth/route-guard';
import {
  LayoutDashboard,
  Users,
  BookOpen,
  GraduationCap,
  FileSpreadsheet,
  FileBarChart,
  LogOut,
  Menu,
  X,
  User as UserIcon,
  Database,
  Activity,
  ClipboardList,
  Calendar,
  Mail,
} from 'lucide-react';
import { UserRole } from '@ems/shared';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuthStore();
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const confirm = useConfirm();
  const [mobileOpen, setMobileOpen] = useState(false);

  // Queries for registration indicators (Students only)
  const isStudent = user?.role === UserRole.STUDENT;

  const { data: activePeriod } = useQuery({
    queryKey: ['active-period-nav'],
    queryFn: async () => {
      const response = await apiClient.get('/registrations/active-period');
      return response.data?.data;
    },
    enabled: isStudent,
    staleTime: 60000,
  });

  const { data: repeatEligibleData } = useQuery({
    queryKey: ['repeat-eligible-nav'],
    queryFn: async () => {
      const response = await apiClient.get('/registrations/repeat-eligible');
      return response.data?.data;
    },
    enabled: isStudent,
    staleTime: 60000,
  });

  const isCourseRegOpen = isStudent && Boolean(activePeriod);
  const isExamRegOpen =
    isStudent &&
    Boolean(
      repeatEligibleData?.activePeriod?.window_type === 'MEDICAL_REPEAT_REGISTRATION' &&
      repeatEligibleData?.eligibleCourses &&
      repeatEligibleData.eligibleCourses.length > 0,
    );

  const handleLogout = async () => {
    const confirmed = await confirm({
      title: 'Sign Out?',
      message: 'Are you sure you want to log out of your session?',
      confirmText: 'Sign Out',
      variant: 'warning',
    });
    if (!confirmed) return;

    try {
      await apiClient.post('/auth/logout');
    } catch {
      // Proceed with local logout even if API call fails (for safety)
    } finally {
      logout();
      toast.info('You have been signed out.');
      router.push('/login');
    }
  };

  // Define sidebar navigation items based on User roles
  const getNavItems = () => {
    const common = [{ name: 'Overview', href: '/dashboard', icon: LayoutDashboard }];

    if (!user) return common;

    switch (user.role) {
      case UserRole.ADMINISTRATOR:
        return [
          ...common,
          { name: 'User Management', href: '/users', icon: Users },
          { name: 'Student Directory', href: '/students', icon: GraduationCap },
          { name: 'Academic Structure', href: '/academic-structure', icon: GraduationCap },
          { name: 'Courses & Batches', href: '/courses', icon: BookOpen },
          { name: 'Registration', href: '/registration', icon: Calendar },
          { name: 'Exam Console', href: '/exams', icon: ClipboardList },
          { name: 'Marks Registry', href: '/marks', icon: FileSpreadsheet },
          { name: 'Student Requests', href: '/requests', icon: FileSpreadsheet },
          { name: 'Email Templates', href: '/email-templates', icon: Mail },
          { name: 'System Backup', href: '/backup', icon: Database },
          { name: 'System Logs', href: '/logs', icon: Activity },
        ];
      case UserRole.EXAM_DIVISION_STAFF:
        return [
          ...common,
          { name: 'User Management', href: '/users', icon: Users },
          { name: 'Student Directory', href: '/students', icon: GraduationCap },
          { name: 'Academic Structure', href: '/academic-structure', icon: GraduationCap },
          { name: 'Courses & Batches', href: '/courses', icon: BookOpen },
          { name: 'Registration', href: '/registration', icon: Calendar },
          { name: 'Exam Console', href: '/exams', icon: ClipboardList },
          { name: 'Marks Registry', href: '/marks', icon: FileSpreadsheet },
          { name: 'Student Requests', href: '/requests', icon: FileSpreadsheet },
          { name: 'Email Templates', href: '/email-templates', icon: Mail },
        ];
      case UserRole.LECTURER:
        return [
          ...common,
          ...(user.isHead ? [{ name: 'Courses & Batches', href: '/courses', icon: BookOpen }] : []),
          { name: 'Student Directory', href: '/students', icon: Users },
          { name: 'Marks Registry', href: '/marks', icon: FileSpreadsheet },
          { name: 'Reports Panel', href: '/reports', icon: FileBarChart },
        ];
      case UserRole.STUDENT:
        return [
          ...common,
          { name: 'Course Registration', href: '/registration', icon: BookOpen },
          { name: 'Exam Registration', href: '/exam-registration', icon: ClipboardList },
          { name: 'Exam Timetable', href: '/exams', icon: Calendar },
          { name: 'Academic Results', href: '/results', icon: FileBarChart },
          { name: 'Forms & Requests', href: '/requests', icon: FileSpreadsheet },
          { name: 'My Profile', href: '/profile', icon: UserIcon },
        ];
      default:
        return common;
    }
  };

  const navItems = getNavItems();

  return (
    <RouteGuard>
      <div className="ems-workspace min-h-screen flex text-foreground">
        {/* Desktop Sidebar */}
        <aside className="workspace-sidebar sticky top-0 h-screen hidden md:flex flex-col w-64 bg-card/30 border-r border-border/80 p-5 backdrop-blur-md shrink-0 z-30">
          <div className="flex items-center gap-3 px-2 mb-6 shrink-0">
            <Image
              src="/images/logo.webp"
              alt="FOT EMS"
              width={26}
              height={33}
              className="object-contain shrink-0"
            />
            <span className="font-bold text-lg tracking-tight truncate">FOT EMS</span>
          </div>

          <nav className="flex-1 min-h-0 overflow-y-auto space-y-1 pr-1 custom-scrollbar">
            {navItems.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  aria-current={active ? 'page' : undefined}
                  key={item.name}
                  href={item.href}
                  className={`flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-colors ${
                    active
                      ? 'bg-primary text-primary-foreground shadow-lg shadow-primary/15'
                      : 'text-muted-foreground hover:bg-secondary/40 hover:text-foreground'
                  }`}
                >
                  <item.icon className="h-4 w-4 shrink-0" />
                  <div className="flex items-center justify-between min-w-0 flex-1 gap-2">
                    <span className="truncate">{item.name}</span>
                    {item.name === 'Course Registration' && isCourseRegOpen && (
                      <span
                        className={`inline-block w-2 h-2 rounded-full animate-pulse shrink-0 ${
                          active ? 'bg-white' : 'bg-primary dark:bg-rose-400'
                        }`}
                        title="Course Registration Window is Open"
                      />
                    )}
                    {item.name === 'Exam Registration' && isExamRegOpen && (
                      <span
                        className={`inline-block w-2 h-2 rounded-full animate-pulse shrink-0 ${
                          active ? 'bg-white' : 'bg-primary dark:bg-rose-400'
                        }`}
                        title="Repeat / Medical Exam Window is Open"
                      />
                    )}
                  </div>
                </Link>
              );
            })}
          </nav>

          <div className="border-t border-border/80 pt-4 mt-auto shrink-0">
            <div className="flex items-center gap-3 px-2 mb-4">
              <div className="p-2 bg-secondary rounded-full shrink-0">
                <UserIcon className="h-4 w-4 text-muted-foreground" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold truncate leading-none mb-1">{user?.fullName}</p>
                <p className="text-xs text-muted-foreground truncate leading-none">{user?.role}</p>
              </div>
            </div>
            <button
              onClick={handleLogout}
              className="flex items-center gap-3 w-full px-4 py-3 text-sm font-medium text-destructive hover:bg-destructive/10 rounded-xl transition-colors"
            >
              <LogOut className="h-4 w-4 shrink-0" />
              Sign Out
            </button>
          </div>
        </aside>

        {/* Mobile Header / Navigation */}
        <div className="flex-1 flex flex-col min-w-0 overflow-x-hidden">
          <header className="flex items-center justify-between px-6 py-4 bg-card/20 border-b border-border/60 md:hidden">
            <div className="flex items-center gap-2.5">
              <Image
                src="/images/logo.webp"
                alt="FOT EMS"
                width={22}
                height={28}
                className="object-contain shrink-0"
              />
              <span className="font-bold text-lg">FOT EMS</span>
            </div>
            <button
              aria-label="Open navigation"
              onClick={() => setMobileOpen(true)}
              className="p-2 text-muted-foreground hover:text-foreground"
            >
              <Menu className="h-6 w-6" />
            </button>
          </header>

          {/* Main Area */}
          <main
            data-section={pathname === '/dashboard' ? 'overview' : 'detail'}
            className="workspace-main flex-1 p-4 md:p-7 relative overflow-y-auto max-w-7xl w-full mx-auto"
          >
            {children}
          </main>
        </div>

        {/* Mobile Drawer Backdrop */}
        {mobileOpen && (
          <div
            className="fixed inset-0 bg-background/80 backdrop-blur-sm z-40 md:hidden"
            onClick={() => setMobileOpen(false)}
          />
        )}

        {/* Mobile Drawer Menu */}
        <aside
          className={`fixed top-0 bottom-0 left-0 z-50 w-64 bg-card border-r border-border p-5 flex flex-col transition-transform duration-300 md:hidden ${
            mobileOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <div className="flex items-center justify-between mb-6 shrink-0">
            <div className="flex items-center gap-2.5">
              <Image
                src="/images/logo.webp"
                alt="FOT EMS"
                width={22}
                height={28}
                className="object-contain shrink-0"
              />
              <span className="font-bold text-lg">FOT EMS</span>
            </div>
            <button
              aria-label="Close navigation"
              onClick={() => setMobileOpen(false)}
              className="p-1 text-muted-foreground hover:text-foreground"
            >
              <X className="h-6 w-6" />
            </button>
          </div>

          <nav
            className="flex-1 min-h-0 overflow-y-auto space-y-1 pr-1 custom-scrollbar"
            onClick={() => setMobileOpen(false)}
          >
            {navItems.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  aria-current={active ? 'page' : undefined}
                  key={item.name}
                  href={item.href}
                  className={`flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-colors ${
                    active
                      ? 'bg-primary text-primary-foreground shadow-lg'
                      : 'text-muted-foreground hover:bg-secondary/40 hover:text-foreground'
                  }`}
                >
                  <item.icon className="h-4 w-4 shrink-0" />
                  <div className="flex items-center justify-between min-w-0 flex-1 gap-2">
                    <span className="truncate">{item.name}</span>
                    {item.name === 'Course Registration' && isCourseRegOpen && (
                      <span
                        className={`inline-block w-2 h-2 rounded-full animate-pulse shrink-0 ${
                          active ? 'bg-white' : 'bg-primary dark:bg-rose-400'
                        }`}
                        title="Course Registration Window is Open"
                      />
                    )}
                    {item.name === 'Exam Registration' && isExamRegOpen && (
                      <span
                        className={`inline-block w-2 h-2 rounded-full animate-pulse shrink-0 ${
                          active ? 'bg-white' : 'bg-primary dark:bg-rose-400'
                        }`}
                        title="Repeat / Medical Exam Window is Open"
                      />
                    )}
                  </div>
                </Link>
              );
            })}
          </nav>

          <div className="border-t border-border pt-4 mt-auto shrink-0">
            <div className="flex items-center gap-3 px-2 mb-4">
              <div className="p-2 bg-secondary rounded-full shrink-0">
                <UserIcon className="h-4 w-4 text-muted-foreground" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold truncate leading-none mb-1">{user?.fullName}</p>
                <p className="text-xs text-muted-foreground truncate leading-none">{user?.role}</p>
              </div>
            </div>
            <button
              onClick={handleLogout}
              className="flex items-center gap-3 w-full px-4 py-3 text-sm font-medium text-destructive hover:bg-destructive/10 rounded-xl transition-colors"
            >
              <LogOut className="h-4 w-4 shrink-0" />
              Sign Out
            </button>
          </div>
        </aside>
      </div>
    </RouteGuard>
  );
}
