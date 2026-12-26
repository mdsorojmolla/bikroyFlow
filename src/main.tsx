import { Component, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import './index.css'
import { Provider } from './store'
import { AppLayout, DocLayout } from './ui'
import * as W from './pages/workspace'
import * as D from './pages/docs'

class Guard extends Component<{ children: ReactNode }, { bad: boolean }> {
  state = { bad: false }
  static getDerivedStateFromError() { return { bad: true } }
  render() { return this.state.bad ? <main className="p-8"><h1>Something went wrong</h1><p className="my-3">Your saved demo data may be damaged. Reset it to continue.</p><button className="btn" onClick={() => { localStorage.removeItem('bikroyflow-demo-v1'); location.reload() }}>Reset demo</button></main> : this.props.children }
}
createRoot(document.getElementById('root')!).render(<Guard><Provider><BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '') || '/'}><Routes>
  <Route path="/app" element={<AppLayout />}><Route index element={<W.Dashboard />} /><Route path="inbox" element={<W.Inbox />} /><Route path="orders" element={<W.Orders />} /><Route path="products" element={<W.Products />} /><Route path="payments" element={<W.Payments />} /><Route path="insights" element={<W.Insights />} /><Route path="agents" element={<W.Agents />} /></Route>
  <Route element={<DocLayout />}><Route index element={<D.Landing />} /><Route path="features" element={<D.Features />} /><Route path="demo-user" element={<D.DemoUser />} /><Route path="demo-admin" element={<D.DemoAdmin />} /><Route path="admin" element={<D.Admin />} /><Route path="data" element={<D.Data />} /><Route path="security" element={<D.Security />} /><Route path="architecture" element={<D.Architecture />} /><Route path="presentation" element={<D.Presentation />} /><Route path="pitchdeck" element={<D.Pitch />} /><Route path="launch" element={<D.Launch />} /><Route path="audit" element={<D.Audit />} /><Route path="prompt" element={<D.Prompt />} /><Route path="*" element={<D.NotFound />} /></Route>
</Routes></BrowserRouter></Provider></Guard>)
