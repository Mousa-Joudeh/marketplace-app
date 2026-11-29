import { records } from '@/services/api/resources'

const dateInAmman = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Amman' })

export async function loadPaymentActivity(analytics, signal) {
  const counts = new Map(analytics.daily.map(({ date }) => [date, 0]))
  for (let page = 1; ; page++) {
    const result = await records.list('payments', { page }, signal)
    let reachedOlderPayments = false
    for (const payment of result.data) {
      const date = dateInAmman.format(new Date(payment.created_at))
      if (date < analytics.date_from) {
        reachedOlderPayments = true
        break
      }
      if (counts.has(date)) counts.set(date, counts.get(date) + 1)
    }
    if (reachedOlderPayments || page >= result.last_page) break
  }
  const daily = [...counts].map(([date, payments]) => ({ date, payments }))
  return {
    date_from: analytics.date_from,
    date_to: analytics.date_to,
    daily,
    totals: { payments: daily.reduce((total, day) => total + day.payments, 0) },
  }
}
