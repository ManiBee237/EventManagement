import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import App from "./App.jsx";
import VenueVendor from "./pages/VenueVendor.jsx";
import TaskScheduling from "./pages/TaskScheduling.jsx";
import  Attendance from "./pages/Attendance.jsx";
import DynamicPricing from "./pages/DynamicPricing.jsx";

import { AppStateProvider } from "./store/appState.jsx";
import "./index.css";
import Dashboard from "./pages/Dashboard.jsx";
import Sentiment from "./pages/Sentiment.jsx";
import Inventory from "./pages/Inventory.jsx";

ReactDOM.createRoot(document.getElementById("root")).render(
  <AppStateProvider>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<App />}>
          <Route path="venue-vendor" element={<VenueVendor />} />
          <Route path="dashboard" element={<Dashboard />} />
          <Route path="task-scheduling" element={<TaskScheduling />} />
          <Route path="attendance" element={<Attendance />} />
          <Route path="sentiment" element={<Sentiment />} />
          <Route path="inventory" element={<Inventory />} />
          <Route path="dynamic-pricing" element={<DynamicPricing />} />
        </Route>
      </Routes>
    </BrowserRouter>
  </AppStateProvider>
);
