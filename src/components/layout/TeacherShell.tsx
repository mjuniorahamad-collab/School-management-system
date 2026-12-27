import { Suspense, useMemo } from "react"
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom"
import { ChevronLeft, ChevronRight, LogOut, Menu, Shield } from "lucide-react"
import { useAuth } from "@/auth/useAuth"
import { hasAdminRole } from "@/auth/routing"
import { useBranding } from "@/hooks/useBranding"
import { useSidebar } from "@/hooks/useSidebar"
import { SidebarProvider } from "@/components/layout/SidebarProvider"
import { SidebarBrand } from "@/components/layout/SidebarNav"
import { RouteFallback } from "@/components/shared/RouteFallback"
import { ThemeToggle } from "@/theme/ThemeToggle"
import { findTeacherNavItem, getVisibleTeacherNavSections } from "@/routes/teacherNavigation"
import { getInitials } from "@/lib/format"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

function formatRole(role: string): string {
  return role
    .split("_")
    .map((word) => `${word.charAt(0).toUpperCase()}${word.slice(1).toLowerCase()}`)
    .join(" ")
}

/** Teacher-only sidebar links, filtered by the user's permissions. */
function TeacherNavLinks({ collapsed = false, onNavigate }: { collapsed?: boolean; onNavigate?: () => void }) {
  const { can } = useAuth()

  const sections = getVisibleTeacherNavSections()
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => !item.requiredPermission || can(item.requiredPermission)),
    }))
    .filter((section) => section.items.length > 0)

  return (
    <nav className="flex flex-1 flex-col overflow-y-auto px-3 pb-4" aria-label="Teacher navigation">
      {sections.map((section) => (
        <div key={section.id}>
          {collapsed ? (
            <div className="mx-auto my-3 h-px w-8 bg-border" aria-hidden="true" />
          ) : (
            <p className="px-5 pb-1.5 pt-5 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
              {section.label}
            </p>
          )}
          <ul className="flex flex-col gap-0.5">
            {section.items.map((item) => {
              const Icon = item.icon
              return (
                <li key={item.path}>
                  <NavLink
                    to={item.path}
                    end={item.path === "/teacher"}
                    onClick={onNavigate}
                    title={collapsed ? item.label : undefined}
                    className={cn(
                      "group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-sidebar-foreground/70 transition-colors",
                      "hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                      "focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:outline-none",
                      "aria-[current=page]:bg-sidebar-accent aria-[current=page]:font-semibold aria-[current=page]:text-primary",
                      collapsed && "justify-center px-0",
                    )}
                  >
                    <Icon className="size-[18px] shrink-0" aria-hidden="true" />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </NavLink>
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </nav>
  )
}

function TeacherShellInner() {
  const { collapsed, toggleCollapsed, mobileOpen, setMobileOpen } = useSidebar()
  const { user, signOut } = useAuth()
  const { data: brandingData } = useBranding()
  const location = useLocation()
  const navigate = useNavigate()

  const displayName = user?.name ?? brandingData?.schoolName ?? "Teacher"
  const roleLabel = user?.roles[0] ? formatRole(user.roles[0]) : "Teacher"
  const { title, subtitle } = useMemo(() => {
    if (location.pathname === "/teacher") return { title: "Teacher Portal", subtitle: "Your teaching workspace" }
    const navItem = findTeacherNavItem(location.pathname)
    return { title: navItem?.label ?? "Teacher Portal", subtitle: "Teacher Portal" }
  }, [location.pathname])

  const handleSignOut = async () => {
    await signOut()
    navigate("/login", { replace: true })
  }

  return (
    <div data-print-shell className="flex h-dvh w-full overflow-hidden">
      <aside
        className={cn(
          "bg-sidebar text-sidebar-foreground hidden h-full shrink-0 flex-col border-r transition-[width] duration-200 lg:flex",
          collapsed ? "w-[76px]" : "w-64",
        )}
      >
        <div className="flex h-16 shrink-0 items-center border-b">
          <SidebarBrand collapsed={collapsed} />
        </div>
        <TeacherNavLinks collapsed={collapsed} />
        <div className="shrink-0 border-t p-3">
          {collapsed ? (
            <Button
              variant="ghost"
              size="icon"
              className="mx-auto flex"
              onClick={toggleCollapsed}
              aria-label="Expand sidebar"
            >
              <ChevronRight className="size-4" aria-hidden="true" />
            </Button>
          ) : (
            <Button
              variant="ghost"
              className="w-full justify-start text-muted-foreground"
              onClick={toggleCollapsed}
              aria-label="Collapse sidebar"
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
              <span>Collapse</span>
            </Button>
          )}
        </div>
      </aside>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-72! gap-0 p-0 sm:w-80!">
          <SheetTitle className="sr-only">Teacher Portal navigation</SheetTitle>
          <div className="flex h-16 shrink-0 items-center border-b">
            <SidebarBrand />
          </div>
          <TeacherNavLinks onNavigate={() => setMobileOpen(false)} />
        </SheetContent>
      </Sheet>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center gap-3 border-b bg-background/85 px-4 backdrop-blur-sm sm:px-6 lg:px-8">
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation"
          >
            <Menu className="size-5" aria-hidden="true" />
          </Button>

          <div className="min-w-0 flex-1">
            <h1 className="truncate text-base font-semibold tracking-tight sm:text-lg">{title}</h1>
            <p className="hidden truncate text-xs text-muted-foreground sm:block">{subtitle}</p>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <ThemeToggle />

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="gap-2 rounded-full px-1.5 py-1 sm:pr-2" aria-label="Profile menu">
                  <Avatar className="size-8">
                    <AvatarFallback className="bg-primary text-xs text-primary-foreground">
                      {getInitials(displayName)}
                    </AvatarFallback>
                  </Avatar>
                  <span className="hidden text-left sm:block">
                    <span className="block max-w-28 truncate text-sm font-medium leading-tight">{displayName}</span>
                    <span className="block text-[11px] text-muted-foreground leading-tight">{roleLabel}</span>
                  </span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel className="font-normal">
                  <span className="block truncate text-sm font-medium">{displayName}</span>
                  <span className="block truncate text-xs text-muted-foreground">{user?.email ?? roleLabel}</span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                {hasAdminRole(user) && (
                  <DropdownMenuItem asChild>
                    <Link to="/dashboard">
                      <Shield className="size-4" aria-hidden="true" />
                      Admin dashboard
                    </Link>
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem variant="destructive" onSelect={handleSignOut}>
                  <LogOut className="size-4" aria-hidden="true" />
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto [overflow-anchor:none]" id="main-content">
          <div className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8 print:max-w-none print:p-0">
            <Suspense fallback={<RouteFallback />}>
              <Outlet />
            </Suspense>
          </div>
        </main>
      </div>
    </div>
  )
}

/** Layout for the Teacher Portal. Keeps admin chrome and admin nav separate. */
export function TeacherShell() {
  return (
    <SidebarProvider>
      <TeacherShellInner />
    </SidebarProvider>
  )
}