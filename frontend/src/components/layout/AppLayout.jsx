import { useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { BarChart3, Box, CalendarDays, Camera, ClipboardList, CreditCard, Folder, LayoutDashboard, Menu, PanelLeft, Settings, SlidersHorizontal, Sparkles, Star, UserCircle, Users, Video, Workflow, Briefcase } from 'lucide-react'
import { sidebarModes, usePreferences } from '@/app/providers/Preferences'
import { PreferenceControls, ThemeMenu } from '@/features/settings/SettingsPage'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { GlobalSearch, NotificationMenu, ProfileMenu, Toasts } from './HeaderTools'
import { brand } from '@/config/brand'

const pages = [
  { to: '/', label: 'Overview', Icon: LayoutDashboard },
  { to: '/work-queue', label: 'Work queue', Icon: ClipboardList },
  { to: '/providers', label: 'Providers', Icon: Briefcase },
  { to: '/users', label: 'Users', Icon: Users },
  { to: '/categories', label: 'Categories', Icon: Folder },
  { to: '/spaces', label: 'Spaces', Icon: Camera },
  { to: '/services', label: 'Services', Icon: Video },
  { to: '/packages', label: 'Packages', Icon: Box },
  { to: '/bookings', label: 'Bookings', Icon: CalendarDays },
  { to: '/payments', label: 'Payments', Icon: CreditCard },
  { to: '/reviews', label: 'Reviews', Icon: Star },
  { to: '/analytics', label: 'Analytics', Icon: BarChart3 },
  { to: '/ai-insights', label: 'AI insights', Icon: Sparkles },
  { to: '/ai-operations', label: 'AI operations', Icon: Workflow },
  { to: '/profile', label: 'Admin profile', Icon: UserCircle },
  { to: '/settings', label: 'Settings', Icon: Settings },
]
const navigationGroups = [
  { label: 'Overview', pages: pages.slice(0, 2) },
  { label: 'Marketplace management', pages: pages.slice(2, 8) },
  { label: 'Transactions', pages: pages.slice(8, 10) },
  { label: 'Community & moderation', pages: pages.slice(10, 11) },
  { label: 'Insights & intelligence', pages: pages.slice(11, 14) },
  { label: 'Administration', pages: pages.slice(14) },
]

function Navigation({ iconsOnly, onNavigate }) {
  return (
    <nav aria-label="Main navigation" className="grid gap-4 p-2">
      {navigationGroups.map(group => (
        <div key={group.label} role="group" aria-label={group.label} className="grid gap-1">
          {!iconsOnly && <p className="px-3 pt-1 text-[0.65rem] font-semibold tracking-wider text-muted-foreground uppercase">{group.label}</p>}
          {group.pages.map(({ to, label, Icon }) => {
        const link = (
          <NavLink key={to} end={to === '/'} to={to} aria-label={label} onClick={onNavigate}
            className={'group flex min-h-9 items-center gap-3 rounded-lg text-sm transition-colors hover:bg-sidebar-accent aria-[current=page]:bg-primary/12 aria-[current=page]:font-semibold aria-[current=page]:text-primary ' +
              (iconsOnly ? 'justify-center px-1' : 'px-3')}>
            <Icon size={17} aria-hidden="true" className="shrink-0 text-muted-foreground group-aria-[current=page]:text-primary" />
            {!iconsOnly && label}
          </NavLink>
        )
        return iconsOnly ? (
          <Tooltip key={to}>
            <TooltipTrigger render={link} nativeButton={false} />
            <TooltipContent side="right">{label}</TooltipContent>
          </Tooltip>
        ) : link
          })}
        </div>
      ))}
    </nav>
  )
}

function Brand({ iconsOnly = false }) {
  return <Link to="/" aria-label={brand.name} className="flex min-w-0 items-center gap-2 font-semibold tracking-tight">
    <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-xl bg-primary text-xs text-primary-foreground">
      {brand.initials}
    </span>
    {!iconsOnly && <span className="truncate">{brand.name}</span>}
  </Link>
}

export function AppLayout() {
  const { pathname } = useLocation()
  const section = pages.find(page => page.to === '/' + pathname.split('/')[1])
  const { preferences } = usePreferences()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [override, setOverride] = useState(null)
  if (override && override.preference !== preferences.sidebar) {
    setOverride(null)
  }
  const sidebar = override?.preference === preferences.sidebar ? override.mode : preferences.sidebar
  const nextMode = sidebar === 'expanded' ? 'icons' : 'expanded'
  return (
    <TooltipProvider>
      {sidebar !== 'hidden' && (
        <aside className={'desktop-sidebar fixed inset-y-0 left-0 z-40 hidden flex-col overflow-hidden border-r bg-sidebar text-sidebar-foreground transition-[width] duration-250 ease-in-out md:flex ' +
          (sidebar === 'icons' ? 'w-16' : 'w-56')}>
          <div className={'flex min-h-16 shrink-0 items-center border-b ' + (sidebar === 'icons' ? 'justify-center' : 'px-4')}>
            <Brand iconsOnly={sidebar === 'icons'} />
          </div>
          <div className="desktop-sidebar-scroll min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain [&_nav]:whitespace-nowrap">
            <Navigation iconsOnly={sidebar === 'icons'} />
          </div>
        </aside>
      )}
      <div className={'min-w-0 transition-[padding-left] duration-250 ease-in-out ' +
        (sidebar === 'expanded' ? 'md:pl-56' : sidebar === 'icons' ? 'md:pl-16' : '')}>
      <header className="sticky top-0 z-30 flex min-h-16 flex-wrap items-center gap-2 border-b bg-card px-3 py-2.5 sm:px-5">
        <Button variant="ghost" size="icon" className="hidden md:inline-flex"
          aria-label={'Set sidebar to ' + sidebarModes[nextMode]}
          onClick={() => setOverride({ preference: preferences.sidebar, mode: nextMode })}>
          <PanelLeft />
        </Button>
        <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
          <SheetTrigger render={<Button variant="ghost" size="icon" className="md:hidden" aria-label="Open navigation" />}>
            <Menu />
          </SheetTrigger>
          <SheetContent side="left" className="overflow-y-auto">
            <SheetHeader><SheetTitle>Navigation</SheetTitle></SheetHeader>
            <Navigation onNavigate={() => setMobileOpen(false)} />
          </SheetContent>
        </Sheet>
        <div className="me-auto flex min-w-0 items-center gap-2">
          <div className="md:hidden"><Brand iconsOnly /></div>
          <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-2 rounded-full border bg-background px-3 py-1.5 text-xs text-muted-foreground md:flex">
            <Link to="/" className="hover:text-primary">Marketplace</Link>
            <span aria-hidden="true">/</span>
            {section && pathname !== section.to ?
              <Link to={section.to} className="font-semibold text-primary">{section.label}</Link> :
              <span aria-current="page" className="font-semibold text-primary">{section?.label ?? 'Page'}</span>}
          </nav>
        </div>
        <GlobalSearch />
        <NotificationMenu />
        <ThemeMenu />
        <ProfileMenu />
        <Sheet>
          <SheetTrigger render={<Button variant="outline" size="icon" aria-label="Quick settings" />}>
            <SlidersHorizontal />
          </SheetTrigger>
          <SheetContent className="overflow-y-auto">
            <SheetHeader><SheetTitle>Quick settings</SheetTitle></SheetHeader>
            <div className="px-4 pb-6"><PreferenceControls /></div>
          </SheetContent>
        </Sheet>
      </header>
        <main className="min-h-[calc(100dvh-4rem)] min-w-0 bg-muted/40 px-4 py-6 md:px-7">
          <Outlet />
        </main>
      </div>
      <Toasts />
    </TooltipProvider>
  )
}
