import React, { Suspense, lazy } from 'react';
import { Routes, Route } from 'react-router-dom';
import AppErrorBoundary from './components/AppErrorBoundary';
import Navbar from './components/Navbar';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const SpendingNotifications = lazy(() => import('./pages/SpendingNotifications'));
const Expenses = lazy(() => import('./pages/Expenses'));
const SmartInsights = lazy(() => import('./pages/SmartInsights'));
const Settings = lazy(() => import('./pages/Settings'));
const ExpenseDetails = lazy(() => import('./pages/ExpenseDetails'));
const AddExpense = lazy(() => import('./pages/AddExpense'));
const EditExpense = lazy(() => import('./pages/EditExpense'));
const Login = lazy(() => import('./pages/Login'));
const Signup = lazy(() => import('./pages/Signup'));
const UploadBill = lazy(() => import('./pages/UploadBill'));
const Income = lazy(() => import('./pages/Income'));
const Goals = lazy(() => import('./pages/Goals'));
const ImportCsv = lazy(() => import('./pages/ImportCsv'));
const Categories = lazy(() => import('./pages/Categories'));
const Analytics = lazy(() => import('./pages/Analytics'));
const Landing = lazy(() => import('./pages/Landing'));
const Transactions = lazy(() => import('./pages/Transactions'));
const NotFound = lazy(() => import('./pages/NotFound'));

function PageLoading() {
  return (
    <div className="grid min-h-[50vh] place-items-center" role="status" aria-live="polite">
      <span className="loading loading-spinner loading-lg text-primary" aria-label="Loading page" />
    </div>
  );
}

const App = () => {
  return (
    <AppErrorBoundary>
    <Suspense fallback={<PageLoading />}>
    <Routes>
      <Route path="/" element={<Landing />} />
      {/* Auth Routes - no Navbar */}
      <Route path="/login" element={<Login />} />
      <Route path="/signup" element={<Signup />} />
      <Route path="/register" element={<Signup />} />

      {/* Protected Routes with Navbar */}
      <Route element={<Navbar />}>
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/transactions" element={<Transactions />} />
        <Route path="expenses" element={<Expenses />} />
        <Route path="income" element={<Income />} />
        <Route path="goals" element={<Goals />} />
        <Route path="import-csv" element={<ImportCsv />} />
        <Route path="categories" element={<Categories />} />
        <Route path="analytics" element={<Analytics />} />
        <Route path="notifications" element={<SpendingNotifications />} />
        <Route path="expenses/:id" element={<ExpenseDetails />} />
        <Route path="expenses/:id/edit" element={<EditExpense />} />
        <Route path="add-expense" element={<AddExpense />} />
        <Route path="insights" element={<SmartInsights />} />
        <Route path="settings" element={<Settings />} />
        <Route path="upload-bill" element={<UploadBill />} />
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
    </Suspense>
    </AppErrorBoundary>
  );
};

export default App;
