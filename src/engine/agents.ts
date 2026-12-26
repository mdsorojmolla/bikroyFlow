// Orchestrator in plain code: Intent, then Order, then a person, then the engine.
import type { Actor, AiRun, Policy, Result, State } from './types'
import { available, calcTotal, can, createDraft, variantLabel } from './rules'
import { MODE, readMessage, type Catalogue, type IntentOutput } from './language'

export const catalogueFor = (s: State, business_id: string): Catalogue => ({ products: s.products.filter(p => p.business_id === business_id), variants: s.variants.filter(v => v.business_id === business_id), policies: s.policies.filter(p => p.business_id === business_id) })
/** Every AI output passes through here before anything uses it. */
export function checkIntent(o: IntentOutput, cat: Catalogue): string | null {
  if (!['Order', 'Question', 'Complaint', 'Needs a person'].includes(o.intent)) return 'Unknown intent.'
  if (typeof o.confidence !== 'number' || !(o.confidence >= 0 && o.confidence <= 1)) return 'Confidence is outside 0 to 1.'
  if (!o.reason || o.reason.split(/\s+/).length >= 30) return 'The reason is missing or too long.'
  for (const i of o.items) {
    if (!cat.products.some(p => p.id === i.product_id)) return 'A product is not in this business catalogue.'
    if (i.variant_id && !cat.variants.some(v => v.id === i.variant_id && v.product_id === i.product_id)) return 'A variant is not in this business catalogue.'
    if (i.quantity !== null && (!Number.isInteger(i.quantity) || i.quantity < 1 || i.quantity > 500)) return 'A quantity is not between 1 and 500.'
  }
  if (o.confidence < 0.7) return `Confidence ${o.confidence} is below 0.7.`
  return null
}
const BN: Record<string, string> = { size: 'কোন সাইজ লাগবে', color: 'কোন রঙ লাগবে', quantity: 'কয়টা লাগবে', area: 'ডেলিভারির ঠিকানা কোথায়', 'available option': '' }
const bnNum = (n: number) => n.toLocaleString('en-IN').replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[+d])
export function askReply(o: IntentOutput, cat: Catalogue, usualSize?: string) {
  const parts = o.missing.filter(m => BN[m]).map(m => BN[m])
  const options = o.items.map(i => { const vs = cat.variants.filter(v => v.product_id === i.product_id && (!i.color || v.color === i.color)); const sizes = [...new Set(vs.map(v => v.size).filter(Boolean))]; const colors = [...new Set(cat.variants.filter(v => v.product_id === i.product_id).map(v => v.color).filter(Boolean))]
    const bits = [o.missing.includes('size') || o.missing.includes('available option') ? sizes.length ? `সাইজ আছে: ${sizes.join(', ')}` : '' : '', o.missing.includes('color') || (o.missing.includes('available option') && !sizes.length) ? `রঙ আছে: ${colors.join(', ')}` : ''].filter(Boolean); return bits.length ? `${i.alias} (${bits.join('; ')})` : '' }).filter(Boolean)
  return `ধন্যবাদ আপু/ভাইয়া। ${o.missing.includes('available option') ? 'আপনি যেটি চেয়েছেন সেটি এখন নেই। ' : ''}${options.join(', ')}${options.length ? '। ' : ''}${parts.length ? `অনুগ্রহ করে জানাবেন, ${parts.join(' এবং ')}?` : 'কোনটি নেবেন জানাবেন?'}${usualSize && o.missing.includes('size') ? ` আগের মতো ${usualSize} সাইজ দেব?` : ''}`
}
export interface RunValue { intent: IntentOutput; problem: string | null; reply: string | null; order_id: string | null; existing: boolean; sources: string[]; assumed: string[] }
/** Runs the trail for one message. It can create a draft or a question, never a confirmed order. */
export function processMessage(state: State, a: Actor, msgId: string): Result<RunValue> {
  const msg = state.messages.find(m => m.id === msgId)
  if (!msg) return { ok: false, state, error: 'Message not found.', code: 'input' }
  if (msg.business_id !== a.business_id) return { ok: false, state, error: 'This record belongs to another business.', code: 'tenant' }
  if (!can(a.role, 'order.draft')) return { ok: false, state, error: `Permission refused. ${a.role} cannot use the inbox.`, code: 'permission' }
  const cat = catalogueFor(state, a.business_id), intent = readMessage(msg.text, cat), problem = checkIntent(intent, cat)
  const sources = [...new Set([...intent.items.map(i => i.product_id), ...intent.policies])]
  let s = structuredClone(state)
  const log = (agent: string, output: unknown, check: string) => { const r: AiRun = { id: `run-${++s.seq}`, business_id: a.business_id, agent, mode: MODE, input_id: msgId, sources, output: JSON.stringify(output), check, approver: null, at: new Date().toISOString() }; s.ai_runs.unshift(r) }
  log('Intent Agent', { intent: intent.intent, items: intent.items, area: intent.area, payment_method: intent.payment_method, missing: intent.missing, confidence: intent.confidence, reason: intent.reason, evidence: intent.evidence.map(e => `${e.words} > ${e.source}`) }, problem ? `Needs a person: ${problem}` : 'Passed')
  const value: RunValue = { intent, problem, reply: null, order_id: null, existing: false, sources, assumed: [] }
  const prior = state.orders.find(o => o.business_id === a.business_id && o.message_id === msgId)
  if (!prior && (problem || intent.intent !== 'Order')) {
    if (!problem && intent.intent === 'Question') value.reply = answer(intent, cat.policies, state)
    return { ok: true, state: s, value }
  }
  if (!prior && intent.missing.length) {
    const pref = state.preferences.find(p => p.business_id === a.business_id && p.customer_id === msg.customer_id && p.key === 'usual size' && p.expires_at > new Date().toISOString())
    value.reply = askReply(intent, cat, pref?.value); log('Order Agent', { question: value.reply }, 'Passed: one question, no order'); return { ok: true, state: s, value }
  }
  if (!intent.payment_method) value.assumed.push('Payment was not stated, so cash on delivery is assumed. Check it before approving.')
  const items = intent.items.map(i => ({ variant_id: i.variant_id!, quantity: i.quantity! }))
  items.forEach(i => { const v = state.variants.find(x => x.id === i.variant_id); if (v && available(v) < i.quantity) value.assumed.push(`${variantLabel(state, v.id)}: only ${available(v)} available, so approval will be refused.`) })
  const r = createDraft(s, a, { message_id: msgId, items, area: intent.area ?? 'inside', place: intent.place ?? '', pay_method: intent.payment_method ?? 'Cash on delivery' })
  if (!r.ok) return r
  s = structuredClone(r.state); value.order_id = r.value.order.id; value.existing = r.value.existing
  log('Order Agent', { order_id: value.order_id, total: r.value.order.total, existing: value.existing }, value.existing ? 'Passed: existing order opened' : 'Passed: draft waiting for a person')
  return { ok: true, state: s, value }
}
function answer(o: IntentOutput, policies: Policy[], s: State) {
  const p = o.policies.map(id => policies.find(x => x.id === id)!.reply_bn)
  const prices = p.length ? [] : o.items.map(i => { const v = s.variants.find(x => x.product_id === i.product_id && (!i.color || x.color === i.color)); return v ? `${i.alias}: ${bnNum(v.price)} টাকা।` : '' })
  return `ধন্যবাদ। ${[...p, ...prices].join(' ')}`
}
export const statusReply = (id: string, status: string, total: number) => ({ Draft: `আপনার অর্ডার ${id} যাচাই করা হচ্ছে।`, Confirmed: `আপনার অর্ডার ${id} নিশ্চিত হয়েছে। মোট ${bnNum(total)} টাকা।`, Packed: `আপনার অর্ডার ${id} প্যাক করা হয়েছে।`, Shipped: `আপনার অর্ডার ${id} পাঠানো হয়েছে।`, Delivered: `আপনার অর্ডার ${id} পৌঁছে গেছে। ধন্যবাদ!`, Cancelled: `আপনার অর্ডার ${id} বাতিল হয়েছে।`, Returned: `আপনার অর্ডার ${id} ফেরত এসেছে।` } as Record<string, string>)[status]

const DAY = 864e5
export function metrics(s: State, business_id: string) {
  const orders = s.orders.filter(o => o.business_id === business_id), active = orders.filter(o => !['Draft', 'Cancelled', 'Returned'].includes(o.status))
  const today = active.filter(o => Date.now() - Date.parse(o.created_at) < DAY)
  const sold = new Map<string, { qty: number; orders: string[] }>()
  active.forEach(o => s.order_items.filter(i => i.order_id === o.id).forEach(i => { const p = s.variants.find(v => v.id === i.variant_id)!.product_id; const e = sold.get(p) ?? { qty: 0, orders: [] }; e.qty += i.quantity; if (!e.orders.includes(o.id)) e.orders.push(o.id); sold.set(p, e) }))
  const top = [...sold].sort((a, b) => b[1].qty - a[1].qty)[0]
  const low = s.variants.filter(v => v.business_id === business_id && available(v) <= v.low_at)
  const waiting = s.payments.filter(p => p.business_id === business_id && p.status === 'Submitted')
  return { sales_today: today.reduce((t, o) => t + o.total, 0), orders_today: today.map(o => o.id), low: low.map(v => ({ id: v.id, label: variantLabel(s, v.id), available: available(v) })), drafts: orders.filter(o => o.status === 'Draft').map(o => o.id), waiting: { ids: waiting.map(p => p.id), amount: waiting.reduce((t, p) => t + p.amount, 0) }, top: top ? { product: s.products.find(p => p.id === top[0])!.name, qty: top[1].qty, orders: top[1].orders } : null }
}
export interface Finding { title: string; text: string; records: string[]; link: string }
/** Insight Agent: may only repeat numbers the engine calculated. */
export function insights(m: ReturnType<typeof metrics>): Finding[] {
  const tk = (n: number) => `BDT ${n.toLocaleString('en-IN')}`
  return [
    m.waiting.ids.length ? { title: 'Payments are waiting for a check', text: `${m.waiting.ids.length} payments worth ${tk(m.waiting.amount)} are Submitted. Their orders cannot ship until an Owner decides.`, records: m.waiting.ids, link: '/app/payments' } : { title: 'Sales in the last 24 hours', text: `${m.orders_today.length} approved orders came to ${tk(m.sales_today)}.`, records: m.orders_today, link: '/app/orders' },
    m.low.length ? { title: 'Some stock is low', text: `${m.low.length} variants are at or below their low mark. Lowest: ${[...m.low].sort((a, b) => a.available - b.available).slice(0, 2).map(l => `${l.label} (${l.available} available)`).join(', ')}.`, records: m.low.map(l => l.id), link: '/app/products' } : { title: 'Drafts to approve', text: `${m.drafts.length} drafts are waiting.`, records: m.drafts, link: '/app/orders' },
    m.top ? { title: `${m.top.product} sells most`, text: `${m.top.qty} units in ${m.top.orders.length} orders that were approved and not cancelled or returned.`, records: m.top.orders, link: '/app/orders' } : { title: 'No sales yet', text: 'No approved orders exist yet.', records: [], link: '/app/orders' },
  ]
}
export { calcTotal }
