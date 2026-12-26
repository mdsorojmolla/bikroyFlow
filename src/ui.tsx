import { useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { actorOf, useApp } from './store'
import type { Role } from './engine/types'
import { variantLabel } from './engine/rules'

export const tk = (n: number) => `৳${n.toLocaleString('en-IN')}`
export const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Dhaka', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
const TONE: Record<string, string> = { good: 'bg-tint text-brand', warn: 'bg-amber-50 text-amber-900', bad: 'bg-red-50 text-red-800', plain: 'bg-slate-100 text-slate-700' }
const TONES: Record<string, string> = { Draft: 'warn', Submitted: 'warn', Pending: 'warn', Simulated: 'warn', Planned: 'plain', Cancelled: 'plain', Returned: 'plain', Rejected: 'bad', 'Not built': 'bad', Fail: 'bad' }
export const Badge = ({ children, tone }: { children: string; tone?: string }) => <span className={`inline-block whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-semibold ${TONE[tone ?? TONES[children] ?? 'good']}`}>{children}</span>
export const Empty = ({ children }: { children: ReactNode }) => <p className="rounded-lg border border-dashed border-line p-6 text-center text-sm text-soft">{children}</p>
export const Head = ({ title, children, right }: { title: string; children?: ReactNode; right?: ReactNode }) => <header className="mb-5 flex flex-wrap items-end justify-between gap-3"><div className="max-w-2xl"><h1>{title}</h1>{children && <p className="mt-1 text-soft">{children}</p>}</div>{right}</header>
export const Table = ({ head, rows, label }: { head: string[]; rows: ReactNode[][]; label: string }) => <div className="overflow-x-auto rounded-xl border border-line bg-white" tabIndex={0} role="region" aria-label={label}><table className="tbl"><thead><tr>{head.map(h => <th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody></table></div>
export function Copy({ text, label = 'Copy', onCopy }: { text: string; label?: string; onCopy?: () => boolean | void }) {
  const [state, set] = useState('')
  return <button className="btn2" onClick={async () => { if (onCopy?.() === false) return; try { await navigator.clipboard.writeText(text); set('Copied') } catch { set('Select the text to copy') } setTimeout(() => set(''), 2500) }}><span aria-live="polite">{state || label}</span></button>
}
export const recordLink = (id: string) => id.startsWith('ORD') ? `/app/orders?id=${id}` : id.startsWith('PAY') ? `/app/payments?id=${id}` : `/app/products?id=${id}`
export const ItemList = ({ orderId }: { orderId: string }) => { const { state, v } = useApp(); return <>{v.order_items.filter(i => i.order_id === orderId).map(i => <span key={i.id} className="block">{variantLabel(state, i.variant_id)} × {i.quantity}</span>)}</> }

const NAV = [['/app', 'Dashboard'], ['/app/inbox', 'Inbox'], ['/app/orders', 'Orders'], ['/app/payments', 'Payments'], ['/app/products', 'Products'], ['/app/insights', 'Insights'], ['/app/agents', 'Agents']]
export const DOCS = [['/features', 'Features'], ['/demo-user', 'Seller demo'], ['/demo-admin', 'Owner demo'], ['/admin', 'Platform'], ['/presentation', 'Presentation'], ['/pitchdeck', 'Pitch deck'], ['/launch', 'Launch'], ['/architecture', 'Architecture'], ['/data', 'Data'], ['/security', 'Security'], ['/audit', 'Audit'], ['/prompt', 'Prompt']]
export const Logo = () => <Link to="/" className="inline-flex min-h-11 items-center text-lg font-bold text-brand">BikroyFlow</Link>
export function Switchers() {
  const { state, role, biz, setRole, setBiz } = useApp()
  return <div className="grid w-full grid-cols-2 gap-2 md:w-auto"><label className="text-xs text-soft">Business<select className="field mt-1 block w-full text-ink" value={biz} onChange={e => setBiz(e.target.value)}>{state.businesses.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
    <label className="text-xs text-soft">Acting as<select className="field mt-1 block w-full text-ink" value={role} onChange={e => setRole(e.target.value as Role)}>{['Owner', 'Sales Staff', 'Inventory Staff', 'Reseller'].map(r => <option key={r}>{r}</option>)}</select></label></div>
}
export const TOUR = [
  { t: 'Turn a message into a draft', d: 'Open message 1 and click Create draft. The words that were used are highlighted.', to: '/app/inbox?id=MSG-01' },
  { t: 'Approve the draft', d: 'Open the newest draft and click Approve. Available stock goes down by 2.', to: '/app/orders' },
  { t: 'Try to oversell', d: 'Approve ORD-1001. It asks for 5 black panjabis and only 2 are available.', to: '/app/orders?id=ORD-1001' },
  { t: 'Check a payment', d: 'Verify a payment as Owner. Then switch to Sales Staff at the top and try another.', to: '/app/payments' },
  { t: 'Finish an order', d: 'Switch back to Owner. Pack, ship and deliver ORD-1004, then copy the customer update.', to: '/app/orders?id=ORD-1004' },
]
function Tour() {
  const { tour, setTour } = useApp(); if (tour < 0 || tour >= TOUR.length) return null; const s = TOUR[tour]
  return <section aria-label="Guided tour" className="mb-5 rounded-xl bg-brand p-4 text-white"><p className="text-sm opacity-90">Tour, step {tour + 1} of {TOUR.length}</p><p className="font-semibold">{s.t}</p><p className="text-sm">{s.d}</p>
    <div className="mt-3 flex flex-wrap gap-2"><Link className="btn2" to={s.to}>Go to this step</Link>{tour + 1 < TOUR.length ? <Link className="btn2" to={TOUR[tour + 1].to} onClick={() => setTour(tour + 1)}>Next step</Link> : null}<button className="min-h-11 px-3 text-sm underline" onClick={() => setTour(-1)}>End tour</button></div></section>
}
export function ToastBar() { const { toast, clearToast } = useApp(); return <div aria-live="polite" className="fixed inset-x-3 bottom-20 z-50 mx-auto max-w-lg md:bottom-6">{toast && <div key={toast.n} role={toast.ok ? 'status' : 'alert'} data-toast={toast.ok ? 'ok' : 'error'} className={`flex items-start justify-between gap-3 rounded-xl p-4 text-sm font-medium text-white shadow-lg ${toast.ok ? 'bg-brand-dark' : 'bg-red-800'}`}><span>{toast.text}</span><button className="-m-2 min-h-11 min-w-11 underline" onClick={clearToast}>Close</button></div>}</div> }
function useTitle() { const { pathname } = useLocation(); useEffect(() => { window.scrollTo(0, 0) }, [pathname]) }
// Direct links end in a slash, so /app/ must still count as the dashboard.
const useHere = () => { const p = useLocation().pathname.replace(/\/$/, ''); return (to: string) => p === to }
const item = ({ isActive }: { isActive: boolean }) => `flex min-h-11 items-center rounded-lg px-3 text-sm font-medium ${isActive ? 'bg-tint text-brand' : 'text-soft hover:bg-paper'}`

export function AppLayout() {
  useTitle(); const { state, biz, reset } = useApp(); const [more, setMore] = useState(false); const here = useHere(); const loc = useLocation(); useEffect(() => setMore(false), [loc])
  return <div className="md:flex">
    <aside className="sticky top-0 hidden h-screen w-56 shrink-0 flex-col border-r border-line bg-white p-4 md:flex"><Logo /><nav aria-label="Workspace" className="mt-3 space-y-1">{NAV.map(([to, l]) => <Link key={to} to={to} aria-current={here(to) ? 'page' : undefined} className={item({ isActive: here(to) })}>{l}</Link>)}</nav><div className="mt-auto space-y-2 text-sm"><Link className="link inline-flex min-h-11 items-center" to="/features">Features and tests</Link><button className="btn2 w-full" onClick={() => reset()}>Reset demo</button></div></aside>
    <div className="min-w-0 flex-1">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line bg-white px-4 py-3 md:px-8"><div className="md:hidden"><Logo /></div><p className="hidden text-sm text-soft md:block">{state.businesses.find(b => b.id === biz)!.name}<br />Synthetic sample data, kept in this browser</p><Switchers /></div>
      <main id="main" className="mx-auto max-w-6xl px-4 pb-28 pt-6 md:px-8"><Tour /><Outlet /></main></div>
    {more && <nav aria-label="More" className="fixed inset-x-0 bottom-16 z-40 grid grid-cols-2 gap-1 border-t border-line bg-white p-3 shadow-lg md:hidden">{[...NAV.slice(4), ['/features', 'Features and tests']].map(([to, l]) => <NavLink key={to} to={to} className={item}>{l}</NavLink>)}<button className="btn2" onClick={() => { reset(); setMore(false) }}>Reset demo</button></nav>}
    <nav aria-label="Workspace, phone" className="fixed inset-x-0 bottom-0 z-40 grid h-16 grid-cols-5 border-t border-line bg-white md:hidden">{NAV.slice(0, 4).map(([to, l]) => <Link key={to} to={to} aria-current={here(to) ? 'page' : undefined} className={`flex items-center justify-center text-xs font-semibold ${here(to) ? 'text-brand underline underline-offset-4' : 'text-soft'}`}>{l}</Link>)}<button aria-expanded={more} className="text-xs font-semibold text-soft" onClick={() => setMore(!more)}>More</button></nav>
    <ToastBar /></div>
}
export function DocLayout() {
  useTitle(); const [open, setOpen] = useState(false); const loc = useLocation(); useEffect(() => setOpen(false), [loc])
  return <><header className="border-b border-line bg-white"><div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-2"><Logo /><div className="flex gap-2"><Link className="btn" to="/app">Open the app</Link><button className="btn2 lg:hidden" aria-expanded={open} onClick={() => setOpen(!open)}>Pages</button></div><nav aria-label="Pages" className={`${open ? 'grid' : 'hidden'} w-full grid-cols-2 lg:flex lg:flex-wrap`}>{DOCS.map(([to, l]) => <NavLink key={to} to={to} className={item}>{l}</NavLink>)}</nav></div></header>
    <main id="main" className="mx-auto max-w-6xl px-4 py-8"><Outlet /></main>
    <footer className="border-t border-line bg-white"><p className="mx-auto max-w-6xl px-4 py-6 text-sm text-soft">Demo with synthetic data. No messaging, payment or courier service is connected. Nothing you do here leaves your browser.</p></footer><ToastBar /></>
}
export { actorOf }
