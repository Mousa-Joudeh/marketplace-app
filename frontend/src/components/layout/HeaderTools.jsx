import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { Bell, Search, UserCircle, X } from 'lucide-react'
import { Toast } from '@base-ui/react/toast'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { records } from '@/services/api/resources'
import { recordTitle, resources, searchable } from '@/features/resources/resources'
import { toastManager, useNotifications } from '@/store/notifications'
import { useSession, useSignOut } from '@/features/auth/Auth'
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'

export function ProfileMenu() {
  const { data } = useSession()
  const { logout, busy, error } = useSignOut()
  useEffect(() => {
    if (error) toastManager.add({ title: 'Could not sign out', description: error })
  }, [error])
  return <DropdownMenu>
    <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label="Admin account" />}><UserCircle /></DropdownMenuTrigger>
    <DropdownMenuContent align="end">
      <DropdownMenuGroup>
        <DropdownMenuLabel>{data?.name}</DropdownMenuLabel>
        <DropdownMenuItem render={<Link to="/profile" />}>Admin profile</DropdownMenuItem>
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuItem disabled={busy} onClick={logout}>Sign out</DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
}

export function NotificationMenu() {
  const { items, read, clear } = useNotifications()
  const unread = items.filter(item => !item.read).length
  return (
    <Popover>
      <PopoverTrigger render={<Button variant="outline" size="icon" aria-label={unread ? 'Notifications, ' + unread + ' unread' : 'Notifications'} />}>
        <Bell />{unread > 0 && <span className="sr-only">{unread} unread</span>}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 max-w-[calc(100vw-2rem)]">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold">Notifications {unread > 0 && '(' + unread + ')'}</h2>
          {items.length > 0 && <Button variant="ghost" size="sm" onClick={clear}>Clear</Button>}
        </div>
        {items.length ? <ul className="max-h-72 space-y-2 overflow-auto">
          {items.map(item => <li key={item.id} className="flex items-start justify-between gap-2 border-t pt-2">
            <div><p className="font-medium">{item.title}</p><p className="text-sm text-muted-foreground">{item.description}</p></div>
            {!item.read && <Button variant="ghost" size="sm" onClick={() => read(item.id)}>Mark read</Button>}
          </li>)}
        </ul> : <p className="text-sm text-muted-foreground">No notifications yet.</p>}
      </PopoverContent>
    </Popover>
  )
}

function ToastViewport() {
  const { toasts } = Toast.useToastManager()
  return (
    <Toast.Portal>
      <Toast.Viewport className="fixed right-4 bottom-4 z-[70] grid w-80 max-w-[calc(100vw-2rem)] gap-2">
        {toasts.map(toast => <Toast.Root key={toast.id} toast={toast} className="rounded-xl border bg-popover p-4 text-popover-foreground shadow-lg">
          <Toast.Content className="flex items-start justify-between gap-2">
            <div><Toast.Title className="font-medium" /><Toast.Description className="text-sm text-muted-foreground" /></div>
            <Toast.Close render={<Button variant="ghost" size="icon-sm" aria-label="Dismiss notification" />}><X /></Toast.Close>
          </Toast.Content>
        </Toast.Root>)}
      </Toast.Viewport>
    </Toast.Portal>
  )
}

export function Toasts() {
  return <Toast.Provider toastManager={toastManager}><ToastViewport /></Toast.Provider>
}

export function GlobalSearch() {
  const field = useRef(null)
  const [open, setOpen] = useState(false)
  const [input, setInput] = useState('')
  const [term, setTerm] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => setTerm(input.trim()), 300)
    return () => clearTimeout(timer)
  }, [input])
  const query = useQuery({
    queryKey: ['global-search', term], enabled: open && term.length >= 2,
    queryFn: async ({ signal }) => {
      const results = await Promise.allSettled(searchable.map(async kind => ({
        kind,
        result: await records.list(kind, { search: term.slice(0, resources[kind].searchLimit ?? 100),
          ...(kind === 'providers' ? { status: 'all' } : {}) }, signal),
      })))
      const denied = results.find(result => result.status === 'rejected' && [401, 403].includes(result.reason.status))
      if (denied) throw denied.reason
      return results
    },
  })
  const groups = query.data?.flatMap(result => result.status === 'fulfilled' && result.value.result.total ? [result.value] : []) ?? []
  const failed = query.isError || query.data?.some(result => result.status === 'rejected')
  function keyboard(event) {
    if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return
    const links = [...event.currentTarget.querySelectorAll('a')]
    if (!links.length) return
    event.preventDefault()
    const index = links.indexOf(document.activeElement)
    const next = index < 0 ? (event.key === 'ArrowDown' ? 0 : links.length - 1) : (index + (event.key === 'ArrowDown' ? 1 : -1) + links.length) % links.length
    links[next].focus()
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" size="sm" className="border-primary/30 bg-primary/5 text-primary hover:bg-primary/10" aria-label="Search marketplace" />}>
        <Search /><span className="hidden sm:inline">Search</span>
      </DialogTrigger>
      <DialogContent initialFocus={field} className="max-h-[85dvh] gap-4 overflow-hidden sm:max-w-xl" onKeyDown={keyboard}>
        <DialogTitle className="pr-10">Search marketplace</DialogTitle>
        <DialogDescription className="sr-only">Search across marketplace records.</DialogDescription>
        <Input ref={field} type="search" aria-label="Search records" placeholder="Search marketplace…" value={input} onChange={event => setInput(event.target.value)} />
        <div className="max-h-[min(22rem,55dvh)] space-y-3 overflow-y-auto" aria-live="polite">
          {input.trim().length < 2 ? <p className="text-sm text-muted-foreground">Enter at least two characters.</p> :
            input.trim() !== term || query.isFetching ? <p className="text-sm">Searching…</p> : <>
              {failed && <p className="text-sm text-destructive">Some sources were unavailable. <Button variant="link" onClick={() => query.refetch()}>Retry</Button></p>}
              {!groups.length && !failed && <p className="text-sm text-muted-foreground">No matching records.</p>}
              {groups.map(({ kind, result }) => <section key={kind} className="border-t pt-2">
                <h2 className="text-xs font-semibold text-muted-foreground">{resources[kind].title}</h2>
                {result.data.slice(0, 4).map(row => <Link key={row.id} className="block rounded px-2 py-1 text-sm hover:bg-accent focus:bg-accent"
                  to={'/' + kind + '/' + row.id} onClick={() => setOpen(false)}>{recordTitle(row)}</Link>)}
                {result.total > 4 && <Link className="text-xs underline" onClick={() => setOpen(false)}
                  to={'/' + kind + '?' + new URLSearchParams({ search: term.slice(0, resources[kind].searchLimit ?? 100), ...(kind === 'providers' ? { status: 'all' } : {}) })}>
                  View all {result.total} matches
                </Link>}
              </section>)}
            </>}
        </div>
      </DialogContent>
    </Dialog>
  )
}
