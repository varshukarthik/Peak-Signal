import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { DashboardLayout } from './layouts/DashboardLayout';
import { OverviewPage } from './pages/OverviewPage';
import { PortfolioPage } from './pages/PortfolioPage';
import { LiveForecastPage } from './pages/LiveForecastPage';
import { DemandExplorerPage } from './pages/DemandExplorerPage';
import { PeakLoadPage } from './pages/PeakLoadPage';
import { WhatIfSimulatorPage } from './pages/WhatIfSimulatorPage';
import { ModelInsightsPage } from './pages/ModelInsightsPage';
import { PredictionHistoryPage } from './pages/PredictionHistoryPage';
import { ReportsPage } from './pages/ReportsPage';
import { AboutPage } from './pages/AboutPage';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<DashboardLayout />}>
          <Route path="/" element={<OverviewPage />} />
          <Route path="/portfolio" element={<PortfolioPage />} />
          <Route path="/forecast" element={<LiveForecastPage />} />
          <Route path="/explorer" element={<DemandExplorerPage />} />
          <Route path="/peak-load" element={<PeakLoadPage />} />
          <Route path="/simulator" element={<WhatIfSimulatorPage />} />
          <Route path="/model-insights" element={<ModelInsightsPage />} />
          <Route path="/history" element={<PredictionHistoryPage />} />
          <Route path="/reports" element={<ReportsPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
