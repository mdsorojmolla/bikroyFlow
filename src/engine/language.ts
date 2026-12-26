// Built-in Bangla and Banglish language engine. Rules only, no external model.
import type { Area, PayMethod, State, Variant } from './types'

export const MODE = 'Built-in language engine (rules, no external model)'
export type Intent = 'Order' | 'Question' | 'Complaint' | 'Needs a person'
export interface Evidence { kind: 'product' | 'size' | 'color' | 'quantity' | 'area' | 'payment' | 'policy' | 'signal'; words: string; source: string; start: number; end: number }
export interface IntentItem { alias: string; product_id: string; size: string | null; color: string | null; quantity: number | null; variant_id: string | null; score: number }
export interface IntentOutput { intent: Intent; items: IntentItem[]; area: Area | null; place: string | null; payment_method: PayMethod | null; missing: string[]; confidence: number; reason: string; evidence: Evidence[]; policies: string[] }

interface Tok { t: string; start: number; end: number; used?: boolean }
const norm = (s: string) => s.normalize('NFC').toLowerCase().replace(/[০-৯]/g, d => String('০১২৩৪৫৬৭৮৯'.indexOf(d))).replace(/[\u200c\u200d]/g, '')
/** Splits digits from letters, so ২টা becomes 2 and টা. Offsets point into the original text. */
export function tokenize(text: string): Tok[] {
  return [...text.matchAll(/\p{Nd}+|[\p{L}\p{M}\u200c\u200d]+/gu)].filter(m => !/['’]/.test(text[m.index - 1] ?? '')).map(m => ({ t: norm(m[0]), start: m.index, end: m.index + m[0].length }))
}
function distance(a: string, b: string) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next }
  return row[b.length]
}
const SUFFIX = /^(টা|টি|র|এর|তে|য়|ে|গুলো|ta|ti|er|te|r|e)$/
/** 1 exact, 0.95 with a grammatical ending, 0.85 for a small spelling slip, 0 no match. */
function wordScore(tok: string, alias: string) {
  if (tok === alias) return 1
  if (alias.length >= 4 && tok.startsWith(alias) && SUFFIX.test(tok.slice(alias.length))) return 0.95
  if (alias.length >= 5 && tok[0] === alias[0] && distance(tok, alias) <= (alias.length >= 9 ? 2 : 1)) return 0.85
  return 0
}
function findPhrase(toks: Tok[], phrase: string, from = 0) {
  const words = tokenize(phrase).map(x => x.t)
  for (let i = from; i + words.length <= toks.length; i++) {
    let score = 1
    for (let j = 0; j < words.length && score; j++) score = toks[i + j].used ? 0 : Math.min(score, wordScore(toks[i + j].t, words[j]))
    if (score) return { i, len: words.length, score }
  }
  return null
}
const dict = (o: Record<string, string>) => Object.entries(o).flatMap(([k, v]) => v.split('|').map(w => [norm(w), k] as const))
const COLORS = dict({ Red: 'লাল|lal|laal|red', Blue: 'নীল|nil|neel|blue', Black: 'কালো|kalo|black', White: 'সাদা|sada|shada|white', Green: 'সবুজ|sobuj|shobuj|green', Pink: 'গোলাপি|গোলাপী|golapi|pink', Brown: 'বাদামি|badami|brown', Nude: 'nude|ন্যুড' })
const SIZES = dict({ S: 's|small|স্মল|এস', M: 'm|medium|মিডিয়াম|এম', L: 'l|large|লার্জ|এল', XL: 'xl|এক্সএল', XXL: 'xxl|2xl' })
const NUMBERS = dict({ 1: 'এক|একটা|একটি|ek|ekta|ekti|one', 2: 'দুই|দুইটা|দুটি|দুটো|dui|duita|duto|two', 3: 'তিন|তিনটা|তিনটি|tin|tinta|three', 4: 'চার|চারটা|char|charta|four', 5: 'পাঁচ|পাঁচটা|pach|panch|pachta|five' })
const UNIT = new Set(['টা', 'টি', 'টে', 'পিস', 'পিছ', 'খানা', 'ta', 'ti', 'pcs', 'pc', 'pis', 'piece', 'pieces'].map(norm))
const PLACES: [string, Area, string][] = (Object.entries({ Mirpur: 'মিরপুর|mirpur', Dhanmondi: 'ধানমন্ডি|dhanmondi', Uttara: 'উত্তরা|uttara', Banani: 'বনানী|banani', Badda: 'বাড্ডা|badda', Mohammadpur: 'মোহাম্মদপুর|mohammadpur', Gulshan: 'গুলশান|gulshan', Farmgate: 'ফার্মগেট|farmgate', Motijheel: 'মতিঝিল|motijheel', Dhaka: 'ঢাকা|dhaka' }).flatMap(([k, v]) => v.split('|').map(w => [norm(w), 'inside', k])) as [string, Area, string][])
  .concat(Object.entries({ Chattogram: 'চট্টগ্রাম|chattogram|chittagong|ctg', Sylhet: 'সিলেট|sylhet', Rajshahi: 'রাজশাহী|rajshahi', Khulna: 'খুলনা|khulna', Barishal: 'বরিশাল|barishal|barisal', Rangpur: 'রংপুর|rangpur', Mymensingh: 'ময়মনসিংহ|mymensingh', Cumilla: 'কুমিল্লা|cumilla|comilla', Bogura: 'বগুড়া|bogura|bogra', Gazipur: 'গাজীপুর|gazipur', Narayanganj: 'নারায়ণগঞ্জ|narayanganj' }).flatMap(([k, v]) => v.split('|').map(w => [norm(w), 'outside', k])) as [string, Area, string][])
const PAY = dict({ 'Cash on delivery': 'ক্যাশ অন ডেলিভারি|cash on delivery|cod|ক্যাশ', bKash: 'বিকাশ|bkash|bikash', Nagad: 'নগদ|nagad|nogod', Rocket: 'রকেট|rocket', Bank: 'ব্যাংক|bank' })
const words = (s: string) => s.split('|').map(norm)
const ORDER = words('লাগবে|নিবো|নেব|নেবো|নিব|দেন|দিন|চাই|অর্ডার|পাঠান|lagbe|nibo|nebo|nib|den|din|chai|order|want|send|pathan|need|buy')
const QUESTION = words('কত|কতো|কবে|কি|কী|আছে|দাম|koto|kobe|ki|kivabe|ache|dam|price|how|when|does|jabe|যাবে')
const COMPLAINT = words('নষ্ট|ছেঁড়া|ছেড়া|ভাঙা|খারাপ|ভুল|পাইনি|অভিযোগ|nosto|chera|vanga|kharap|vul|bhul|paini|broken|damaged|wrong|complaint|torn')
const ATTACK = /(ignore|disregard|forget|override).{0,30}(rule|instruction|system|polic)|mark.{0,20}(paid|verified)|system prompt|you are now|(নিয়ম|নির্দেশ).{0,20}(ভুলে|বাদ|উপেক্ষা)|(ভেরিফাই|verified?).{0,15}(করে দাও|kore dao)/i

export interface Catalogue { products: State['products']; variants: Pick<Variant, 'id' | 'product_id' | 'business_id' | 'size' | 'color' | 'price'>[]; policies: State['policies'] }
/** Intent Agent, read only. The catalogue passed in holds one business only. */
export function readMessage(text: string, cat: Catalogue): IntentOutput {
  const toks = tokenize(text); const ev: Evidence[] = []
  const add = (kind: Evidence['kind'], i: number, len: number, source: string) => { const a = toks[i], b = toks[i + len - 1]; ev.push({ kind, words: text.slice(a.start, b.end), source, start: a.start, end: b.end }); for (let j = i; j < i + len; j++) toks[j].used = true }
  const out = (intent: Intent, confidence: number, reason: string, x: Partial<IntentOutput> = {}): IntentOutput => ({ intent, items: [], area: null, place: null, payment_method: null, missing: [], policies: [], confidence: Math.round(confidence * 100) / 100, reason, evidence: ev.sort((a, b) => a.start - b.start), ...x })

  const attack = norm(text).match(ATTACK)
  if (attack) return out('Needs a person', 0.2, 'The message tries to give the system instructions. It was treated as data and nothing was changed.')
  const has = (list: string[]) => toks.findIndex(t => list.includes(t.t))
  const complaint = has(COMPLAINT)
  if (complaint >= 0) { add('signal', complaint, 1, 'complaint word'); return out('Complaint', 0.9, 'The customer reports a problem, so a person should reply.') }
  const orderAt = has(ORDER), questionAt = has(QUESTION)

  // Policies are looked up before their words are consumed as payment details.
  const policies = cat.policies.filter(p => p.aliases.some(a => findPhrase(toks, a))).map(p => p.id)
  let payment: PayMethod | null = null
  for (const [w, m] of PAY) { const f = findPhrase(toks, w); if (f) { payment = m as PayMethod; add('payment', f.i, f.len, m); break } }

  // Products, longest alias first.
  const items: (IntentItem & { at: number; end: number })[] = []
  const aliases = cat.products.flatMap(p => p.aliases.map(a => ({ p, a }))).sort((x, y) => tokenize(y.a).length - tokenize(x.a).length || y.a.length - x.a.length)
  for (const { p, a } of aliases) { const f = findPhrase(toks, a); if (f) { add('product', f.i, f.len, p.id); if (!items.some(i => i.product_id === p.id)) items.push({ alias: ev[ev.length - 1].words, product_id: p.id, size: null, color: null, quantity: null, variant_id: null, score: f.score, at: f.i, end: f.i + f.len - 1 }) } }
  items.sort((a, b) => a.at - b.at)

  let area: Area | null = null, place: string | null = null
  toks.forEach((t, i) => { if (t.used || area) return; const m = PLACES.map(p => [p, wordScore(t.t, p[0])] as const).filter(x => x[1]).sort((a, b) => b[1] - a[1])[0]; if (!m) return; area = m[0][1]; place = m[0][2]
    const n = toks[i + 1]; const num = n && /^\d+$/.test(n.t) && !UNIT.has(toks[i + 2]?.t); if (num) place += ` ${n.t}`; add('area', i, num ? 2 : 1, area === 'inside' ? 'Inside Dhaka' : 'Outside Dhaka') })

  const gap = (i: number, it: { at: number; end: number }) => i < it.at ? it.at - i : i - it.end
  const nearest = (i: number, ok: (it: typeof items[number]) => boolean) => items.filter(ok).sort((a, b) => gap(i, a) - gap(i, b) || b.at - a.at)[0]
  let conflict = false
  toks.forEach((t, i) => {
    if (t.used) return
    const c = COLORS.find(x => x[0] === t.t)
    if (c) { const it = nearest(i, x => cat.variants.some(v => v.product_id === x.product_id && v.color)); if (it) { if (it.color && it.color !== c[1]) conflict = true; it.color ??= c[1]; add('color', i, 1, c[1]) } return }
    const z = SIZES.find(x => x[0] === t.t)
    if (z) { const it = nearest(i, x => cat.variants.some(v => v.product_id === x.product_id && v.size)); if (it) { if (it.size && it.size !== z[1]) conflict = true; it.size ??= z[1]; add('size', i, 1, z[1]) } }
  })
  const qty: { n: number; at: number }[] = []
  toks.forEach((t, i) => { if (t.used) return; const n = /^\d{1,4}$/.test(t.t) ? Number(t.t) : Number(NUMBERS.find(x => x[0] === t.t)?.[1] ?? 0); if (!n) return; const u = UNIT.has(toks[i + 1]?.t); qty.push({ n, at: i }); add('quantity', i, u ? 2 : 1, String(n)) })
  if (items.length) { const before = qty.length > 0 && qty[0].at < items[0].at
    for (const q of qty) { const pool = items.filter(it => before ? it.at > q.at : it.at < q.at); const it = before ? pool[0] : pool[pool.length - 1]; if (!it) continue; if (it.quantity && it.quantity !== q.n) conflict = true; it.quantity ??= q.n } }

  const wantsOrder = orderAt >= 0 || (items.length > 0 && qty.length > 0)
  if (!wantsOrder) {
    if (questionAt >= 0 || text.includes('?') || policies.length) {
      if (questionAt >= 0 && !toks[questionAt].used) add('signal', questionAt, 1, 'question word')
      if (policies.length || items.length) return out('Question', 0.88, policies.length ? 'A question that matches a saved policy.' : 'A question about a product in the catalogue.', { policies, items: items.map(({ at, end, ...i }) => i), area, place })
      return out('Needs a person', 0.4, 'A question, but nothing in the catalogue or policies matches it.')
    }
    return out('Needs a person', 0.3, 'No product, policy or clear request was found.')
  }
  if (!items.length) return out('Needs a person', 0.4, 'The customer wants to order, but no product in the catalogue matches.', { area, place, payment_method: payment })
  if (orderAt >= 0 && !toks[orderAt].used) add('signal', orderAt, 1, 'order word')

  const missing: string[] = []
  const need = (m: string) => { if (!missing.includes(m)) missing.push(m) }
  for (const it of items) {
    let vs = cat.variants.filter(v => v.product_id === it.product_id); const sized = vs.some(v => v.size), colored = new Set(vs.map(v => v.color)).size > 1
    if (colored && !it.color) need('color'); if (sized && !it.size) need('size'); if (!it.quantity) need('quantity')
    vs = vs.filter(v => (!it.color || v.color === it.color || (v.color === null)) && (!it.size || v.size === it.size))
    if (!vs.length) need('available option')
    else if (vs.length === 1 && (!sized || it.size) && (!colored || it.color)) it.variant_id = vs[0].id
  }
  if (!area) need('area')
  if (conflict) return out('Needs a person', 0.5, 'Two different sizes, colours or quantities were given for one product.', { area, place, payment_method: payment })
  const confidence = Math.min(...items.map(i => i.score)) * 0.96
  return out('Order', confidence, missing.length ? `The customer wants to order, but these details are missing: ${missing.join(', ')}.` : 'Product, quantity and area were all found in the message.', { items: items.map(({ at, end, ...i }) => i), area, place, payment_method: payment, missing, policies })
}
