import { getAccessToken } from '../lib/authToken';
import React, { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, Pencil, RefreshCw, Trash2 } from 'lucide-react';
import api from '../lib/axios';
import { toast } from 'react-hot-toast';
import { formatCurrency } from '../utils/formatCurrency.js';
import { formatInPreferredTimeZone } from '../utils/localDate.js';

const ingestionSourceLabels = {
  MANUAL: 'Manual Entry',
  CSV: 'CSV Import',
  RECEIPT: 'Receipt OCR',
  ACCOUNT_AGGREGATOR: 'Account Aggregator',
  SMS: 'SMS Import',
};

function formatExpenseDate(value) {
  if (!value) return '—';
  return formatInPreferredTimeZone(value, { day: 'numeric', month: 'long', year: 'numeric' });
}

const ExpenseDetails = () => {
  const navigate = useNavigate();
  const { id } = useParams();

  const [expense, setExpense] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [retryKey, setRetryKey] = useState(0);
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const token = getAccessToken();
    if (!token) {
      navigate('/login');
      return () => controller.abort();
    }
    const fetchExpense = async () => {
      setLoading(true);
      setLoadError('');
      setExpense(null);
      try {
        const response = await api.get(`/expenses/${id}`, {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        if (!controller.signal.aborted) setExpense(response.data);
      } catch (error) {
        if (!controller.signal.aborted) {
          if (error.response?.status === 401) navigate('/login', { replace: true });
          else setLoadError(error.response?.data?.message || 'Expense details could not be loaded. Check your connection and retry.');
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    fetchExpense();
    return () => controller.abort();
  }, [id, navigate, retryKey]);

  const handleEdit = () => {
    navigate(`/expenses/${id}/edit`);
  };

  const handleDeleteConfirmed = async () => {
    if (deleting) return;
    setDeleting(true);
    setDeleteError('');
    try {
      const token = getAccessToken();
      await api.delete(`/expenses/${id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      toast.success('Expense deleted!');
      navigate(-1);
    } catch (error) {
      setDeleteError(error.response?.data?.message || 'Expense could not be deleted. Retry when the service is available.');
    } finally { setDeleting(false); }
  };

  if (loading) {
    return <div className="text-center text-lg py-10">Loading expense details...</div>;
  }

  if (loadError || !expense) {
    return <main className="mx-auto max-w-3xl space-y-5">
      <button onClick={() => navigate(-1)} className="btn btn-sm btn-ghost flex items-center gap-2"><ArrowLeft size={18} /> Back</button>
      <section role="alert" className="trac-panel flex flex-col items-start gap-4 p-5 sm:flex-row sm:items-center sm:justify-between"><p className="flex items-start gap-2 text-sm"><AlertTriangle size={17} className="mt-0.5 shrink-0 text-warning" />{loadError || 'Expense not found.'}</p><button type="button" className="btn btn-sm" onClick={() => setRetryKey((value) => value + 1)}><RefreshCw size={15} /> Retry</button></section>
    </main>;
  }

  return (
    <main className="mx-auto max-w-3xl space-y-5">
      <button
        onClick={() => navigate(-1)}
        className="btn btn-sm btn-ghost mb-6 flex items-center gap-2"
      >
        <ArrowLeft size={18} /> Back
      </button>

      <header><p className="trac-eyebrow">Transactions</p><h2 className="mt-2 text-3xl font-semibold tracking-tight">Expense details</h2><p className="mt-2 text-sm text-base-content/60">Review this recorded expense.</p></header>

      <div className="trac-panel space-y-4 p-5 sm:p-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <DetailItem label="Title" value={expense.title} />
          <DetailItem label="Amount" value={formatCurrency(expense.amount, expense.currency || localStorage.getItem('currency') || 'INR')} />
          <DetailItem label="Date" value={formatExpenseDate(expense.date)} />
          <DetailItem label="Merchant" value={expense.merchant || '—'} />
          <DetailItem label="Payment Method" value={expense.paymentMethod || '—'} />
          <DetailItem label="Category" value={expense.category} />
          <DetailItem label="Group" value={expense.group || 'Ungrouped'} />
          <DetailItem label="Added via" value={ingestionSourceLabels[expense.ingestionSource] || expense.inputMode || '—'} />
          {expense.notes && <DetailItem label="Notes" value={expense.notes} />}
        </div>

        <div className="flex gap-4 pt-4">
          <button onClick={handleEdit} className="btn btn-outline btn-primary flex gap-2">
            <Pencil size={18} /> Edit
          </button>
          <button onClick={() => { setDeleteError(''); setShowModal(true); }} className="btn btn-outline btn-error flex gap-2">
            <Trash2 size={18} /> Delete
          </button>
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50">
          <div role="dialog" aria-modal="true" aria-labelledby="delete-expense-title" className="bg-base-100 rounded-lg shadow-lg p-6 w-[90%] max-w-md space-y-4">
            <h3 id="delete-expense-title" className="text-xl font-bold text-error">Confirm Deletion</h3>
            <p>Are you sure you want to delete this expense?</p>
            {deleteError && <p role="alert" className="alert alert-error py-2 text-sm">{deleteError}</p>}
            <div className="flex justify-end gap-3 pt-2">
              <button
                onClick={() => setShowModal(false)}
                className="btn btn-sm btn-ghost"
                disabled={deleting}
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteConfirmed}
                className="btn btn-sm btn-error"
                disabled={deleting}
              >
                {deleting ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
};

const DetailItem = ({ label, value }) => (
  <div className="flex flex-col">
    <span className="text-sm text-base-content/60">{label}</span>
    <span className="text-base font-medium">{value}</span>
  </div>
);

export default ExpenseDetails;
