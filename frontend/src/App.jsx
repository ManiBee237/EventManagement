import { Routes, Route, Navigate } from 'react-router-dom'
import Layout from './components/Layout'
import Dashboard from './pages/Dashboard'
import VenueVendor from './pages/VenueVendor'
import TaskScheduling from './pages/TaskScheduling'
import Attendance from './pages/Attendance'
import Sentiment from './pages/Sentiment'
import DynamicPricing from './pages/DynamicPricing'
import Inventory from './pages/Inventory'


export default function App(){
return (
<Layout>
<Routes>
<Route path="/" element={<Navigate to="/dashboard" replace />} />
<Route path="/dashboard" element={<Dashboard/>} />
<Route path="/venue-vendor" element={<VenueVendor/>} />
<Route path="/task-scheduling" element={<TaskScheduling/>} />
<Route path="/attendance" element={<Attendance/>} />
<Route path="/sentiment" element={<Sentiment/>} />
<Route path="/dynamic-pricing" element={<DynamicPricing/>} />
<Route path="/inventory" element={<Inventory/>} />
<Route path="*" element={<div className="p-6">Not Found</div>} />
</Routes>
</Layout>
)
}