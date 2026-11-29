import { PageHeading } from '@/components/layout/PageHeading'
import { createBrowserRouter, Link } from 'react-router'
import { SettingsPage } from '@/features/settings/SettingsPage'
import { AppLayout } from '@/components/layout/AppLayout'
import { ProfilePage, RequireAdmin, SignInPage } from '@/features/auth/Auth'
import { OverviewPage, WorkQueuePage } from '@/features/dashboard/Operations'
import { resources } from '@/features/resources/resources'

const resourceRoutes = Object.keys(resources).flatMap(kind => [
  { path: kind, lazy: async () => {
    const { ResourceList } = await import('@/features/resources/ResourceList')
    return { Component: () => <ResourceList key={kind} kind={kind} /> }
  } },
  { path: kind + '/:id', lazy: async () => {
    const { ResourceDetail } = await import('@/features/resources/ResourceDetail')
    return { Component: () => <ResourceDetail kind={kind} /> }
  } },
])

async function reports(operations) {
  const { ReportsPage } = await import('@/features/analytics/Reports')
  return { Component: () => <ReportsPage operations={operations} /> }
}

export const router = createBrowserRouter([
  { path: '/sign-in', Component: SignInPage },
  { Component: RequireAdmin, children: [{
    path: '/',
    Component: AppLayout,
    children: [
      { index: true, Component: OverviewPage },
      { path: 'work-queue', Component: WorkQueuePage },
      { path: 'profile', Component: ProfilePage },
      { path: 'analytics', lazy: () => reports(false) },
      { path: 'ai-operations', lazy: () => reports(true) },
      { path: 'ai-insights', lazy: async () => ({ Component: (await import('@/features/analytics/Reports')).InsightsPage }) },
      { path: 'categories/new', lazy: async () => ({ Component: (await import('@/features/resources/ResourceDetail')).CategoryCreate }) },
      ...resourceRoutes,
      { path: 'settings', Component: SettingsPage },
      { path: '*', Component: NotFoundPage },
    ],
  }] },
])

function NotFoundPage() {
  return (
    <section className="space-y-4">
      <PageHeading title="Page not found" description="This address does not match a page in the dashboard." />
      <Link to="/" className="text-primary underline underline-offset-4">
        Back to home
      </Link>
    </section>
  )
}
