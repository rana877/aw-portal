import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, ProtectedRoute } from './context/AuthContext';
import Navbar from './components/layout/Navbar';
import LoginPage from './pages/LoginPage';
import ClientListPage from './pages/ClientListPage';
import ClientFormPage from './pages/ClientFormPage';
import ClientDetailPage from './pages/ClientDetailPage';
import ReportFormPage from './pages/ReportFormPage';
import ReportHistoryPage from './pages/ReportHistoryPage';
import { Toaster } from 'react-hot-toast';

function App() {
  return (
    <Router>
      <AuthProvider>
        <div className="min-h-screen bg-slate-50 flex flex-col font-sans">
          {/* Global Navbar - hides automatically when not logged in */}
          <Navbar />
          
          {/* Main App Container */}
          <main className="flex-grow">
            <Routes>
              {/* Login route */}
              <Route path="/login" element={<LoginPage />} />

              {/* Root redirect to clients dashboard */}
              <Route 
                path="/" 
                element={
                  <ProtectedRoute>
                    <Navigate to="/clients" replace />
                  </ProtectedRoute>
                } 
              />

              {/* Clients registry dashboard */}
              <Route 
                path="/clients" 
                element={
                  <ProtectedRoute>
                    <ClientListPage />
                  </ProtectedRoute>
                } 
              />

              {/* Add new client profile settings */}
              <Route 
                path="/clients/new" 
                element={
                  <ProtectedRoute>
                    <ClientFormPage />
                  </ProtectedRoute>
                } 
              />

              {/* Client demographic & accounts advisor console */}
              <Route 
                path="/clients/:id" 
                element={
                  <ProtectedRoute>
                    <ClientDetailPage />
                  </ProtectedRoute>
                } 
              />

              {/* Edit existing client profile */}
              <Route 
                path="/clients/:id/edit" 
                element={
                  <ProtectedRoute>
                    <ClientFormPage />
                  </ProtectedRoute>
                } 
              />

              {/* Create/resume quarterly report wizard */}
              <Route 
                path="/clients/:id/report/new" 
                element={
                  <ProtectedRoute>
                    <ReportFormPage />
                  </ProtectedRoute>
                } 
              />

              {/* Historical archive & compiling log */}
              <Route 
                path="/clients/:id/reports" 
                element={
                  <ProtectedRoute>
                    <ReportHistoryPage />
                  </ProtectedRoute>
                } 
              />

              {/* Fallback route */}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </main>
        </div>
        
        {/* Toast alerts system */}
        <Toaster 
          position="top-right" 
          toastOptions={{
            duration: 4000,
            style: {
              background: '#0F172A',
              color: '#FFFFFF',
              fontSize: '13px',
              fontWeight: '600',
              borderRadius: '10px',
              padding: '12px 16px',
              boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05)',
            },
            success: {
              iconTheme: {
                primary: '#10B981',
                secondary: '#FFFFFF',
              },
            },
            error: {
              iconTheme: {
                primary: '#EF4444',
                secondary: '#FFFFFF',
              },
            },
          }} 
        />
      </AuthProvider>
    </Router>
  );
}

export default App;
