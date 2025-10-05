import { NavLink } from 'react-router-dom'


const item = ({ isActive }) =>
`group relative flex items-center gap-3 px-3 py-2 rounded-xl transition ${
isActive
? 'bg-[#162650] text-white shadow-[0_0_0_1px_#2a3b70]'
: 'text-subtle hover:text-ink hover:bg-[#0f1e3f]'
}`


function Icon({ name }){
const cls = 'w-4 h-4 opacity-90';
switch(name){
case 'dash': return (<svg className={cls} viewBox="0 0 24 24" fill="currentColor"><path d="M4 5h16v4H4zM4 11h10v4H4zM4 17h16v2H4z"/></svg>)
case 'vv': return (<svg className={cls} viewBox="0 0 24 24" fill="currentColor"><path d="M3 7h18v2H3zm2 4h14v8H5z"/></svg>)
case 'task': return (<svg className={cls} viewBox="0 0 24 24" fill="currentColor"><path d="M9 11l3 3 5-5-1.4-1.4L12 11.2 10.4 9.6zM4 6h4V4H4v2zm0 6h4v-2H4v2zm0 6h4v-2H4v2z"/></svg>)
case 'att': return (<svg className={cls} viewBox="0 0 24 24" fill="currentColor"><path d="M3 17h18v2H3zm2-4h10v2H5zm2-4h14v2H7z"/></svg>)
case 'sent': return (<svg className={cls} viewBox="0 0 24 24" fill="currentColor"><path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"/></svg>)
case 'price':return (<svg className={cls} viewBox="0 0 24 24" fill="currentColor"><path d="M7 14h10v2H7zm0-4h10v2H7zm5-8L4 7v13h16V7L12 2z"/></svg>)
case 'inv': return (<svg className={cls} viewBox="0 0 24 24" fill="currentColor"><path d="M4 4h16v2H4zm0 4h10v2H4zm0 4h16v2H4zm0 4h10v2H4z"/></svg>)
default: return null
}
}


export default function Sidebar(){
return (
<aside className="h-screen sticky top-0 p-4 border-r border-[#1f2a44] bg-[#0d162d]">
<div className="flex items-center gap-2 px-2 pb-3 mb-3 border-b border-[#1f2a44]">
<div className="w-8 h-8 rounded-xl bg-brand-good/20 flex items-center justify-center">🗓️</div>
<div>
<div className="text-sm font-semibold leading-tight">Event ML</div>
<div className="text-[10px] text-subtle -mt-0.5">Planner Intelligence</div>
</div>
</div>
<nav className="space-y-1 text-sm">
<NavLink to="/dashboard" className={item}><Icon name="dash"/> Dashboard</NavLink>
<NavLink to="/venue-vendor" className={item}><Icon name="vv"/> Venue & Vendor</NavLink>
<NavLink to="/task-scheduling" className={item}><Icon name="task"/> Task Scheduling</NavLink>
<NavLink to="/attendance" className={item}><Icon name="att"/> Attendance</NavLink>
<NavLink to="/sentiment" className={item}><Icon name="sent"/> Sentiment</NavLink>
<NavLink to="/dynamic-pricing" className={item}><Icon name="price"/> Dynamic Pricing</NavLink>
<NavLink to="/inventory" className={item}><Icon name="inv"/> Inventory</NavLink>
</nav>
{/* <div className="mt-6 text-[11px] text-subtle px-2">v0.2 UI</div> */}
</aside>
)
}