import { getAccessToken } from '../lib/authToken';
import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Save } from 'lucide-react';
import axios from '../lib/axios';
import toast from 'react-hot-toast';
import { formatTransactionDateInput } from '../utils/localDate';

const EditExpense = () => {
  const { id } = useParams();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    title: '',
    amount: '',
    date: '',
    merchant: '',
    paymentMethod: '',
    notes: '',
    category: '',
    customCategory: '',
    group: 'Ungrouped',
    customGroup: ''
  });

  const [categories, setCategories] = useState([]);
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [categoryError, setCategoryError] = useState('');
  const [groupError, setGroupError] = useState('');
  const [loadingCategories, setLoadingCategories] = useState(false);
  const [loadingGroups, setLoadingGroups] = useState(false);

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
      try {
        const res = await axios.get(`/expenses/${id}`, {
          signal: controller.signal,
          headers: {
            Authorization: `Bearer ${token}`
          }
        });

        const data = res.data;

        // Format date and amount
        const formattedDate = formatTransactionDateInput(data.date);

        setForm({
          ...data,
          date: formattedDate,
          amount: String(data.amount),
          customCategory: '',
          group: data.group || 'Ungrouped',
          customGroup: ''
        });
      } catch (err) {
        if (!controller.signal.aborted) setLoadError(err.response?.data?.message || 'Expense could not be loaded.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };

    fetchExpense();
    return () => controller.abort();
  }, [id, navigate]);

  const fetchCategories = useCallback(async () => {
    setLoadingCategories(true);
    try {
      const token = getAccessToken();
      if (!token) return;
      const { data } = await axios.get('/meta/categories', { headers: { Authorization: `Bearer ${token}` } });
      const sorted = data.filter(c => c !== 'Custom').sort((a, b) => a.localeCompare(b));
      setCategories([...sorted, 'Custom']);
      setCategoryError('');
    } catch {
      setCategoryError('Categories could not be loaded. Retry, or keep the current category.');
    } finally {
      setLoadingCategories(false);
    }
  }, []);

  const fetchGroups = useCallback(async () => {
    setLoadingGroups(true);
    try {
      const token = getAccessToken();
      if (!token) return;
      const { data } = await axios.get('/meta/groups', { headers: { Authorization: `Bearer ${token}` } });
      const sorted = data.filter(g => g !== 'Ungrouped' && g !== 'Custom').sort((a, b) => a.localeCompare(b));
      setGroups(['Ungrouped', ...sorted, 'Custom']);
      setGroupError('');
    } catch {
      setGroupError('Groups could not be loaded. Retry, or keep the current group.');
    } finally {
      setLoadingGroups(false);
    }
  }, []);

  useEffect(() => { fetchCategories(); }, [fetchCategories]);
  useEffect(() => { fetchGroups(); }, [fetchGroups]);

  const handleInputChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const token = getAccessToken();

    const finalCategory = form.category === 'Custom' ? form.customCategory : form.category;
    const finalGroup = form.group === 'Custom' ? form.customGroup : form.group;

    const updatedExpense = {
      ...form,
      amount: parseFloat(form.amount),
      category: finalCategory,
      group: finalGroup === 'Ungrouped' ? null : finalGroup,
      date: form.date
    };

    setSaving(true);
    try {
      if (form.category === 'Custom') await axios.post('/meta/categories', { name: form.customCategory }, { headers: { Authorization: `Bearer ${token}` } });
      if (form.group === 'Custom') await axios.post('/meta/groups', { name: form.customGroup }, { headers: { Authorization: `Bearer ${token}` } });
      await axios.put(`/expenses/${id}`, updatedExpense, {
        headers: {
          Authorization: `Bearer ${token}`
        }
      });

      toast.success('Expense updated!');
      navigate(-1);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Expense could not be updated.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="grid min-h-64 place-items-center" role="status">Loading expense…</div>;
  if (loadError) return <main className="mx-auto max-w-3xl space-y-4"><div role="alert" className="alert alert-error">{loadError}</div><button className="btn btn-ghost" onClick={() => navigate(-1)}><ArrowLeft size={16} /> Back to expenses</button></main>;

  return (
    <main className="mx-auto max-w-3xl space-y-6">
      <button
        onClick={() => navigate(-1)}
        className="btn btn-sm btn-ghost mb-4 flex items-center gap-2"
      >
        <ArrowLeft size={18} /> Back
      </button>

      <header><p className="trac-eyebrow">Transactions</p><h2 className="mt-2 text-3xl font-semibold tracking-tight">Edit expense</h2><p className="mt-2 text-sm text-base-content/60">Update the saved transaction details.</p></header>

      <form onSubmit={handleSubmit} className="trac-panel space-y-4 p-5 sm:p-7">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="form-control"><span className="label-text mb-1">Expense title</span>
          <input
            type="text"
            name="title"
            value={form.title}
            onChange={handleInputChange}
            placeholder="Title"
            className="input input-bordered w-full rounded-xl"
            required
          /></label>

          <label className="form-control"><span className="label-text mb-1">Amount ({form.currency || localStorage.getItem('currency') || 'INR'})</span>
          <input
            type="number"
            step="0.01"
            name="amount"
            value={form.amount}
            onChange={handleInputChange}
            placeholder={`Amount (${form.currency || localStorage.getItem('currency') || 'INR'})`}
            className="input input-bordered w-full rounded-xl"
            required
          /></label>

          <label className="form-control"><span className="label-text mb-1">Purchase date</span>
          <input
            type="date"
            name="date"
            value={form.date}
            onChange={handleInputChange}
            className="input input-bordered w-full rounded-xl"
            required
          /></label>

          <label className="form-control"><span className="label-text mb-1">Merchant</span>
          <input
            type="text"
            name="merchant"
            value={form.merchant}
            onChange={handleInputChange}
            placeholder="Merchant"
            className="input input-bordered w-full rounded-xl"
          /></label>

          <label className="form-control"><span className="label-text mb-1">Payment method</span>
          <input
            type="text"
            name="paymentMethod"
            value={form.paymentMethod}
            onChange={handleInputChange}
            placeholder="Payment Method"
            className="input input-bordered w-full rounded-xl"
          /></label>

          <div className="form-control">
            <span className="label-text mb-1">Category</span>
            <select
              name="category"
              value={form.category}
              onChange={handleInputChange}
              className="select select-bordered w-full rounded-xl"
              required
            >
              <option value="" disabled>Select Category</option>
              {form.category && !categories.includes(form.category) && <option value={form.category}>{form.category} (current)</option>}
              {categories.map((cat) => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
            {categoryError && <div className="mt-2 text-sm text-error" role="alert">{categoryError} <button type="button" className="link link-hover" disabled={loadingCategories} onClick={fetchCategories}>{loadingCategories ? 'Retrying…' : 'Retry'}</button></div>}

            {form.category === 'Custom' && (
              <input
                type="text"
                name="customCategory"
                value={form.customCategory}
                onChange={handleInputChange}
                placeholder="Enter custom category"
                className="input input-bordered w-full mt-2"
                required
              />
            )}
          </div>
          
          <div className="form-control">
            <span className="label-text mb-1">Group</span>
            <select
              name="group"
              value={form.group}
              onChange={handleInputChange}
              className="select select-bordered w-full rounded-xl"
            >
              {form.group && !groups.includes(form.group) && <option value={form.group}>{form.group} (current)</option>}
              {groups.map((grp) => (
                <option key={grp} value={grp}>{grp === 'Ungrouped' ? 'No Group (Optional)' : grp}</option>
              ))}
            </select>
            {groupError && <div className="mt-2 text-sm text-error" role="alert">{groupError} <button type="button" className="link link-hover" disabled={loadingGroups} onClick={fetchGroups}>{loadingGroups ? 'Retrying…' : 'Retry'}</button></div>}

            {form.group === 'Custom' && (
              <input
                type="text"
                name="customGroup"
                value={form.customGroup}
                onChange={handleInputChange}
                placeholder="Enter custom group"
                className="input input-bordered w-full mt-2"
              />
            )}
          </div>
        </div>

        <label className="form-control"><span className="label-text mb-1">Notes (optional)</span><textarea name="notes" value={form.notes || ''} onChange={handleInputChange} maxLength={500} rows={3} className="textarea textarea-bordered w-full rounded-xl" placeholder="Add a note for future reference" /></label>

        <button type="submit" disabled={saving} className="btn btn-primary mt-4 w-full gap-2 rounded-xl sm:w-auto">
          {saving ? <span className="loading loading-spinner loading-sm" /> : <Save size={18} />} Save Changes
        </button>
      </form>
    </main>
  );
};

export default EditExpense;
