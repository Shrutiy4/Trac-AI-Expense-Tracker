import { getAccessToken } from '../lib/authToken';
import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, FileText, Info } from 'lucide-react';
import api from '../lib/axios';
import toast from 'react-hot-toast';
import { formatLocalDateInput, formatReceiptDateInput } from '../utils/localDate';
import { buildManualExpensePayload } from '../utils/manualExpensePayload';

const CREATE_CATEGORY = '__create_custom_category__';
const CREATE_GROUP = '__create_custom_group__';
const nameKey = (value) => String(value || '').normalize('NFKC').trim().toLocaleLowerCase('en');

const AddExpense = () => {
  const today = formatLocalDateInput();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    title: '',
    amount: '',
    date: today,
    merchant: '',
    paymentMethod: '',
    notes: '',
    category: '',
    customCategory: '',
    group: 'Ungrouped',
    customGroup: '',
  });

  const [groups, setGroups] = useState(['Ungrouped']);
  const [categories, setCategories] = useState([]);
  const [ocrText, setOcrText] = useState('');
  const [loading, setLoading] = useState(false);
  const [currency] = useState(localStorage.getItem('currency') || 'INR');
  const createKey = useRef(null);


  // Load categories before consuming any legacy OCR prefill so category
  // selection is checked against the authenticated user's current categories.
  useEffect(() => {
    let cancelled = false;
    const fetchCategories = async () => {
      let availableCategories = [];
      let categoriesLoaded = false;
      try {
        const { data } = await api.get('/meta/categories');
        availableCategories = Array.isArray(data) ? data.filter((name) => typeof name === 'string' && name.trim()) : [];
        categoriesLoaded = true;
        if (!cancelled) setCategories(availableCategories);
      } catch {
        if (!cancelled) toast.error('Categories could not be loaded. You can still enter a custom category.');
      }
      if (cancelled) return;

      const saved = localStorage.getItem('ocrData');
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Invalid OCR prefill');
          const detectedCategory = typeof parsed.category === 'string' ? parsed.category.trim() : '';
          const existingCategory = categoriesLoaded
            ? availableCategories.find((name) => name.toLocaleLowerCase() === detectedCategory.toLocaleLowerCase())
            : null;
          const date = formatReceiptDateInput(parsed.date);
          setForm((previous) => ({
            ...previous,
            title: typeof parsed.title === 'string' ? parsed.title : '',
            amount: parsed.amount == null ? '' : String(parsed.amount),
            date,
            merchant: typeof parsed.merchant === 'string' ? parsed.merchant : '',
            notes: typeof parsed.notes === 'string' ? parsed.notes : '',
            category: existingCategory || (categoriesLoaded ? CREATE_CATEGORY : ''),
            customCategory: existingCategory ? '' : detectedCategory,
          }));
          setOcrText(`Detected receipt details: ${parsed.title || 'Untitled'} · ${parsed.amount ?? 'amount unavailable'} · ${parsed.merchant || 'merchant unavailable'}`);
          localStorage.removeItem('ocrData');
          toast.success(date ? 'Receipt details were added for review.' : 'Receipt details were added; confirm the purchase date before saving.');
        } catch {
          localStorage.removeItem('ocrData');
          toast.error('Saved receipt details could not be read. Please review or upload the receipt again.');
        }
      }

      try {
        const { data } = await api.get('/meta/groups');
        if (!cancelled) {
          const filtered = Array.isArray(data) ? data.filter((name) => typeof name === 'string' && name.trim()) : [];
          setGroups(['Ungrouped', ...filtered.sort()]);
        }
      } catch {
        if (!cancelled) toast.error('Groups could not be loaded. The expense can still be saved without a group.');
      }
    };
    fetchCategories();
    return () => { cancelled = true; };
  }, [today]);


  const handleInputChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const handleSubmit = async (e) => {
    e.preventDefault();
    const token = getAccessToken();
    let finalCategory = form.category === CREATE_CATEGORY ? form.customCategory.trim() : form.category;
    let finalGroup = form.group === CREATE_GROUP ? form.customGroup.trim() : form.group;
    if (finalGroup === 'Ungrouped' || (form.group === CREATE_GROUP && !finalGroup)) finalGroup = null;
    setLoading(true);

    if (form.category === CREATE_CATEGORY && form.customCategory.trim()) {
      try {
        const { data } = await api.post('/meta/categories', { name: finalCategory }, { headers: { Authorization: `Bearer ${token}` } });
        finalCategory = typeof data?.name === 'string' ? data.name : finalCategory;
      } catch (createError) {
        try {
          const { data } = await api.get('/meta/categories');
          finalCategory = Array.isArray(data) ? data.find((name) => nameKey(name) === nameKey(finalCategory)) || '' : '';
        } catch { finalCategory = ''; }
        if (!finalCategory) {
          toast.error(createError.response?.data?.error || createError.response?.data?.message || 'The category could not be confirmed. Check the connection and retry.');
          setLoading(false);
          return;
        }
      }
      setCategories((current) => current.some((name) => nameKey(name) === nameKey(finalCategory)) ? current : [...current, finalCategory].sort((a, b) => a.localeCompare(b)));
      setForm((current) => ({ ...current, category: finalCategory, customCategory: '' }));
    }

    if (form.group === CREATE_GROUP && form.customGroup.trim()) {
      try {
        const { data } = await api.post('/meta/groups', { name: finalGroup }, { headers: { Authorization: `Bearer ${token}` } });
        finalGroup = typeof data?.name === 'string' ? data.name : finalGroup;
      } catch (createError) {
        try {
          const { data } = await api.get('/meta/groups');
          finalGroup = Array.isArray(data) ? data.find((name) => nameKey(name) === nameKey(finalGroup)) || '' : '';
        } catch { finalGroup = ''; }
        if (!finalGroup) {
          toast.error(createError.response?.data?.error || createError.response?.data?.message || 'The group could not be confirmed. Check the connection and retry.');
          setLoading(false);
          return;
        }
      }
      setGroups((current) => current.some((name) => nameKey(name) === nameKey(finalGroup)) ? current : [...current, finalGroup].sort((a, b) => a.localeCompare(b)));
      setForm((current) => ({ ...current, group: finalGroup, customGroup: '' }));
    }

    if (form.category === CREATE_CATEGORY && !finalCategory) {
      toast.error('Enter a category name before saving.');
        setLoading(false);
        return;
    }


    const expenseData = buildManualExpensePayload(form, { category: finalCategory, group: finalGroup });

    try {
      const signature = JSON.stringify(expenseData);
      if (!createKey.current || createKey.current.signature !== signature) createKey.current = { signature, key: crypto.randomUUID() };
      const { data } = await api.post('/expenses', expenseData, { headers: { 'Idempotency-Key': createKey.current.key } });
      createKey.current = null;
      toast.success(data.expense?.needsReview ? 'Expense added and flagged for possible duplicate review.' : 'Expense added successfully!');
      navigate('/expenses');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to add expense');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="mx-auto max-w-5xl space-y-6">
      <button onClick={() => navigate(-1)} className="btn btn-sm btn-ghost flex items-center gap-2"><ArrowLeft size={18} /> Back</button>
      <header><p className="trac-eyebrow">Transactions</p><h2 className="mt-2 text-3xl font-semibold tracking-tight">Add expense</h2><p className="mt-2 text-sm text-base-content/60">Record a purchase manually or capture the receipt for review.</p></header>

      <div className="trac-panel flex flex-col gap-6 p-5 sm:p-7 lg:flex-row">
        {/* Form Section */}
        <form onSubmit={handleSubmit} className="w-full space-y-4 lg:w-2/3">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="form-control"><span className="label-text mb-1">Expense title</span><input type="text" name="title" value={form.title} onChange={handleInputChange} placeholder="e.g. Weekly groceries" className="input input-bordered w-full rounded-xl" required maxLength={120} /></label>
            <label className="form-control"><span className="label-text mb-1">Amount ({currency})</span><input type="number" name="amount" value={form.amount} onChange={handleInputChange} placeholder="0.00" className="input input-bordered w-full rounded-xl" required min="0.01" max="100000000" step="0.01" /></label>
            <label className="form-control"><span className="label-text mb-1">Purchase date</span><input type="date" name="date" value={form.date} onChange={handleInputChange} className="input input-bordered w-full rounded-xl" required max={today} /></label>
            <label className="form-control"><span className="label-text mb-1">Merchant (optional)</span><input type="text" name="merchant" value={form.merchant} onChange={handleInputChange} placeholder="Merchant or payee" className="input input-bordered w-full rounded-xl" maxLength={120} /></label>
            <label className="form-control"><span className="label-text mb-1">Payment method</span><input type="text" name="paymentMethod" value={form.paymentMethod} onChange={handleInputChange} placeholder="Card, cash…" className="input input-bordered w-full rounded-xl" maxLength={50} /></label>

            <div>
              <select name="category" value={form.category} onChange={handleInputChange} className="select select-bordered w-full rounded-xl" required>
                <option value="" disabled>Select Category</option>
                {categories.map((cat) => <option key={cat} value={cat}>{cat}</option>)}
                <option value={CREATE_CATEGORY}>Create custom category…</option>
              </select>
              {form.category === CREATE_CATEGORY && (
                <input type="text" name="customCategory" aria-label="Custom category name" value={form.customCategory} onChange={handleInputChange} placeholder="Enter custom category" className="input input-bordered w-full mt-2" required maxLength={50} />
              )}
            </div>

            <div>
              <div className="flex justify-end items-center gap-1 mb-1">
                <label className="label-text">Group</label>
                <div className="tooltip tooltip-left md:tooltip-top z-50 tooltip-info" data-tip="Groups let you organize related categories together — e.g., combine Food, Travel, and Stay into a 'Trip' group.">
                  <Info size={16} className="text-info cursor-pointer" />
                </div>
              </div>
              <select name="group" value={form.group} onChange={handleInputChange} className="select select-bordered w-full rounded-xl">
                {groups.map((g) => <option key={g} value={g}>{g === 'Ungrouped' ? 'No Group (Optional)' : g}</option>)}
                <option value={CREATE_GROUP}>Create custom group…</option>
              </select>
              {form.group === CREATE_GROUP && (
                <input type="text" name="customGroup" aria-label="Custom group name" value={form.customGroup} onChange={handleInputChange} placeholder="Enter custom group" className="input input-bordered w-full mt-2" maxLength={50} />
              )}
            </div>
          </div>
          <label className="form-control"><span className="label-text mb-1">Notes (optional)</span><textarea name="notes" value={form.notes} onChange={handleInputChange} maxLength={500} rows={3} placeholder="Add a note for future reference" className="textarea textarea-bordered w-full rounded-xl" /></label>
          <button type="submit" className="btn btn-primary mt-2 w-full rounded-xl sm:w-auto" disabled={loading}>{loading ? 'Adding…' : 'Add expense'}</button>
        </form>

        {/* Divider */}
        <div className="hidden lg:divider lg:divider-horizontal">OR</div>
        <div className="lg:hidden divider">OR</div>

        {/* OCR Upload Section */}
        <aside className="flex w-full flex-col justify-center gap-3 rounded-2xl border border-base-300 bg-base-200/60 p-5 lg:w-1/3">
          <div><p className="font-semibold">Add from a receipt</p><p className="mt-1 text-sm text-base-content/55">OCR reads the details in the background. You review them before an expense is saved.</p></div>
          <button className="btn btn-outline w-full rounded-xl" onClick={() => navigate('/upload-bill')} type="button">
            Upload receipt image
          </button>
          {ocrText && (
            <div className="text-sm bg-base-100 p-3 rounded flex gap-2 items-start text-base-content/80">
              <FileText size={18} className="mt-1 text-info" />
              <span>{ocrText}</span>
            </div>
          )}
        </aside>
      </div>
    </main>
  );
};

export default AddExpense;
