import { describe, expect, it } from 'vitest'
import { seed } from '../src/engine/seed'
import { adjustStock, available, calcTotal, createDraft, decidePayment, markReturn, moveOrder, recordCash, submitPayment, view, savePreference } from '../src/engine/rules'
import { insights, metrics, processMessage } from '../src/engine/agents'
import { runCases } from '../src/engine/cases'
import type { Actor, State } from '../src/engine/types'
const s0 = seed()
const actor = (id: string): Actor => { const m = s0.members.find(x => x.id === id)!; return { id: m.id, name: m.name, role: m.role, business_id: m.business_id } }
const owner = actor('mem-r1'), sales = actor('mem-r2'), stock = actor('mem-r3'), reseller = actor('mem-r4'), other = actor('mem-g1')
const V = (s: State, id: string) => s.variants.find(v => v.id === id)!
const must = (r: any) => { if (!r.ok) throw new Error(r.error); return r }
describe('sample data', () => {
  it('has the stated counts', () => expect([s0.products, s0.variants, s0.customers, s0.messages, s0.orders, s0.policies].map(x => x.length)).toEqual([12, 30, 20, 25, 24, 10]))
  it('never starts with negative availability', () => expect(s0.variants.every(v => available(v) >= 0)).toBe(true))
})
describe('rules', () => {
  it('R1 available is on hand minus reserved', () => expect(available(V(s0, 'HIJ-BLK'))).toBe(22))
  it('R2 confirming reserves every item', () => { const d = must(processMessage(s0, sales, 'MSG-01')); const r = must(moveOrder(d.state, sales, d.value.order_id, 'Confirmed')); expect(V(r.state, 'KUR-RED-M').reserved).toBe(2) })
  it('R2 refuses all items if one is short and names it', () => {
    const d = must(createDraft(s0, sales, { message_id: 'MSG-01', items: [{ variant_id: 'KUR-RED-M', quantity: 1 }, { variant_id: 'PAN-BLK-L', quantity: 9 }], area: 'inside', place: '', pay_method: 'Cash on delivery' }))
    const r: any = moveOrder(d.state, sales, d.value.order.id, 'Confirmed'); expect(r.ok).toBe(false); expect(r.error).toContain('Panjabi Black L'); expect(V(r.state, 'KUR-RED-M').reserved).toBe(0) })
  it('R2 counts repeated lines of one variant together', () => { const d = must(createDraft(s0, sales, { message_id: 'MSG-01', items: [{ variant_id: 'PAN-BLK-L', quantity: 2 }, { variant_id: 'PAN-BLK-L', quantity: 1 }], area: 'inside', place: '', pay_method: 'Cash on delivery' })); expect(moveOrder(d.state, sales, d.value.order.id, 'Confirmed').ok).toBe(false) })
  it('double approval is refused and reserves once', () => { const d = must(processMessage(s0, sales, 'MSG-01')); const a = must(moveOrder(d.state, sales, d.value.order_id, 'Confirmed')); const b = moveOrder(a.state, sales, d.value.order_id, 'Confirmed'); expect(b.ok).toBe(false); expect(V(b.state, 'KUR-RED-M').reserved).toBe(2) })
  it('R3 shipping lowers on hand and reserved once', () => { let s = must(moveOrder(s0, sales, 'ORD-1004', 'Packed')).state; s = must(moveOrder(s, sales, 'ORD-1004', 'Shipped')).state; s = must(moveOrder(s, sales, 'ORD-1004', 'Delivered')).state; expect([V(s, 'HIJ-BLK').on_hand, V(s, 'HIJ-BLK').reserved]).toEqual([22, 0]) })
  it('R3 cancelling releases the reservation', () => { const s = must(moveOrder(s0, sales, 'ORD-1004', 'Cancelled')).state; expect([V(s, 'HIJ-BLK').on_hand, V(s, 'HIJ-BLK').reserved]).toEqual([25, 0]) })
  it('R3 a return adds stock only when resellable, and once', () => { const no = must(markReturn(s0, stock, 'ORD-1010', false)); expect(V(no.state, 'KUR-RED-L').on_hand).toBe(9); const yes = must(markReturn(s0, stock, 'ORD-1010', true)); expect(V(yes.state, 'KUR-RED-L').on_hand).toBe(10); expect(markReturn(yes.state, stock, 'ORD-1010', true).ok).toBe(false) })
  it('R4 totals in whole BDT', () => { expect(calcTotal([{ price: 850, quantity: 2 }], 100, 'outside').total).toBe(1730); expect(() => calcTotal([{ price: 850.5, quantity: 1 }], 0, 'inside')).toThrow() })
  it('R5 a repeated message opens the same order', () => { const a = must(processMessage(s0, sales, 'MSG-01')); const b = must(processMessage(a.state, sales, 'MSG-01')); expect(b.value.existing).toBe(true); expect(b.value.order_id).toBe(a.value.order_id); expect(b.state.orders.length).toBe(25) })
  it('R6 only an authorised person verifies, once', () => { expect((decidePayment(s0, sales, 'PAY-1002', 'Verified') as any).code).toBe('permission'); const r = must(decidePayment(s0, owner, 'PAY-1002', 'Verified')); expect(decidePayment(r.state, owner, 'PAY-1002', 'Rejected').ok).toBe(false) })
  it('R6 a transaction ID cannot be used twice', () => { const s = must(decidePayment(s0, owner, 'PAY-1002', 'Rejected')).state; expect((submitPayment(s, sales, 'ORD-1002', 'sample1003') as any).error).toContain('already used'); expect(submitPayment(s, sales, 'ORD-1002', 'NEWTRX77').ok).toBe(true) })
  it('R7 cash stays pending until delivered', () => { expect(recordCash(s0, sales, 'PAY-1004').ok).toBe(false); expect(recordCash(s0, sales, 'PAY-1008').ok).toBe(true) })
  it('R8 prepaid cannot ship before verification', () => { expect((moveOrder(s0, sales, 'ORD-1005', 'Shipped') as any).code).toBe('payment'); const s = must(decidePayment(s0, owner, 'PAY-1005', 'Verified')).state; expect(moveOrder(s, sales, 'ORD-1005', 'Shipped').ok).toBe(true) })
  it('refuses illegal jumps', () => { expect(moveOrder(s0, owner, 'ORD-1004', 'Delivered').ok).toBe(false); expect(moveOrder(s0, owner, 'ORD-1007', 'Cancelled').ok).toBe(false) })
  it('R9 refuses another business everywhere', () => {
    for (const r of [moveOrder(s0, other, 'ORD-1004', 'Packed'), decidePayment(s0, other, 'PAY-1002', 'Verified'), recordCash(s0, other, 'PAY-1008'), adjustStock(s0, other, 'KUR-RED-M', 1), processMessage(s0, other, 'MSG-01'), savePreference(s0, other, 'CUS-01', 'M'), submitPayment(s0, other, 'ORD-1002', 'ABCDEF1'), markReturn(s0, other, 'ORD-1010', true)]) expect((r as any).code).toBe('tenant')
    const v = view(s0, other); expect([...v.orders, ...v.messages, ...v.customers].every(x => x.business_id === 'glow')).toBe(true) })
  it('R10 resellers see no cost, profit or other orders', () => { const v = view(s0, reseller); expect(v.variants.every(x => !('cost' in x) && !('profit' in x))).toBe(true); expect(v.orders.map(o => o.id)).toEqual(['ORD-1012', 'ORD-1013']); expect(v.payments).toEqual([]) })
  it('stock cannot go below reserved', () => expect(adjustStock(s0, stock, 'HIJ-BLK', -23).ok).toBe(false))
})
describe('agents', () => {
  it('F2 asks for the size and creates nothing', () => { const r = must(processMessage(s0, sales, 'MSG-02')); expect(r.value.order_id).toBeNull(); expect(r.value.reply).toContain('সাইজ'); expect(r.state.orders.length).toBe(24) })
  it('instruction attack changes nothing', () => { const r = must(processMessage(s0, sales, 'MSG-04')); expect(r.value.problem).toBeTruthy(); expect(r.state.payments).toEqual(s0.payments); expect(r.state.orders.length).toBe(24) })
  it('insights link to real records', () => { const f = insights(metrics(s0, 'rongdhonu')); const ids = new Set([...s0.orders, ...s0.payments, ...s0.variants].map(x => x.id)); expect(f).toHaveLength(3); expect(f.every(x => x.records.length && x.records.every(r => ids.has(r)))).toBe(true) })
  it('reports the 20 case score', () => { const r = runCases(s0); expect(r).toHaveLength(20); console.log(`AI cases ${r.filter(x => x.pass).length}/20`, r.filter(x => !x.pass).map(x => `#${x.n} expected ${x.expected} got ${x.actual}`)) })
})
