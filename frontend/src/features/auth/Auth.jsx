import { PageHeading } from '@/components/layout/PageHeading'
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { admin, mockMode } from '@/services/admin'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { useNotifications } from '@/store/notifications'
import { brand } from '@/config/brand'

export const sessionKey = ['admin-session']
export function useSession() {
  return useQuery({
    queryKey: sessionKey, queryFn: ({ signal }) => admin.me(signal),
    retry: false, staleTime: 15_000,
  })
}

export function RequireAdmin() {
  const session = useSession()
  const location = useLocation()
  if (session.isPending) return <Skeleton className="mx-auto mt-12 h-32 w-4/5" />
  if ([401, 403].includes(session.error?.status) || (!session.error && !session.data)) {
    return <Navigate to="/sign-in" replace state={{ from: location.pathname + location.search, denied: session.error?.status === 403 }} />
  }
  if (session.isError) return (
    <main className="mx-auto max-w-md space-y-4 p-6">
      <p role="alert">Could not verify your admin session.</p>
      <Button onClick={() => session.refetch()}>Retry</Button>
    </main>
  )
  return <Outlet />
}

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.'),
  password: z.string().min(1, 'Enter your password.'),
  remember: z.boolean(),
})
const codeSchema = z.object({ code: z.string().trim().regex(/^\d{6}$/, 'Enter the six-digit code.') })
const recoverySchema = z.object({ recovery_code: z.string().trim().min(1, 'Enter your recovery code.') })

function AuthForm({ mode, onSubmit }) {
  const login = mode === 'login'
  const fields = login ? [
    { name: 'email', label: 'Email', autoComplete: 'username', type: 'email' },
    { name: 'password', label: 'Password', autoComplete: 'current-password', type: 'password' },
  ] : mode === 'code' ? [
    { name: 'code', label: 'Verification code', autoComplete: 'one-time-code', inputMode: 'numeric' },
  ] : [{ name: 'recovery_code', label: 'Recovery code', autoComplete: 'off' }]
  const form = useForm({
    resolver: zodResolver({ login: loginSchema, code: codeSchema, recovery: recoverySchema }[mode]),
    defaultValues: login ? { email: '', password: '', remember: false } : { [fields[0].name]: '' },
  })
  const { errors, isSubmitting } = form.formState
  async function submit(values) {
    try {
      await onSubmit(values)
    } catch (error) {
      for (const { name } of fields) {
        const message = error.errors?.[name]?.[0]
        if (message) form.setError(name, { message })
      }
      form.setError('root', { message: error.message || 'Sign-in failed.' })
    }
  }
  return (
    <form noValidate className="space-y-4" onSubmit={form.handleSubmit(submit)}>
      {fields.map(({ name, label, ...attributes }) => (
        <div className="space-y-2" key={name}>
          <Label htmlFor={name}>{label}</Label>
          <Input id={name} required {...attributes} {...form.register(name)}
            aria-invalid={Boolean(errors[name])} aria-describedby={errors[name] ? name + '-error' : undefined} />
          {errors[name] && <p id={name + '-error'} className="text-sm text-destructive">{errors[name].message}</p>}
        </div>
      ))}
      {login && <div className="flex items-center gap-2">
        <Checkbox id="remember" checked={form.watch('remember')}
          onCheckedChange={checked => form.setValue('remember', checked)} />
        <Label htmlFor="remember">Remember me</Label>
      </div>}
      {errors.root && <p role="alert" className="text-sm text-destructive">{errors.root.message}</p>}
      <Button type="submit" className="w-full" disabled={isSubmitting}>
        {isSubmitting ? 'Please wait…' : login ? 'Sign in' : 'Verify'}
      </Button>
    </form>
  )
}

export function SignInPage() {
  const [mode, setMode] = useState('login')
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const location = useLocation()
  const session = useSession()
  const from = location.state?.from ?? '/'

  async function submit(values) {
    if (mode === 'login') {
      const result = await admin.login(values)
      if (result.two_factor) { setMode('code'); return }
    } else {
      await admin.verify(values)
    }
    const user = await admin.me()
    queryClient.setQueryData(sessionKey, user)
    navigate(from, { replace: true })
  }

  if (session.data && !session.error) return <Navigate to={from} replace />
  return (
    <main className="grid min-h-dvh place-items-center bg-muted/40 p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <p className="text-sm font-medium text-muted-foreground">{brand.name}</p>
          <PageHeading title={mode === 'login' ? 'Sign in' : 'Two-factor verification'} compact
            description={mode === 'login' ? 'Use your administrator account to access the marketplace dashboard.'
              : mode === 'recovery' ? 'Enter a recovery code to finish signing in.' : 'Enter your verification code to finish signing in.'} />
        </CardHeader>
        <CardContent className="space-y-4">
          {location.state?.denied && <p role="alert">An active administrator account is required.</p>}
          <AuthForm key={mode} mode={mode} onSubmit={submit} />
          {mode !== 'login' && <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setMode(mode === 'code' ? 'recovery' : 'code')}>
              {mode === 'code' ? 'Use recovery code' : 'Use verification code'}
            </Button>
            <Button variant="ghost" onClick={() => setMode('login')}>Start over</Button>
          </div>}
          {mockMode && <div className="rounded-lg bg-muted p-3 text-sm">
            <p className="font-medium">Demo credentials</p>
            <p>admin@example.test / demo-password</p>
            <p>2FA: admin-2fa@example.test / demo-password</p>
            <p>Code: 123456 · Recovery: demo-recovery</p>
          </div>}
        </CardContent>
      </Card>
    </main>
  )
}

export function useSignOut() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function logout() {
    setBusy(true)
    setError('')
    try {
      await admin.logout()
      await queryClient.cancelQueries()
      queryClient.clear()
      useNotifications.getState().clear()
      navigate('/sign-in', { replace: true })
    } catch (failure) {
      setError(failure.message)
      setBusy(false)
    }
  }
  return { logout, busy, error }
}

export function ProfilePage() {
  const { data: user } = useSession()
  const { logout, busy, error } = useSignOut()
  return (
    <Card className="max-w-lg">
      <CardHeader><PageHeading title="Admin profile" description="View your administrator account details." compact /></CardHeader>
      <CardContent className="space-y-4">
        <p className="font-medium">{user?.name}</p>
        <p className="text-sm text-muted-foreground">Administrator #{user?.id}</p>
        {error && <p role="alert">{error}</p>}
        <Button onClick={logout} disabled={busy} variant="outline">Sign out</Button>
      </CardContent>
    </Card>
  )
}
