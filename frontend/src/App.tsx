import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { DashboardLayout } from './layouts/DashboardLayout';
import { OverviewPage } from './pages/OverviewPage';
import { LiveForecastPage } from './pages/LiveForecastPage';
import { DemandExplorerPage } from './pages/DemandExplorerPage';
import { PeakLoadPage } from './pages/PeakLoadPage';
import { ModelInsightsPage } from './pages/ModelInsightsPage';
import { WhatIfSimulatorPage } from './pages/WhatIfSimulatorPage';
import { PredictionHistoryPage } from './pages/PredictionHistoryPage';
import { ReportsPage } from './pages/ReportsPage';
import { AboutPage } from './pages/AboutPage';

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<DashboardLayout />}>
          <Route index element={<OverviewPage />} />
          <Route path="forecast" element={<LiveForecastPage />} />
          <Route path="explorer" element={<DemandExplorerPage />} />
          <Route path="peak-load" element={<PeakLoadPage />} />
          <Route path="model-insights" element={<ModelInsightsPage />} />
          <Route path="simulator" element={<WhatIfSimulatorPage />} />
          <Route path="history" element={<PredictionHistoryPage />} />
          <Route path="reports" element={<ReportsPage />} />
          <Route path="about" element={<AboutPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;
