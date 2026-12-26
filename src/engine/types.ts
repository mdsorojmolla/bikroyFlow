export type Role = 'Owner' | 'Sales Staff' | 'Inventory Staff' | 'Reseller'
export type OrderStatus = 'Draft' | 'Confirmed' | 'Packed' | 'Shipped' | 'Delivered' | 'Cancelled' | 'Returned'
export type PayMethod = 'bKash' | 'Nagad' | 'Rocket' | 'Bank' | 'Cash on delivery'
export type PayStatus = 'Submitted' | 'Verified' | 'Rejected' | 'Pending' | 'Collected'
export type Area = 'inside' | 'outside'

export interface Business { id: string; name: string; kind: string }
export interface Member { id: string; business_id: string; name: string; role: Role }
export interface Product { id: string; business_id: string; name: string; aliases: string[] }
export interface Variant { id: string; business_id: string; product_id: string; sku: string; size: string | null; color: string | null; price: number; reseller_price: number; cost: number; on_hand: number; reserved: number; low_at: number }
export interface Customer { id: string; business_id: string; name: string; phone: string; area: string }
export interface Message { id: string; business_id: string; customer_id: string; channel: string; text: string; at: string; order_id: string | null; handled: string | null }
export interface TimelineEntry { status: string; at: string; by: string }
export interface Order { id: string; business_id: string; customer_id: string; message_id: string | null; status: OrderStatus; area: Area; place: string; pay_method: PayMethod; subtotal: number; discount: number; delivery: number; total: number; created_at: string; created_by: string; timeline: TimelineEntry[]; resellable: boolean | null }
export interface OrderItem { id: string; business_id: string; order_id: string; variant_id: string; quantity: number; price: number }
export interface StockMovement { id: string; business_id: string; variant_id: string; order_id: string | null; kind: 'Reserved' | 'Released' | 'Shipped' | 'Returned' | 'Adjusted'; quantity: number; at: string; by: string }
export interface Payment { id: string; business_id: string; order_id: string; method: PayMethod; trx_id: string | null; amount: number; status: PayStatus; at: string; by: string | null }
export interface Shipment { id: string; business_id: string; order_id: string; courier: string; status: string; at: string }
export interface Policy { id: string; business_id: string; topic: string; text: string; reply_bn: string; aliases: string[] }
export interface Approval { id: string; business_id: string; action: string; target: string; by: string; role: Role; at: string }
export interface Preference { id: string; business_id: string; customer_id: string; key: string; value: string; approved_by: string; expires_at: string }
export interface AiRun { id: string; business_id: string; agent: string; mode: string; input_id: string; sources: string[]; output: string; check: string; approver: string | null; at: string }
export interface AuditEntry { id: string; business_id: string; at: string; actor: string; action: string; target: string; result: string }

export interface State {
  businesses: Business[]; members: Member[]; products: Product[]; variants: Variant[]; customers: Customer[]
  messages: Message[]; orders: Order[]; order_items: OrderItem[]; stock_movements: StockMovement[]; payments: Payment[]
  shipments: Shipment[]; policies: Policy[]; preferences: Preference[]; ai_runs: AiRun[]; approvals: Approval[]; audit_log: AuditEntry[]
  seq: number
}
/** Who is acting. Every engine call receives one, and it is checked every time. */
export interface Actor { id: string; name: string; role: Role; business_id: string }
export type Result<T = unknown> = { ok: true; state: State; value: T } | { ok: false; state: State; error: string; code: 'permission' | 'tenant' | 'stock' | 'state' | 'payment' | 'input' }
