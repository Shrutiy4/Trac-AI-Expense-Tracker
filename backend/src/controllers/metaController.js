import mongoose from 'mongoose';
import Category from '../models/Category.js';
import Group from '../models/Group.js';
import Expense from '../models/Expense.js';
import Income from '../models/Income.js';
import { DEFAULT_CATEGORIES, categoryKey, listCategoryNames } from '../services/categoryService.js';
import { logSafeError } from '../utils/safeLogger.js';


export const getCategories = async (req, res) => {
  try {
    res.json(await listCategoryNames(req.user.id));
  } catch (err) {
    logSafeError('categories_fetch_failed', err, req.requestId);
    res.status(500).json({ error: 'Failed to fetch categories' });
  }
};




export const deleteGroup = async (req, res) => {
  if (!req.user || !req.user.id) {
    return res.status(401).json({ message: 'Unauthorized: user not found' });
  }

  const { name } = req.params;
  const { action } = req.query;
  const userId = req.user.id;

  if (!name) return res.status(400).json({ message: 'Group name required' });

  try {
    if (action === 'ungroup' || action === 'delete') {
      await Expense.updateMany({ group: name, user: userId }, { $set: { group: null } });
    } else return res.status(400).json({ message: 'Choose action=ungroup or action=delete.' });

    // ❗️ Remove from Group collection (you missed this)
    await Group.deleteOne({ name, createdBy: userId });

    // Optional: If you're also storing group names in User model
    return res.json({ message: 'Group deleted successfully' });
  } catch (err) {
    logSafeError('group_delete_failed', err, req.requestId);
    return res.status(500).json({ message: 'Server error deleting group' });
  }
};



export const getGroups = async (req, res) => {
  const defaultGroups = [
    'Essentials',
    'Trip',
    'Work',
    'Family',
    'Subscriptions',
    'Health',
  ];

  try {
    const userId = req.user.id;

    // ✅ 1. Custom groups from Group collection
    const customGroups = await Group.find({ createdBy: userId }).lean();
    const customGroupNames = customGroups.map(g => g.name);

    // ✅ 2. Used group names from Expense collection
    const usedGroups = await Expense.distinct('group', { user: userId });

    // ✅ 3. Merge: default + used (includes any custom ones used) + saved
    const finalGroups = [...defaultGroups, ...customGroupNames, ...usedGroups];

    // ✅ 4. Filter out null/undefined + dedupe + sort
    const uniqueSorted = [...new Set(finalGroups.filter(Boolean))].sort((a, b) => a.localeCompare(b));

    res.json(uniqueSorted);
  } catch (err) {
    logSafeError('groups_fetch_failed', err, req.requestId);
    res.status(500).json({ error: 'Failed to fetch groups' });
  }
};




export const addCategory = async (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  if (!name || name.length > 50) return res.status(400).json({ error: 'Category name must contain 1 to 50 characters.' });
  const nameKey = categoryKey(name);
  if (DEFAULT_CATEGORIES.some((item) => categoryKey(item) === nameKey)) return res.status(409).json({ error: 'That category is already available as a default.' });

  try {
    const exists = await Category.findOne({ createdBy: req.user.id, nameKey });
    if (exists) return res.status(409).json({ error: 'Category already exists.' });

    const category = new Category({ name, createdBy: req.user.id });
    await category.save();
    res.status(201).json(category);
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: 'Category already exists.' });
    logSafeError('category_create_failed', err, req.requestId);
    res.status(500).json({ error: 'Failed to add category' });
  }
};

export const listManagedCategories = async (req, res) => {
  try {
    const [custom, names] = await Promise.all([
      Category.find({ createdBy: req.user.id }).sort({ nameKey: 1 }).lean(),
      listCategoryNames(req.user.id),
    ]);
    res.json({ defaults: DEFAULT_CATEGORIES, custom, available: names });
  } catch (err) {
    logSafeError('category_list_failed', err, req.requestId);
    res.status(500).json({ error: 'Failed to fetch categories.' });
  }
};

export const deleteCategory = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'Custom category not found.' });
  try {
    const category = await Category.findOne({ _id: req.params.id, createdBy: req.user.id });
    if (!category) return res.status(404).json({ error: 'Custom category not found.' });
    const [expenseCategories, incomeCategories] = await Promise.all([
      Expense.distinct('category', { user: req.user.id }),
      Income.distinct('category', { user: req.user.id }),
    ]);
    const inUse = [...expenseCategories, ...incomeCategories].some((name) => categoryKey(name) === category.nameKey);
    if (inUse) return res.status(409).json({ error: 'This category is used by financial records. Reassign those records before deleting it.' });
    await category.deleteOne();
    res.json({ message: 'Category deleted.' });
  } catch (err) {
    logSafeError('category_delete_failed', err, req.requestId);
    res.status(500).json({ error: 'Failed to delete category.' });
  }
};


export const addGroup = async (req, res) => {
  const name = req.body && typeof req.body === 'object' ? req.body.name : undefined;
  if (!name) return res.status(400).json({ error: 'Name required' });

  const cleanName = typeof name === 'string' ? name.trim() : '';
  if (!cleanName || cleanName.length > 50) return res.status(400).json({ error: 'Group name must contain 1 to 50 characters.' });
  try {
    const exists = await Group.findOne({ nameKey: categoryKey(cleanName), createdBy: req.user.id });
    if (exists) return res.status(409).json({ error: 'Group already exists' });
    const group = new Group({ name: cleanName, createdBy: req.user.id });
    await group.save();
    res.status(201).json(group);
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: 'Group already exists' });
    logSafeError('group_create_failed', err, req.requestId);
    res.status(500).json({ error: 'Failed to add group.' });
  }
}
