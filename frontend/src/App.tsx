import React from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { I18nProvider } from './context/i18nContext';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';

import { Home } from './pages/Home';
import { ReportIssue } from './pages/ReportIssue';
import { TrackIssue } from './pages/TrackIssue';
import { StaffDashboard } from './pages/StaffDashboard';
import { AnalyticsDashboard } from './pages/AnalyticsDashboard';
import { Login } from './pages/Login';
import { Register } from './pages/Register';

export const App: React.FC = () => {
  return (
    <AuthProvider>
      <I18nProvider>
        <Router>
          <div className="min-h-screen bg-slate-950 text-slate-100 font-sans flex flex-col selection:bg-teal-500 selection:text-slate-950">
            <Navbar />
            <main className="flex-1">
              <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/report" element={<ReportIssue />} />
                <Route path="/track" element={<TrackIssue />} />
                <Route path="/staff" element={<StaffDashboard />} />
                <Route path="/analytics" element={<AnalyticsDashboard />} />
                <Route path="/login" element={<Login />} />
                <Route path="/register" element={<Register />} />
              </Routes>
            </main>
            <Footer />
          </div>
        </Router>
      </I18nProvider>
    </AuthProvider>
  );
};

export default App;
