"use client";

/**
 * App shell navigation - one component, three portals (agreed Nov 2026):
 *
 *   Student      left sidebar on desktop, bottom bar (max 5) on phones
 *   Facilitator  left sidebar on desktop, drawer on phones
 *   Admin        left sidebar on desktop, drawer on phones
 *
 * Each role sees only its own destinations, and only pages that exist:
 * Play joins the student menu when it ships.
 *
 * The sidebar is fixed; page content is pushed right by body classes
 * (has-sidebar / sidebar-collapsed / has-bottom-nav, see globals.css) so
 * existing pages need no wrapper. Collapsed state is remembered per device.
 */
import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import Logo, { BrandSymbol } from "@/components/brand/Logo";
import XpChip from "@/components/xp/XpChip";
import { useStudentView, setStudentView } from "@/lib/studentView";
import { GradePicker } from "@/components/studentView/StudentViewSwitch";
import {
  Home, BookOpen, BarChart3, Settings, LogOut, Sparkles, Heart,
  GraduationCap, Layers, Video, Menu, X, ClipboardCheck, Library,
  CalendarDays, FileText, NotebookPen, LayoutDashboard, Eye, ArrowLeftRight, Tag, Shapes,
  FileQuestion, ListChecks, ScrollText, BookText, Network, Upload,
  Quote, PanelLeftClose, PanelLeftOpen, UserCircle,
  UserCog, PlayCircle, Gamepad2, Files, Code2, LayoutGrid, CreditCard, ChevronUp, Mail, Gift,
} from "lucide-react";

const ADMIN_ROLES = ["admin", "superadmin"];

function portalFor(user, studentView, pathname = "") {
  if (!user) return null;
  if (user.is_staff || user.is_superuser || ADMIN_ROLES.includes(user.role)) return "admin";
  if (user.role === "teacher") {
    return studentView && !pathname.startsWith("/facilitator") ? "student" : "facilitator";
  }
  return "student";
}

const NAV = {
  student: {
    home: "/dashboard",
    groups: [
      { items: [
        { href: "/dashboard", label: "Home", icon: Home, mobile: true },
        { href: "/explore", label: "Learn", icon: BookOpen, mobile: true, match: ["/explore", "/attempts"] },
        { href: "/tutor", label: "Tutor", icon: GraduationCap, mobile: true },
        { href: "/play", label: "StadiPlay", icon: Gamepad2, mobile: true, match: ["/play", "/trivia"] },
      ]},
      { title: "Practise", items: [
        { href: "/flashcards", label: "Flash cards", icon: Layers },
        { href: "/code", label: "Code", icon: Code2 },
        { href: "/progress", label: "My progress", icon: BarChart3 },
      ]},
      { title: "Read and watch", items: [
        { href: "/library", label: "PDF library", icon: FileText },
        { href: "/books", label: "Books", icon: BookText },
        { href: "/videos", label: "Videos", icon: PlayCircle },
      ]},
      { title: "Grow", items: [
        { href: "/live", label: "Live lessons", icon: Video },
        { href: "/life-skills", label: "Life skills", icon: Heart },
        { href: "/refer", label: "Refer a friend", icon: Gift },
      ]},
    ],
  },
  facilitator: {
    home: "/facilitator",
    groups: [
      { title: "Studio", items: [
        { href: "/facilitator", label: "Studio home", icon: LayoutDashboard, exact: true },
        { href: "/facilitator/assessments", label: "Assessments", icon: ClipboardCheck },
        { href: "/facilitator/library", label: "My library", icon: Library },
        { href: "/facilitator/revision-notes", label: "Revision notes", icon: BookOpen },
        { href: "/facilitator/schemes", label: "Schemes of work", icon: CalendarDays },
        { href: "/facilitator/plans", label: "Lesson plans", icon: FileText },
        { href: "/facilitator/records", label: "Records of work", icon: NotebookPen },
      ]},
      { title: "Learners", items: [
        { href: "/facilitator/student-view", label: "Student view", icon: Eye },
      ]},
    ],
  },
  admin: {
    home: "/admin",
    groups: [
      { items: [
        { href: "/admin", label: "Overview", icon: LayoutDashboard, exact: true },
        { href: "/admin/analytics", label: "Analytics", icon: BarChart3 },
        { href: "/admin/accounts", label: "Accounts", icon: UserCog },
        { href: "/admin/email", label: "Email", icon: Mail },
        { href: "/admin/parent-reports", label: "Parent reports", icon: Mail },
        { href: "/admin/prices", label: "Prices", icon: Tag },
        { href: "/admin/referrals", label: "Refer a friend", icon: Gift },
      ]},
      { title: "Question bank", items: [
        { href: "/admin/questions", label: "Questions", icon: FileQuestion },
        { href: "/admin/quizzes", label: "Quizzes", icon: ListChecks },
        { href: "/admin/exams", label: "Exams", icon: ScrollText },
        { href: "/admin/passages", label: "Passages", icon: BookText },
        { href: "/admin/bulk-upload", label: "Bulk upload", icon: Upload },
      ]},
      { title: "Content", items: [
        { href: "/admin/library", label: "Library", icon: Library },
        { href: "/admin/papers", label: "Sample papers", icon: Files },
        { href: "/admin/play", label: "StadiPlay", icon: Gamepad2 },
        { href: "/admin/coding", label: "Coding", icon: Code2 },
      ]},
      { title: "Platform", items: [
        { href: "/admin/learning-areas", label: "Learning areas", icon: Shapes },
        { href: "/admin/topics", label: "Curriculum", icon: Network },
        { href: "/admin/motivational", label: "Motivational", icon: Quote },
      ]},
    ],
  },
};

// Pages with their own full-screen chrome: public pages, auth, onboarding
// and the quiz player (a focused, distraction-free screen).
function isChromeless(pathname) {
  return (
    pathname === "/" ||
    ["/login", "/register", "/forgot-password", "/reset-password", "/verify-email", "/parent-reports", "/welcome", "/account-status",
     "/terms", "/privacy", "/refunds"]
      .some((p) => pathname === p || pathname.startsWith(p + "/")) ||
    pathname.startsWith("/auth/") ||
    pathname.startsWith("/quizzes/") ||
    pathname.startsWith("/student/quiz/") ||
    pathname === "/code/lesson" || pathname === "/code/certificate" || pathname === "/code/p"
  );
}

function isActive(item, pathname) {
  if (!item.href) return false;
  const base = item.href.split("?")[0];
  if (item.exact) return pathname === base;
  const roots = [base, ...(item.match || [])];
  return roots.some((r) => pathname === r || pathname.startsWith(r + "/"));
}

export default function Navbar() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname() || "/";
  // Safe to read on first render: the shell renders nothing until the
  // signed-in user has loaded on the client, so there is no server markup
  // for this to disagree with.
  const [collapsed, setCollapsed] = useState(() => {
    try { return typeof window !== "undefined" && localStorage.getItem("sidebarCollapsed") === "1"; }
    catch { return false; }
  });
  const [drawer, setDrawer] = useState(false);
  const [picking, setPicking] = useState(false);
  const studentView = useStudentView();

  const portal = portalFor(user, studentView, pathname);
  const teacherAsStudent = user?.role === "teacher" && portal === "student";
  const hide = !portal || isChromeless(pathname);
  const nav = portal ? NAV[portal] : null;

  // Push page content clear of the fixed chrome.
  useEffect(() => {
    const b = document.body.classList;
    if (hide) return;
    b.add("has-sidebar");
    if (portal === "student") b.add("has-bottom-nav");
    else b.add("has-top-bar");
    return () => b.remove("has-sidebar", "has-bottom-nav", "has-top-bar", "sidebar-collapsed");
  }, [hide, portal]);

  useEffect(() => {
    document.body.classList.toggle("sidebar-collapsed", collapsed && !hide);
  }, [collapsed, hide]);

  if (hide) return null;

  const toggleCollapsed = () => {
    const next = !collapsed;
    setCollapsed(next);
    try { localStorage.setItem("sidebarCollapsed", next ? "1" : "0"); } catch {}
  };

  const handleLogout = () => {
    logout();
    router.push("/login");
  };

  const roleLabel =
    portal === "admin" ? "Administrator"
    : portal === "facilitator" ? "Facilitator"
    : teacherAsStudent ? `Student view${user.grade ? ` · Grade ${user.grade}` : ""}`
    : user.grade ? `Grade ${user.grade}` : "Student";
  const initial = (user.first_name || user.username || "?").charAt(0).toUpperCase();
  // Plans are for learners; facilitator tools need no subscription.
  const showUpgrade = portal === "student" && !user.has_subscription;

  const allItems = nav.groups.flatMap((g) => g.items);
  const footerProps = { pathname, showUpgrade, onLogout: handleLogout, user, initial, roleLabel };
  const mobileItems = allItems.filter((i) => i.mobile).slice(0, 4);
  const moreActive = portal === "student" && allItems.some((i) => !mobileItems.includes(i) && isActive(i, pathname));
  const backToTeacher = () => { setStudentView(false); router.push("/facilitator"); };
  const menuProps = { user, initial, roleLabel, showUpgrade, onLogout: handleLogout, student: portal === "student",
    teacher: user.role === "teacher", teacherAsStudent, onStudentView: () => setPicking(true), onTeacher: backToTeacher };

  return (
    <>
      {/* ── Desktop sidebar ── */}
      <aside className="ss-sidebar hidden lg:flex" data-collapsed={collapsed || undefined}>
        <div className={`flex items-center h-16 px-4 ${collapsed ? "justify-center" : "justify-between"}`}>
          <Link href={nav.home} aria-label="StadiSpace home">
            {collapsed ? <BrandSymbol size={30} /> : <Logo size={21} />}
          </Link>
          {!collapsed && (
            <button type="button" onClick={toggleCollapsed} className="ss-icon-btn" aria-label="Collapse sidebar">
              <PanelLeftClose className="w-4 h-4" />
            </button>
          )}
        </div>
        {collapsed && (
          <button type="button" onClick={toggleCollapsed} className="ss-icon-btn mx-auto mb-2" aria-label="Expand sidebar">
            <PanelLeftOpen className="w-4 h-4" />
          </button>
        )}
        {teacherAsStudent && (
          <div className={collapsed ? "px-2 mb-2" : "px-3 mb-2"}>
            <button type="button" onClick={backToTeacher} className="ss-student-view w-full"
              title={collapsed ? "Back to teacher portal" : undefined}>
              <ArrowLeftRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              {!collapsed && (
                <span className="min-w-0 text-left">
                  <span className="block text-[11px] font-semibold uppercase tracking-wide opacity-80">
                    Student view{user.grade ? ` · Grade ${user.grade}` : ""}
                  </span>
                  <span className="block text-sm font-semibold">Back to teacher portal</span>
                </span>
              )}
            </button>
          </div>
        )}
        <NavGroups nav={nav} pathname={pathname} compact={collapsed} />
        <div className="px-3 pb-3 pt-2 ss-footer">
          {showUpgrade && !collapsed && (
            <Link href="/subscribe" className="ss-upgrade mb-2">
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              <span>Upgrade to Premium</span>
            </Link>
          )}
          {portal === "student" && !collapsed && <div className="mb-2"><XpChip /></div>}
          <ProfileMenu {...menuProps} placement="up" compact={collapsed} />
        </div>
      </aside>

      {/* ── Phone/tablet top bar ── */}
      <header className="ss-topbar lg:hidden">
        {portal !== "student" && (
          <button type="button" onClick={() => setDrawer(true)} className="ss-icon-btn" aria-label="Open menu">
            <Menu className="w-5 h-5" />
          </button>
        )}
        <Link href={nav.home} aria-label="StadiSpace home">
          <Logo size={20} />
        </Link>
        <div className="ml-auto flex items-center gap-2">
          {teacherAsStudent && (
            <button type="button" onClick={backToTeacher} className="ss-student-view-chip" aria-label="Back to teacher portal">
              <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden="true" /> Teacher
            </button>
          )}
          {showUpgrade && (
            <Link href="/subscribe" className="ss-upgrade-chip">
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" /> Upgrade
            </Link>
          )}
          {portal === "student" && <XpChip />}
          <ProfileMenu {...menuProps} placement="down" compact />
        </div>
      </header>

      {/* ── Student bottom bar (phones/tablets) ── */}
      {portal === "student" && (
        <nav aria-label="Main" className="ss-bottombar lg:hidden">
          {mobileItems.map((item) => {
            const Icon = item.icon;
            const active = isActive(item, pathname);
            return (
              <Link key={item.href} href={item.href} className="ss-tab" data-active={active || undefined}
                aria-current={active ? "page" : undefined}>
                <Icon className="w-5 h-5" aria-hidden="true" />
                <span>{item.label === "My progress" ? "Progress" : item.label}</span>
              </Link>
            );
          })}
          <button type="button" onClick={() => setDrawer(true)} className="ss-tab"
            data-active={drawer || moreActive || undefined} aria-label="More features">
            <LayoutGrid className="w-5 h-5" aria-hidden="true" />
            <span>More</span>
          </button>
        </nav>
      )}

      {picking && <GradePicker user={user} onClose={() => setPicking(false)} />}

      {/* ── Drawer: full menu for facilitator/admin, "Me" sheet for students ── */}
      {drawer && (
        <div className="lg:hidden fixed inset-0 z-[70]" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" className="absolute inset-0 w-full h-full ss-scrim" aria-label="Close menu"
            onClick={() => setDrawer(false)} />
          <div className={portal === "student" ? "ss-sheet ss-sheet-glass" : "ss-drawer"}>
            <div className="flex items-center justify-between h-14 px-4">
              <Logo size={19} />
              <button type="button" onClick={() => setDrawer(false)} className="ss-icon-btn" aria-label="Close menu">
                <X className="w-5 h-5" />
              </button>
            </div>
            {portal === "student" ? (
              <FeatureGrid groups={nav.groups.filter((g) => g.title)} pathname={pathname}
                onNavigate={() => setDrawer(false)} />
            ) : (
              <>
                <NavGroups nav={nav} pathname={pathname} onNavigate={() => setDrawer(false)} />
                <ShellFooter {...footerProps} onNavigate={() => setDrawer(false)} />
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}

/* ── one nav row, shared by sidebar and drawer ── */
function NavRow({ item, pathname, compact, onNavigate }) {
  const Icon = item.icon;
  const active = isActive(item, pathname);
  const body = (
    <span
      className="ss-nav-row"
      data-active={active || undefined}
      data-soon={item.soon || undefined}
      title={compact ? item.label : undefined}
    >
      <Icon className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
      {!compact && <span className="truncate">{item.label}</span>}
      {!compact && item.soon && <span className="ss-soon">Soon</span>}
    </span>
  );
  if (item.soon) return <div aria-disabled="true">{body}</div>;
  return (
    <Link href={item.href} onClick={onNavigate} aria-current={active ? "page" : undefined}>
      {body}
    </Link>
  );
}

function NavGroups({ nav, pathname, compact, onNavigate }) {
  return (
    <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 py-2">
      {nav.groups.map((g, gi) => (
        <div key={gi} className={gi ? (compact ? "mt-2 pt-2 ss-group-line" : "mt-3") : ""}>
          {g.title && !compact && <p className="ss-nav-title">{g.title}</p>}
          <div className="flex flex-col gap-0.5">
            {g.items.map((item) => (
              <NavRow key={item.label} item={item} pathname={pathname} compact={compact} onNavigate={onNavigate} />
            ))}
          </div>
        </div>
      ))}
    </nav>
  );
}

function ShellFooter({ pathname, showUpgrade, onLogout, user, initial, roleLabel, compact, onNavigate }) {
  return (
    <div className="px-3 pb-4 pt-3 ss-footer">
      {showUpgrade && !compact && (
        <Link href="/subscribe" onClick={onNavigate} className="ss-upgrade">
          <Sparkles className="w-4 h-4" aria-hidden="true" />
          <span>Upgrade to Premium</span>
        </Link>
      )}
      <NavRow item={{ href: "/settings", label: "Settings", icon: Settings }} pathname={pathname}
        compact={compact} onNavigate={onNavigate} />
      <button type="button" onClick={onLogout} className="w-full text-left">
        <span className="ss-nav-row" title={compact ? "Log out" : undefined}>
          <LogOut className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
          {!compact && <span>Log out</span>}
        </span>
      </button>
      <div className={`ss-user mt-3 ${compact ? "justify-center" : ""}`}>
        <span className="ss-avatar" aria-hidden="true">{initial}</span>
        {!compact && (
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold" style={{ color: "var(--text)" }}>
              {user.first_name || user.username}
            </span>
            <span className="block text-xs" style={{ color: "var(--text-muted)" }}>
              {roleLabel}{user.has_subscription ? " · Premium" : ""}
            </span>
          </span>
        )}
      </div>
    </div>
  );
}

/* ── the "More" sheet on phones: every feature as a tile, nothing to scroll ── */
export function FeatureGrid({ groups, pathname, onNavigate }) {
  return (
    <nav aria-label="All features" className="px-4 pb-5">
      {groups.map((g) => (
        <section key={g.title} className="mt-3 first:mt-0">
          <p className="ss-nav-title !px-1">{g.title}</p>
          <div className="grid grid-cols-3 gap-2">
            {g.items.map((item) => {
              const Icon = item.icon;
              const active = isActive(item, pathname || "");
              return (
                <Link key={item.href} href={item.href} onClick={onNavigate} className="ss-tile"
                  data-active={active || undefined} aria-current={active ? "page" : undefined}>
                  <Icon className="w-6 h-6" aria-hidden="true" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        </section>
      ))}
    </nav>
  );
}

export const STUDENT_FEATURES = NAV.student.groups.filter((g) => g.title);

/* ── the avatar: profile, plan, settings and log out live here ── */
function ProfileMenu({ user, initial, roleLabel, showUpgrade, onLogout, student, placement, compact,
  teacher, teacherAsStudent, onStudentView, onTeacher }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const plan = `${roleLabel}${user.has_subscription ? " · Premium" : ""}`;
  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu"
        aria-label="Your profile" className={compact ? "ss-avatar" : "ss-user-btn"}>
        {compact ? initial : (
          <>
            <span className="ss-avatar" aria-hidden="true">{initial}</span>
            <span className="min-w-0 flex-1 text-left">
              <span className="block truncate text-sm font-semibold" style={{ color: "var(--text)" }}>
                {user.first_name || user.username}
              </span>
              <span className="block text-xs" style={{ color: "var(--text-muted)" }}>{plan}</span>
            </span>
            <ChevronUp className="w-4 h-4 shrink-0" style={{ color: "var(--text-muted)" }} aria-hidden="true" />
          </>
        )}
      </button>
      {open && (
        <>
          <button type="button" aria-label="Close" className="fixed inset-0 z-[80] cursor-default" onClick={close} />
          <div role="menu" className={`ss-menu ${placement === "up" ? "bottom-full mb-2 left-0" : "top-full mt-2 right-0"}`}>
            <div className="px-3 py-2.5 ss-menu-head">
              <p className="truncate text-sm font-semibold" style={{ color: "var(--text)" }}>{user.first_name || user.username}</p>
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>{plan}</p>
            </div>
            <MenuLink href="/profile" icon={UserCircle} label="Profile" onClick={close} />
            {student && (
              <MenuLink href="/subscribe" icon={showUpgrade ? Sparkles : CreditCard}
                label={showUpgrade ? "Upgrade to Premium" : "Subscription"} onClick={close} />
            )}
            {teacher && (
              <button type="button" role="menuitem" className="ss-menu-row"
                onClick={() => { close(); if (teacherAsStudent) onTeacher(); else onStudentView(); }}>
                {teacherAsStudent
                  ? <><ArrowLeftRight className="w-4 h-4" aria-hidden="true" /> Back to teacher portal</>
                  : <><Eye className="w-4 h-4" aria-hidden="true" /> Switch to student view</>}
              </button>
            )}
            <MenuLink href="/settings" icon={Settings} label="Settings" onClick={close} />
            <button type="button" role="menuitem" onClick={() => { close(); onLogout(); }} className="ss-menu-row">
              <LogOut className="w-4 h-4" aria-hidden="true" /> Log out
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function MenuLink({ href, icon: Icon, label, onClick }) {
  return (
    <Link href={href} role="menuitem" onClick={onClick} className="ss-menu-row">
      <Icon className="w-4 h-4" aria-hidden="true" /> {label}
    </Link>
  );
}
