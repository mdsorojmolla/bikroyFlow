import { useEffect, useState, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useApp } from '../store'
import { Badge, Copy, Empty, Head, ItemList, recordLink, Table, tk, when } from '../ui'
import { adjustStock, approveReply, can, decidePayment, deletePreference, isPrepaid, markReturn, moveOrder, NEXT, recordCash, savePreference, submitPayment, variantLabel } from '../engine/rules'
import { catalogueFor, insights, metrics, processMessage, statusReply, type Finding, type RunValue } from '../engine/agents'
import { MODE, readMessage, type Evidence } from '../engine/language'
import type { AiRun, OrderStatus } from '../engine/types'

const Denied = ({ what }: { what: string }) => { const { role } = useApp(); return <Empty>{role} cannot see {what}. Switch role at the top to continue.</Empty> }
const useSelected = () => { const [p, set] = useSearchParams(); return [p.get('id'), (id: string) => set({ id })] as const }

export function Dashboard() {
  const { state, biz, role, v } = useApp()
  if (!can(role, 'insight.view') && !can(role, 'orders.viewAll')) return <><Head title="Dashboard">Your own view as {role}.</Head><div className="card"><p className="text-3xl font-bold">{v.orders.length}</p><p>{role === 'Reseller' ? 'orders of your own' : 'orders in this business'}</p><Link className="link mt-2 inline-flex min-h-11 items-center" to={role === 'Reseller' ? '/app/orders' : '/app/products'}>Open {role === 'Reseller' ? 'orders' : 'products'}</Link></div></>
  const m = metrics(state, biz)
  const cards: [string, string, string, string][] = [['Sales, last 24 hours', tk(m.sales_today), 'Approved orders only', '/app/orders'], ['Orders, last 24 hours', String(m.orders_today.length), 'Approved orders only', '/app/orders'], ['Low stock', String(m.low.length), 'Variants at or below their low mark', '/app/products'], ['Waiting for approval', String(m.drafts.length + m.waiting.ids.length), `${m.drafts.length} drafts, ${m.waiting.ids.length} payments`, '/app/orders']]
  const fresh = v.messages.filter(x => !x.order_id && !x.handled)
  return <><Head title="Dashboard" right={<Link className="btn" to="/app/inbox">Open inbox</Link>}>{fresh.length} messages have no order or reply yet.</Head>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{cards.map(([l, n, d, to]) => <Link key={l} to={to} className="card hover:border-brand"><p className="text-sm text-soft">{l}</p><p className="mt-1 text-2xl font-bold tabular-nums">{n}</p><p className="mt-1 text-xs text-soft">{d}</p></Link>)}</div>
    <div className="mt-6 grid gap-6 lg:grid-cols-2"><section><h2 className="mb-2">Drafts to approve</h2>{m.drafts.length ? <ul className="space-y-2">{m.drafts.map(id => { const o = state.orders.find(x => x.id === id)!; return <li key={id}><Link to={`/app/orders?id=${id}`} className="card flex justify-between gap-3 hover:border-brand"><span><b>{id}</b><span className="block text-sm text-soft"><ItemList orderId={id} /></span></span><span className="tabular-nums">{tk(o.total)}</span></Link></li> })}</ul> : <Empty>No drafts are waiting.</Empty>}</section>
      <section><h2 className="mb-2">Low stock</h2>{m.low.length ? <Table label="Low stock" head={['Variant', 'Available']} rows={m.low.map(l => [<Link className="link" to={`/app/products?id=${l.id}`}>{l.label}</Link>, l.available])} /> : <Empty>Nothing is low.</Empty>}</section></div></>
}

export function Marked({ text, evidence }: { text: string; evidence: Evidence[] }) {
  const parts: ReactNode[] = []; let at = 0
  evidence.forEach((e, i) => { if (e.start < at) return; parts.push(text.slice(at, e.start), <mark key={i} title={`${e.kind}: ${e.source}`} className="rounded bg-emerald-200 px-0.5 text-ink">{text.slice(e.start, e.end)}</mark>); at = e.end })
  return <>{parts}{text.slice(at)}</>
}
export function Inbox() {
  const { v, state, act, biz, role } = useApp(); const [id, pick] = useSelected(); const [run, setRun] = useState<{ id: string; v: RunValue } | null>(null); const nav = useNavigate()
  if (!can(role, 'inbox.view')) return <><Head title="Inbox" /><Denied what="customer messages" /></>
  const m = v.messages.find(x => x.id === id); const r = m && run?.id === m.id ? run.v : null; const cust = m && v.customers.find(c => c.id === m.customer_id)
  const evidence = r?.intent.evidence ?? []; const order = r?.order_id ? v.orders.find(o => o.id === r.order_id) : null; const pref = m && v.preferences.find(p => p.customer_id === m.customer_id)
  const go = () => { const x = act((s, a) => processMessage(s, a, m!.id), y => y.existing ? `${y.order_id} already exists for this message. No new order was made.` : y.order_id ? `Draft ${y.order_id} is ready for approval.` : y.reply ? 'No order was created. A reply is ready.' : 'No order was created. This needs a person.'); if (x.ok) setRun({ id: m!.id, v: x.value }) }
  const size = r?.intent.items.find(i => i.size)?.size
  return <><Head title="Inbox">Sample messages. Choose one, then create a draft. No live channel is connected.</Head>
    <div className="grid gap-5 lg:grid-cols-[20rem_1fr]">
      <ul className={`space-y-2 lg:max-h-[70vh] lg:overflow-y-auto lg:pr-1 ${m ? 'hidden lg:block' : ''}`}>{v.messages.map(x => <li key={x.id}><button aria-pressed={x.id === id} onClick={() => pick(x.id)} className={`w-full rounded-xl border bg-white p-3 text-left ${x.id === id ? 'border-brand ring-1 ring-brand' : 'border-line hover:border-brand'}`}><span className="flex justify-between gap-2 text-xs text-soft"><span>Message {Number(x.id.slice(4))}, {x.channel}</span><span>{when(x.at)}</span></span><span className="mt-1 block text-sm">{x.text}</span><span className="mt-2 block">{x.order_id ? <Badge>{x.order_id}</Badge> : x.handled ? <Badge>{x.handled}</Badge> : <Badge tone="warn">New</Badge>}</span></button></li>)}</ul>
      {!m ? <div className="hidden lg:block"><Empty>Choose a message to read it here.</Empty></div> : <section aria-label="Message" className="space-y-4">
        <button className="btn2 lg:hidden" onClick={() => nav('/app/inbox')}>Back to messages</button>
        <div className="card"><p className="text-sm text-soft">{cust?.name}, {cust?.phone}, {when(m.at)}</p><p className="my-3 text-lg leading-relaxed" data-testid="message"><Marked text={m.text} evidence={evidence} /></p><button className="btn" onClick={go}>Create draft</button>
          {pref && <p className="mt-3 text-sm">Remembered: {pref.key} {pref.value}, until {when(pref.expires_at)}. <button className="link min-h-11 px-2" onClick={() => act((s, a) => deletePreference(s, a, pref.id), 'Preference deleted.')}>Delete</button></p>}</div>
        {r && <>
          {(r.problem || (r.intent.intent !== 'Order' && !r.reply)) && !order && <div className="card border-amber-300 bg-amber-50" data-testid="needs-person"><h2>{r.intent.intent === 'Complaint' ? 'Complaint, needs a person' : 'Needs a person'}</h2><p>{r.intent.reason}</p><p className="mt-1 text-sm">Nothing was created or changed. {r.problem}</p></div>}
          {order && <div className="card" data-testid="draft"><div className="flex flex-wrap items-center justify-between gap-2"><h2>{order.id}</h2><Badge>{order.status}</Badge></div>{r.existing && <p className="mt-1 text-sm font-medium text-amber-900">This message already has an order, so it was opened instead of making another.</p>}
            <dl className="mt-3 grid grid-cols-[7rem_1fr] gap-y-2 text-sm"><dt className="text-soft">Items</dt><dd><ItemList orderId={order.id} /></dd><dt className="text-soft">Area</dt><dd>{order.place} ({order.area} Dhaka)</dd><dt className="text-soft">Payment</dt><dd>{order.pay_method}</dd><dt className="text-soft">Total</dt><dd><b>{tk(order.total)}</b> = {tk(order.subtotal)} - {tk(order.discount)} + {tk(order.delivery)} delivery</dd></dl>
            {r.assumed.map(a => <p key={a} className="mt-2 text-sm text-amber-900">{a}</p>)}
            <div className="mt-4 flex flex-wrap gap-2"><Link className="btn" to={`/app/orders?id=${order.id}`}>{order.status === 'Draft' ? 'Review and approve' : 'Open order'}</Link>{size && !pref && <button className="btn2" onClick={() => act((s, a) => savePreference(s, a, m.customer_id, size), `Usual size ${size} saved for 90 days.`)}>Remember size {size}</button>}</div></div>}
          {r.reply && <div className="card" data-testid="reply"><h2>{r.intent.intent === 'Question' ? 'Suggested answer' : 'Ask the customer'}</h2><p className="my-3 rounded-lg bg-tint p-3 leading-relaxed">{r.reply}</p><Copy text={r.reply} label="Approve and copy" onCopy={() => act((s, a) => approveReply(s, a, m.id), 'Reply approved and copied. It was not sent.').ok} /></div>}
          <details className="card" open><summary className="min-h-11 cursor-pointer font-semibold">Why this result</summary><p className="text-sm">{r.intent.reason} Confidence {r.intent.confidence.toFixed(2)}. Intent: {r.intent.intent}.</p><ul className="mt-2 space-y-1 text-sm">{evidence.map((e, i) => <li key={i}>“{e.words}” read as {e.kind} <span className="text-soft">({e.source})</span></li>)}</ul><p className="mt-2 text-sm">Source records: {r.sources.length ? r.sources.join(', ') : 'none matched'}</p><p className="mt-1 text-xs text-soft">{MODE}</p></details></>}
      </section>}</div>
    <Try biz={biz} key={biz} cat={catalogueFor(state, biz)} /></>
}
function Try({ cat }: { biz: string; cat: Parameters<typeof readMessage>[1] }) {
  const [t, set] = useState(''); const o = t.trim() ? readMessage(t.slice(0, 500), cat) : null
  return <section className="card mt-6"><h2>Try your own message</h2><p className="text-sm text-soft">This only reads the text. It never creates an order.</p><label className="mt-2 block text-sm">Message<textarea className="field mt-1 block w-full py-2" rows={2} maxLength={500} value={t} onChange={e => set(e.target.value)} placeholder="lal kurti M 1 ta lagbe, Uttara" /></label>{o && <p className="mt-3 text-sm" aria-live="polite"><Marked text={t} evidence={o.evidence} /><br /><b>{o.confidence < 0.7 ? 'Needs a person' : o.intent}</b>. {o.reason}</p>}</section>
}

export function Orders() {
  const { v, state, act, role } = useApp(); const [id, pick] = useSelected(); const nav = useNavigate(); const [filter, setFilter] = useState('All'); const o = v.orders.find(x => x.id === id)
  const list = v.orders.filter(x => filter === 'All' || x.status === filter)
  const name = (cid: string) => v.customers.find(c => c.id === cid)?.name ?? 'Customer'
  const LABEL: Partial<Record<OrderStatus, string>> = { Confirmed: 'Approve', Packed: 'Mark packed', Shipped: 'Mark shipped', Delivered: 'Mark delivered', Cancelled: 'Cancel order', Returned: 'Mark returned' }
  const pay = o && v.payments.find(p => p.order_id === o.id)
  return <><Head title="Orders" right={<label className="text-xs text-soft">Show<select className="field mt-1 block text-ink" value={filter} onChange={e => setFilter(e.target.value)}>{['All', ...Object.keys(NEXT)].map(s => <option key={s}>{s}</option>)}</select></label>}>{role === 'Reseller' ? 'Only your own orders are shown.' : 'A person approves every order. Approval reserves stock.'}</Head>
    <div className="grid gap-5 lg:grid-cols-[22rem_1fr]">
      <ul className={`space-y-2 lg:max-h-[75vh] lg:overflow-y-auto lg:pr-1 ${o ? 'hidden lg:block' : ''}`}>{list.map(x => <li key={x.id}><button aria-pressed={x.id === id} onClick={() => pick(x.id)} className={`w-full rounded-xl border bg-white p-3 text-left text-sm ${x.id === id ? 'border-brand ring-1 ring-brand' : 'border-line hover:border-brand'}`}><span className="flex justify-between"><b>{x.id}</b><Badge>{x.status}</Badge></span><span className="mt-1 flex justify-between gap-2"><span className="text-soft"><ItemList orderId={x.id} /></span><span className="tabular-nums">{tk(x.total)}</span></span></button></li>)}{!list.length && <li><Empty>No orders with this status.</Empty></li>}</ul>
      {!o ? <div className="hidden lg:block"><Empty>Choose an order to see its details.</Empty></div> : <section aria-label="Order" className="space-y-4" data-testid="order">
        <button className="btn2 lg:hidden" onClick={() => nav('/app/orders')}>Back to orders</button>
        <div className="card"><div className="flex items-center justify-between"><h2>{o.id}</h2><span data-testid="status"><Badge>{o.status}</Badge></span></div><p className="text-sm text-soft">{name(o.customer_id)}, {o.place}, {o.pay_method}{o.message_id && role !== 'Inventory Staff' && role !== 'Reseller' && <>, from <Link className="link" to={`/app/inbox?id=${o.message_id}`}>message {Number(o.message_id.slice(4))}</Link></>}</p>
          <div className="mt-3"><Table label="Order items" head={['Item', 'Qty', 'Price', 'Available now']} rows={v.order_items.filter(i => i.order_id === o.id).map(i => { const x = v.variants.find(y => y.id === i.variant_id)!; return [variantLabel(state, i.variant_id), i.quantity, tk(i.price), <span data-testid="available">{x.on_hand - x.reserved}</span>] })} /></div>
          <p className="mt-3 text-sm">{tk(o.subtotal)} - {tk(o.discount)} discount + {tk(o.delivery)} delivery = <b>{tk(o.total)}</b></p>
          {pay && <p className="mt-1 text-sm">Payment: {pay.method} <Badge>{pay.status}</Badge> <Link className="link" to={`/app/payments?id=${pay.id}`}>Open payment</Link></p>}
          {role !== 'Reseller' && <div className="mt-4 flex flex-wrap gap-2">{NEXT[o.status].map((to, i) => <button key={to} className={i ? 'btn2' : 'btn'} onClick={() => act((s, a) => moveOrder(s, a, o.id, to), `${o.id} is now ${to}.`)}>{LABEL[to]}</button>)}{!NEXT[o.status].length && <p className="text-sm text-soft">This order is closed.</p>}</div>}
          {o.status === 'Returned' && (o.resellable === null ? role !== 'Reseller' && <div className="mt-3 flex flex-wrap items-center gap-2 text-sm"><span>Can the item be sold again?</span><button className="btn2" onClick={() => act((s, a) => markReturn(s, a, o.id, true), 'Stock was added back.')}>Yes, add to stock</button><button className="btn2" onClick={() => act((s, a) => markReturn(s, a, o.id, false), 'Stock was left unchanged.')}>No</button></div> : <p className="mt-2 text-sm">Inspected: {o.resellable ? 'resellable, stock added.' : 'not resellable, stock unchanged.'}</p>)}
          {isPrepaid(o.pay_method) && can(role, 'payment.submit') && !['Cancelled', 'Returned'].includes(o.status) && (!pay || pay.status === 'Rejected') && <Trx id={o.id} />}</div>
        <div className="card"><h2>Timeline</h2><ol className="mt-3 space-y-3 border-l-2 border-tint pl-4" data-testid="timeline">{o.timeline.map((t, i) => <li key={i} className="text-sm"><b>{t.status}</b><span className="block text-soft">{when(t.at)}, {t.by}</span></li>)}</ol>
          {v.stock_movements.some(x => x.order_id === o.id) && <><h3 className="mt-4 text-sm">Stock movements</h3><ul className="text-sm text-soft" data-testid="moves">{v.stock_movements.filter(x => x.order_id === o.id).map(x => <li key={x.id}>{x.kind} {Math.abs(x.quantity)} × {variantLabel(state, x.variant_id)}</li>)}</ul></>}</div>
        {can(role, 'reply.approve') && <div className="card"><h2>Customer update</h2><p className="my-3 rounded-lg bg-tint p-3 leading-relaxed" data-testid="update">{statusReply(o.id, o.status, o.total)}</p><Copy text={statusReply(o.id, o.status, o.total)} label="Copy update" /><p className="mt-2 text-xs text-soft">Copied, not sent. No messaging channel is connected.</p></div>}
      </section>}</div></>
}
function Trx({ id }: { id: string }) {
  const { act } = useApp(); const [t, set] = useState('')
  return <form className="mt-4 flex flex-wrap items-end gap-2" onSubmit={e => { e.preventDefault(); if (act((s, a) => submitPayment(s, a, id, t), 'Payment submitted. An Owner must verify it.').ok) set('') }}><label className="text-sm">Transaction ID<input className="field mt-1 block" value={t} maxLength={20} onChange={e => set(e.target.value)} required /></label><button className="btn2">Submit payment</button></form>
}

export function Payments() {
  const { v, act, role } = useApp(); const [id] = useSelected()
  if (!can(role, 'payment.view')) return <><Head title="Payments" /><Denied what="payments" /></>
  const rows = [...v.payments].sort((a, b) => Number(b.id === id) - Number(a.id === id) || Number(b.status === 'Submitted') - Number(a.status === 'Submitted'))
  return <><Head title="Payments">Check the transaction in your own wallet app first. Only an Owner can verify or reject. No wallet is connected here.</Head>
    <ul className="grid gap-3 md:grid-cols-2">{rows.map(p => <li key={p.id} className={`card ${p.id === id ? 'ring-2 ring-brand' : ''}`} data-testid={p.id}><div className="flex justify-between gap-2"><b>{p.id}</b><Badge>{p.status}</Badge></div><p className="mt-1 text-xl font-semibold tabular-nums">{tk(p.amount)}</p><p className="text-sm text-soft">{p.method}{p.trx_id && `, ${p.trx_id}`} for <Link className="link" to={`/app/orders?id=${p.order_id}`}>{p.order_id}</Link></p>{p.by && <p className="text-sm text-soft">Decided by {p.by}</p>}
      {p.status === 'Submitted' && <div className="mt-3 flex gap-2"><button className="btn" onClick={() => act((s, a) => decidePayment(s, a, p.id, 'Verified'), `${p.id} is Verified.`)}>Verify</button><button className="btn2" onClick={() => act((s, a) => decidePayment(s, a, p.id, 'Rejected'), `${p.id} is Rejected.`)}>Reject</button></div>}
      {p.status === 'Pending' && <button className="btn2 mt-3" onClick={() => act((s, a) => recordCash(s, a, p.id), `Cash recorded for ${p.order_id}.`)}>Record cash received</button>}</li>)}</ul></>
}

export function Products() {
  const { v, act, role } = useApp(); const [id] = useSelected(); const owner = can(role, 'cost.view'), adj = can(role, 'stock.adjust')
  useEffect(() => { if (id) document.getElementById(id)?.scrollIntoView({ block: 'center' }) }, [id])
  return <><Head title="Products">Available is on hand minus reserved.{role === 'Reseller' && ' Prices shown are reseller prices.'}</Head>
    <div className="space-y-5">{v.products.map(p => <section key={p.id} className="card"><h2>{p.name} <span className="text-sm font-normal text-soft">{p.id}</span></h2><p className="text-sm text-soft">Also read as: {p.aliases.slice(0, 5).join(', ')}</p>
      <ul className="mt-3 divide-y divide-line">{v.variants.filter(x => x.product_id === p.id).map(x => { const a = x.on_hand - x.reserved; return <li key={x.id} id={x.id} className={`flex flex-wrap items-center justify-between gap-3 py-3 ${x.id === id ? 'bg-tint px-2' : ''}`}><div><b>{[x.color, x.size].filter(Boolean).join(' ') || 'Standard'}</b> <span className="text-sm text-soft">{x.sku}</span><p className="text-sm">{tk(x.price)}{owner && <span className="text-soft">, cost {tk(x.cost!)}, margin {tk(x.profit!)}</span>}</p></div>
        <div className="flex items-center gap-3 text-sm"><span className="tabular-nums"><b>{a}</b> available <span className="block text-soft">{x.on_hand} on hand, {x.reserved} reserved</span></span>{a <= x.low_at && <Badge tone="warn">Low</Badge>}{adj && <span className="flex gap-1"><button className="btn2 min-w-11 px-0" aria-label={`Remove one ${x.sku}`} onClick={() => act((s, y) => adjustStock(s, y, x.id, -1), `${x.sku} reduced by 1.`)}>-1</button><button className="btn2 min-w-11 px-0" aria-label={`Add one ${x.sku}`} onClick={() => act((s, y) => adjustStock(s, y, x.id, 1), `${x.sku} increased by 1.`)}>+1</button></span>}</div></li> })}</ul></section>)}</div></>
}

export function Insights() {
  const { state, biz, role, act, v } = useApp(); const [f, set] = useState<Finding[] | null>(null); useEffect(() => set(null), [biz])
  if (!can(role, 'insight.view')) return <><Head title="Insights" /><Denied what="business insights" /></>
  const run = () => { const found = insights(metrics(state, biz)); set(found); act(s => { const n = structuredClone(s); n.ai_runs.unshift({ id: `run-${++n.seq}`, business_id: biz, agent: 'Insight Agent', mode: MODE, input_id: 'engine totals', sources: found.flatMap(x => x.records), output: JSON.stringify(found.map(x => x.title)), check: found.every(x => x.records.every(r => [...v.orders, ...v.payments, ...v.variants].some(y => y.id === r))) ? 'Passed: all records exist' : 'Failed', approver: null, at: new Date().toISOString() }); return { ok: true, state: n, value: null } }) }
  return <><Head title="Insights" right={<button className="btn" onClick={run}>Explain today</button>}>Three findings from totals the engine calculated. Every number links to its records.</Head>
    {!f ? <Empty>Click Explain today to see the findings.</Empty> : <ol className="grid gap-4 lg:grid-cols-3">{f.map(x => <li key={x.title} className="card" data-testid="finding"><h2>{x.title}</h2><p className="mt-2">{x.text}</p><p className="mt-3 text-sm text-soft">Records behind it</p><p className="flex flex-wrap gap-x-3">{x.records.length ? x.records.map(r => <Link key={r} className="link inline-flex min-h-11 items-center text-sm" to={recordLink(r)}>{r}</Link>) : 'None'}</p></li>)}</ol>}</>
}

export const RunCard = ({ r }: { r: AiRun }) => <li className="card"><div className="flex flex-wrap justify-between gap-2"><b>{r.agent}</b><span className="text-sm text-soft">{when(r.at)}, input {r.input_id}</span></div><p className="mt-1 text-sm">{r.check}</p><p className="text-sm text-soft">Sources: {r.sources.join(', ') || 'none matched'}. Approver: {r.approver ?? 'waiting or not needed'}</p><details className="mt-2 text-sm"><summary className="min-h-11 cursor-pointer font-medium">Output</summary><pre className="overflow-x-auto whitespace-pre-wrap break-words rounded-lg bg-paper p-3 text-xs">{JSON.stringify(JSON.parse(r.output), null, 2)}</pre></details><p className="text-xs text-soft">{r.mode}</p></li>
export function useRuns() { const { v } = useApp(); return v.ai_runs.map(r => { let id: string | undefined; try { id = JSON.parse(r.output).order_id } catch { /* not an order run */ } return { ...r, approver: v.approvals.find(a => a.target === (id ?? r.input_id))?.by ?? null } }) }
export function Agents() {
  const runs = useRuns(); const { role } = useApp()
  const A = [['Intent Agent', 'Reads one message', 'search_catalogue, search_policies', 'Cannot create or change records'], ['Order Agent', 'Prepares a draft or one question', 'check_stock, calculate_total, create_draft', 'Cannot confirm, change prices or touch payments'], ['Person', 'Approves or refuses', 'Orders and payments screens', 'Role is checked on every action'], ['Rules engine', 'Reserves stock and moves the order', 'Rules R1 to R10', 'No AI output can skip it'], ['Insight Agent', 'Explains engine totals', 'read_metrics', 'May only repeat numbers it was given']]
  return <><Head title="Agents">Plain code runs the steps in a fixed order. {MODE}.</Head><Table label="Agent steps" head={['Step', 'Job', 'Tools', 'Limit']} rows={A.map(a => [<b>{a[0]}</b>, a[1], a[2], a[3]])} /><h2 className="mb-2 mt-6">Runs in this browser</h2>{!can(role, 'inbox.view') ? <Denied what="agent runs" /> : runs.length ? <ul className="space-y-3">{runs.slice(0, 30).map(r => <RunCard key={r.id} r={r} />)}</ul> : <Empty>No runs yet. <Link className="link" to="/app/inbox?id=MSG-01">Open message 1</Link> and create a draft.</Empty>}</>
}
