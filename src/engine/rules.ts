// R1 to R10. Pure functions: they take a state and return a new one. No AI output reaches here without a person's action.
import type { Actor, Area, Order, OrderStatus, PayMethod, Result, Role, State, Variant, StockMovement } from './types'

export type Action = 'order.draft' | 'order.confirm' | 'order.progress' | 'order.cancel' | 'order.return' | 'payment.submit' | 'payment.verify' | 'cash.record' | 'stock.adjust' | 'cost.view' | 'payment.view' | 'insight.view' | 'inbox.view' | 'orders.viewAll' | 'reply.approve' | 'memory.manage'
const GRANTS: Record<Role, Action[] | 'all'> = {
  Owner: 'all',
  'Sales Staff': ['order.draft', 'order.confirm', 'order.progress', 'order.cancel', 'order.return', 'payment.submit', 'cash.record', 'payment.view', 'inbox.view', 'orders.viewAll', 'reply.approve', 'memory.manage'],
  'Inventory Staff': ['stock.adjust', 'order.return'],
  Reseller: [],
}
export const can = (role: Role, action: Action) => GRANTS[role] === 'all' || (GRANTS[role] as Action[]).includes(action)

/** R1 */
export const available = (v: Variant) => v.on_hand - v.reserved
export const DELIVERY: Record<Area, number> = { inside: 70, outside: 130 }
/** R4: whole BDT only. */
export function calcTotal(items: { price: number; quantity: number }[], discount: number, area: Area) {
  if (![...items.flatMap(i => [i.price, i.quantity]), discount].every(n => Number.isInteger(n) && n >= 0)) throw new Error('Money and quantities must be whole and not negative.')
  if (items.some(i => i.quantity < 1)) throw new Error('Quantity must be at least 1.')
  const subtotal = items.reduce((s, i) => s + i.price * i.quantity, 0)
  if (discount > subtotal) throw new Error('Discount is larger than the order.')
  return { subtotal, discount, delivery: DELIVERY[area], total: subtotal - discount + DELIVERY[area] }
}
export const NEXT: Record<OrderStatus, OrderStatus[]> = {
  Draft: ['Confirmed', 'Cancelled'], Confirmed: ['Packed', 'Cancelled'], Packed: ['Shipped', 'Cancelled'],
  Shipped: ['Delivered', 'Returned'], Delivered: ['Returned'], Cancelled: [], Returned: [],
}
const PREPAID: PayMethod[] = ['bKash', 'Nagad', 'Rocket', 'Bank']
export const isPrepaid = (m: PayMethod) => PREPAID.includes(m)

type Fail = Extract<Result, { ok: false }>
const now = () => new Date().toISOString()
const clone = (s: State): State => structuredClone(s)
const nid = (s: State, p: string) => `${p}-${++s.seq}`
export function audit(s: State, a: Actor, action: string, target: string, result: string) {
  s.audit_log.unshift({ id: nid(s, 'log'), business_id: a.business_id, at: now(), actor: `${a.name} (${a.role})`, action, target, result })
}
function refuse(state: State, a: Actor, action: string, target: string, code: Fail['code'], error: string): Fail {
  const s = clone(state); audit(s, a, action, target, `Refused: ${error}`); return { ok: false, state: s, error, code }
}
/** R9 and role check, run at the start of every action. */
function guard(state: State, a: Actor, action: Action, rec: { id: string; business_id: string } | undefined, target: string): Fail | null {
  if (rec && rec.business_id !== a.business_id) return refuse(state, a, action, target, 'tenant', 'This record belongs to another business.')
  if (!can(a.role, action)) return refuse(state, a, action, target, 'permission', `Permission refused. ${a.role} cannot do this (${action}).`)
  if (!rec) return refuse(state, a, action, target, 'input', 'Record not found.')
  return null
}
const move = (s: State, a: Actor, v: Variant, order_id: string | null, kind: StockMovement['kind'], quantity: number) =>
  s.stock_movements.unshift({ id: nid(s, 'mov'), business_id: a.business_id, variant_id: v.id, order_id, kind, quantity, at: now(), by: a.name })
const approve = (s: State, a: Actor, action: string, target: string) =>
  s.approvals.unshift({ id: nid(s, 'apr'), business_id: a.business_id, action, target, by: a.name, role: a.role, at: now() })
const itemsOf = (s: State, id: string) => s.order_items.filter(i => i.order_id === id)
export const variantLabel = (s: State, id: string) => {
  const v = s.variants.find(x => x.id === id)!; const p = s.products.find(x => x.id === v.product_id)!
  return [p.name, v.color, v.size].filter(Boolean).join(' ')
}

export interface DraftInput { message_id: string; items: { variant_id: string; quantity: number }[]; area: Area; place: string; pay_method: PayMethod; discount?: number }
/** R5: one message, at most one order. Repeats return the existing order. */
export function createDraft(state: State, a: Actor, d: DraftInput): Result<{ order: Order; existing: boolean }> {
  const msg = state.messages.find(m => m.id === d.message_id)
  const g = guard(state, a, 'order.draft', msg, d.message_id); if (g) return g
  const prior = state.orders.find(o => o.business_id === a.business_id && o.message_id === d.message_id)
  if (prior) { const s = clone(state); audit(s, a, 'order.draft', prior.id, 'Existing order opened, no new order'); return { ok: true, state: s, value: { order: prior, existing: true } } }
  if (!d.items.length) return refuse(state, a, 'order.draft', d.message_id, 'input', 'An order needs at least one item.')
  const vs = d.items.map(i => state.variants.find(v => v.id === i.variant_id))
  if (vs.some(v => !v)) return refuse(state, a, 'order.draft', d.message_id, 'input', 'Unknown product variant.')
  if (vs.some(v => v!.business_id !== a.business_id)) return refuse(state, a, 'order.draft', d.message_id, 'tenant', 'This record belongs to another business.')
  let t; try { t = calcTotal(d.items.map((i, n) => ({ quantity: i.quantity, price: vs[n]!.price })), d.discount ?? 0, d.area) } catch (e) { return refuse(state, a, 'order.draft', d.message_id, 'input', (e as Error).message) }
  const s = clone(state); const at = now()
  const order: Order = { id: nid(s, 'ORD'), business_id: a.business_id, customer_id: msg!.customer_id, message_id: msg!.id, status: 'Draft', area: d.area, place: d.place, pay_method: d.pay_method, ...t, created_at: at, created_by: a.id, timeline: [{ status: 'Draft', at, by: a.name }], resellable: null }
  s.orders.unshift(order)
  d.items.forEach((i, n) => s.order_items.push({ id: nid(s, 'itm'), business_id: a.business_id, order_id: order.id, variant_id: i.variant_id, quantity: i.quantity, price: vs[n]!.price }))
  s.messages.find(m => m.id === d.message_id)!.order_id = order.id
  if (d.pay_method === 'Cash on delivery') s.payments.unshift({ id: nid(s, 'PAY'), business_id: a.business_id, order_id: order.id, method: d.pay_method, trx_id: null, amount: t.total, status: 'Pending', at, by: null })
  audit(s, a, 'order.draft', order.id, 'Draft created')
  return { ok: true, state: s, value: { order, existing: false } }
}

const ACTION_FOR: Record<OrderStatus, Action> = { Draft: 'order.draft', Confirmed: 'order.confirm', Packed: 'order.progress', Shipped: 'order.progress', Delivered: 'order.progress', Cancelled: 'order.cancel', Returned: 'order.return' }
/** The only way an order changes state. R2, R3, R8. */
export function moveOrder(state: State, a: Actor, orderId: string, to: OrderStatus): Result<Order> {
  const cur = state.orders.find(o => o.id === orderId)
  const g = guard(state, a, ACTION_FOR[to], cur, orderId); if (g) return g
  if (!NEXT[cur!.status].includes(to)) return refuse(state, a, ACTION_FOR[to], orderId, 'state', `An order cannot go from ${cur!.status} to ${to}.`)
  const s = clone(state); const o = s.orders.find(x => x.id === orderId)!; const items = itemsOf(s, orderId)
  const v = (id: string) => s.variants.find(x => x.id === id)!
  if (to === 'Confirmed') {
    const need = new Map<string, number>(); items.forEach(i => need.set(i.variant_id, (need.get(i.variant_id) ?? 0) + i.quantity))
    const short = [...need].filter(([id, q]) => available(v(id)) < q)
    if (short.length) return refuse(state, a, 'order.confirm', orderId, 'stock', `Not enough stock. ${short.map(([id, q]) => `${variantLabel(state, id)}: ${q} needed, ${available(v(id))} available`).join('; ')}. Nothing was reserved.`)
    items.forEach(i => { v(i.variant_id).reserved += i.quantity; move(s, a, v(i.variant_id), orderId, 'Reserved', i.quantity) })
    approve(s, a, 'Order confirmation', orderId)
  }
  if (to === 'Shipped') {
    if (isPrepaid(o.pay_method) && !s.payments.some(p => p.order_id === orderId && p.status === 'Verified')) return refuse(state, a, 'order.progress', orderId, 'payment', `This ${o.pay_method} order cannot ship until its payment is Verified.`)
    items.forEach(i => { v(i.variant_id).on_hand -= i.quantity; v(i.variant_id).reserved -= i.quantity; move(s, a, v(i.variant_id), orderId, 'Shipped', -i.quantity) })
    s.shipments.unshift({ id: nid(s, 'SHP'), business_id: a.business_id, order_id: orderId, courier: 'Sample courier (simulated)', status: 'In transit', at: now() })
  }
  if (to === 'Cancelled' && (o.status === 'Confirmed' || o.status === 'Packed')) items.forEach(i => { v(i.variant_id).reserved -= i.quantity; move(s, a, v(i.variant_id), orderId, 'Released', i.quantity) })
  if (to === 'Delivered' || to === 'Returned') { const sh = s.shipments.find(x => x.order_id === orderId); if (sh) sh.status = to }
  o.status = to; o.timeline.push({ status: to, at: now(), by: a.name })
  audit(s, a, ACTION_FOR[to], orderId, `Moved to ${to}`)
  return { ok: true, state: s, value: o }
}
/** R3: a return adds stock only when staff mark it resellable. */
export function markReturn(state: State, a: Actor, orderId: string, resellable: boolean): Result<Order> {
  const cur = state.orders.find(o => o.id === orderId); const g = guard(state, a, 'order.return', cur, orderId); if (g) return g
  if (cur!.status !== 'Returned' || cur!.resellable !== null) return refuse(state, a, 'order.return', orderId, 'state', 'Only a returned order that is not yet inspected can be marked.')
  const s = clone(state); const o = s.orders.find(x => x.id === orderId)!; o.resellable = resellable
  if (resellable) itemsOf(s, orderId).forEach(i => { const v = s.variants.find(x => x.id === i.variant_id)!; v.on_hand += i.quantity; move(s, a, v, orderId, 'Returned', i.quantity) })
  approve(s, a, 'Return inspection', orderId); audit(s, a, 'order.return', orderId, resellable ? 'Resellable, stock added' : 'Not resellable, stock unchanged')
  return { ok: true, state: s, value: o }
}
/** R6 */
export function submitPayment(state: State, a: Actor, orderId: string, trx: string): Result {
  const o = state.orders.find(x => x.id === orderId); const g = guard(state, a, 'payment.submit', o, orderId); if (g) return g
  const id = trx.trim().toUpperCase()
  if (!isPrepaid(o!.pay_method)) return refuse(state, a, 'payment.submit', orderId, 'input', 'This order is cash on delivery.')
  if (['Cancelled', 'Returned'].includes(o!.status)) return refuse(state, a, 'payment.submit', orderId, 'state', `A ${o!.status} order cannot take a payment.`)
  if (!/^[A-Z0-9]{6,20}$/.test(id)) return refuse(state, a, 'payment.submit', orderId, 'input', 'A transaction ID has 6 to 20 letters and digits.')
  if (state.payments.some(p => p.business_id === a.business_id && p.method === o!.pay_method && p.trx_id === id)) return refuse(state, a, 'payment.submit', orderId, 'payment', `Transaction ID ${id} was already used.`)
  if (state.payments.some(p => p.order_id === orderId && ['Submitted', 'Verified'].includes(p.status))) return refuse(state, a, 'payment.submit', orderId, 'payment', 'This order already has a payment waiting or verified.')
  const s = clone(state); s.payments.unshift({ id: nid(s, 'PAY'), business_id: a.business_id, order_id: orderId, method: o!.pay_method, trx_id: id, amount: o!.total, status: 'Submitted', at: now(), by: null })
  audit(s, a, 'payment.submit', orderId, `Submitted ${id}`); return { ok: true, state: s, value: null }
}
export function decidePayment(state: State, a: Actor, payId: string, to: 'Verified' | 'Rejected'): Result {
  const p = state.payments.find(x => x.id === payId); const g = guard(state, a, 'payment.verify', p, payId); if (g) return g
  if (p!.status !== 'Submitted') return refuse(state, a, 'payment.verify', payId, 'state', `This payment is already ${p!.status}.`)
  const s = clone(state); const q = s.payments.find(x => x.id === payId)!; q.status = to; q.by = a.name
  approve(s, a, `Payment ${to.toLowerCase()}`, payId); audit(s, a, 'payment.verify', payId, to); return { ok: true, state: s, value: null }
}
/** R7 */
export function recordCash(state: State, a: Actor, payId: string): Result {
  const p = state.payments.find(x => x.id === payId); const g = guard(state, a, 'cash.record', p, payId); if (g) return g
  const o = state.orders.find(x => x.id === p!.order_id)!
  if (p!.method !== 'Cash on delivery' || p!.status !== 'Pending') return refuse(state, a, 'cash.record', payId, 'state', 'Only pending cash on delivery can be recorded.')
  if (o.status !== 'Delivered') return refuse(state, a, 'cash.record', payId, 'state', `Cash stays Pending until the order is Delivered. It is ${o.status}.`)
  const s = clone(state); const q = s.payments.find(x => x.id === payId)!; q.status = 'Collected'; q.by = a.name
  audit(s, a, 'cash.record', payId, 'Cash collected'); return { ok: true, state: s, value: null }
}
export function adjustStock(state: State, a: Actor, variantId: string, change: number): Result {
  const v = state.variants.find(x => x.id === variantId); const g = guard(state, a, 'stock.adjust', v, variantId); if (g) return g
  if (!Number.isInteger(change) || change === 0) return refuse(state, a, 'stock.adjust', variantId, 'input', 'Enter a whole number that is not zero.')
  if (v!.on_hand + change < v!.reserved) return refuse(state, a, 'stock.adjust', variantId, 'stock', 'Stock cannot go below what is already reserved.')
  const s = clone(state); const w = s.variants.find(x => x.id === variantId)!; w.on_hand += change
  move(s, a, w, null, 'Adjusted', change); approve(s, a, `Stock adjusted by ${change}`, variantId); audit(s, a, 'stock.adjust', variantId, `Changed by ${change}`)
  return { ok: true, state: s, value: null }
}
export function approveReply(state: State, a: Actor, msgId: string): Result {
  const m = state.messages.find(x => x.id === msgId); const g = guard(state, a, 'reply.approve', m, msgId); if (g) return g
  const s = clone(state); s.messages.find(x => x.id === msgId)!.handled = 'Reply copied'
  approve(s, a, 'Customer reply', msgId); audit(s, a, 'reply.approve', msgId, 'Reply approved and copied, not sent'); return { ok: true, state: s, value: null }
}
/** Memory: only an approved usual size, for 90 days. */
export function savePreference(state: State, a: Actor, customerId: string, value: string): Result {
  const c = state.customers.find(x => x.id === customerId); const g = guard(state, a, 'memory.manage', c, customerId); if (g) return g
  if (!/^(S|M|L|XL|XXL)$/.test(value)) return refuse(state, a, 'memory.manage', customerId, 'input', 'Unknown size.')
  const s = clone(state); s.preferences = s.preferences.filter(p => !(p.customer_id === customerId && p.key === 'usual size'))
  s.preferences.unshift({ id: nid(s, 'mem'), business_id: a.business_id, customer_id: customerId, key: 'usual size', value, approved_by: a.name, expires_at: new Date(Date.now() + 90 * 864e5).toISOString() })
  audit(s, a, 'memory.manage', customerId, `Usual size ${value} saved`); return { ok: true, state: s, value: null }
}
export function deletePreference(state: State, a: Actor, id: string): Result {
  const p = state.preferences.find(x => x.id === id); const g = guard(state, a, 'memory.manage', p, id); if (g) return g
  const s = clone(state); s.preferences = s.preferences.filter(x => x.id !== id); audit(s, a, 'memory.manage', id, 'Deleted'); return { ok: true, state: s, value: null }
}

/** R9 and R10: the only way screens read records. Fields a role may not see are absent, not hidden. */
export function view(s: State, a: Actor) {
  const mine = <T extends { business_id: string }>(xs: T[]) => xs.filter(x => x.business_id === a.business_id)
  const all = can(a.role, 'orders.viewAll') || a.role === 'Inventory Staff'
  const orders = mine(s.orders).filter(o => all || o.created_by === a.id); const ids = new Set(orders.map(o => o.id)); const custs = new Set(orders.map(o => o.customer_id))
  const variants = mine(s.variants).map(({ cost, reseller_price, ...v }) => ({ ...v, price: a.role === 'Reseller' ? reseller_price : v.price, ...(can(a.role, 'cost.view') ? { cost, profit: v.price - cost } : {}) })) as (Omit<Variant, 'cost' | 'reseller_price'> & { cost?: number; profit?: number })[]
  return {
    products: mine(s.products), variants, orders, order_items: mine(s.order_items).filter(i => ids.has(i.order_id)),
    customers: mine(s.customers).filter(c => can(a.role, 'inbox.view') || custs.has(c.id)),
    messages: can(a.role, 'inbox.view') ? mine(s.messages) : [], payments: can(a.role, 'payment.view') ? mine(s.payments) : [],
    shipments: mine(s.shipments).filter(x => ids.has(x.order_id)), stock_movements: all ? mine(s.stock_movements) : [],
    preferences: can(a.role, 'inbox.view') ? mine(s.preferences).filter(p => p.expires_at > now()) : [],
    ai_runs: can(a.role, 'inbox.view') ? mine(s.ai_runs) : [], approvals: can(a.role, 'orders.viewAll') ? mine(s.approvals) : [], audit_log: can(a.role, 'orders.viewAll') ? mine(s.audit_log) : [],
  }
}
