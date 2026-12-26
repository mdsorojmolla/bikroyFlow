import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { seed } from './engine/seed'
import { view } from './engine/rules'
import type { Actor, Result, Role, State } from './engine/types'

const KEY = 'bikroyflow-demo-v1'
interface Saved { state: State; biz: string; role: Role; tour: number }
const fresh = (): Saved => ({ state: seed(), biz: 'rongdhonu', role: 'Owner', tour: -1 })
function load(): Saved { try { const x = JSON.parse(localStorage.getItem(KEY) ?? '') as Saved; if (x.state?.orders && x.state?.variants && x.role && x.biz) return x } catch { /* first visit, or storage blocked */ } return fresh() }
export interface Toast { ok: boolean; text: string; n: number }
interface Ctx extends Saved { actor: Actor; v: ReturnType<typeof view>; toast: Toast | null; clearToast: () => void; act: <T>(fn: (s: State, a: Actor) => Result<T>, ok?: string | ((v: T) => string)) => Result<T>; setRole: (r: Role) => void; setBiz: (b: string) => void; setTour: (n: number) => void; reset: (o?: Partial<Saved>) => void }
const C = createContext<Ctx>(null!)
export const useApp = () => useContext(C)
export const actorOf = (s: State, biz: string, role: Role): Actor => { const m = s.members.find(x => x.business_id === biz && x.role === role)!; return { id: m.id, name: m.name, role: m.role, business_id: m.business_id } }

export function Provider({ children }: { children: ReactNode }) {
  const [saved, set] = useState(load); const live = useRef(saved); const [toast, setToast] = useState<Toast | null>(null)
  const put = useCallback((x: Saved) => { live.current = x; set(x); try { localStorage.setItem(KEY, JSON.stringify(x)) } catch { /* the demo still works in memory */ } }, [])
  const say = (ok: boolean, text: string) => setToast({ ok, text, n: Date.now() })
  useEffect(() => { if (!toast?.ok) return; const t = setTimeout(() => setToast(null), 5000); return () => clearTimeout(t) }, [toast])
  // The latest state is read from the ref, so a double click cannot run twice on old data.
  const act: Ctx['act'] = (fn, ok) => { const cur = live.current; const r = fn(cur.state, actorOf(cur.state, cur.biz, cur.role)); put({ ...cur, state: r.state }); if (!r.ok) say(false, r.error); else if (ok) say(true, typeof ok === 'string' ? ok : ok(r.value)); return r }
  const actor = actorOf(saved.state, saved.biz, saved.role)
  const v = useMemo(() => view(saved.state, actor), [saved])
  return <C.Provider value={{ ...saved, actor, v, toast, clearToast: () => setToast(null), act, setRole: role => { put({ ...live.current, role }); setToast(null) }, setBiz: biz => { put({ ...live.current, biz }); setToast(null) }, setTour: tour => put({ ...live.current, tour }), reset: o => { put({ ...fresh(), ...o }); say(true, 'Sample data was reset.') } }}>{children}</C.Provider>
}
