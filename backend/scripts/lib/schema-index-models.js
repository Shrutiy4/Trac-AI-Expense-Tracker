import Category from '../../src/models/Category.js';
import CsvImport from '../../src/models/CsvImport.js';
import Expense from '../../src/models/Expense.js';
import Goal from '../../src/models/Goal.js';
import Group from '../../src/models/Group.js';
import Income from '../../src/models/Income.js';
import RateLimitBucket from '../../src/models/RateLimitBucket.js';
import Receipt from '../../src/models/Receipt.js';
import RefreshSession from '../../src/models/RefreshSession.js';
import User from '../../src/models/User.js';
import SpendingNotification from '../../src/models/SpendingNotification.js';

export const schemaIndexModels = [
  Category,
  CsvImport,
  Expense,
  Goal,
  Group,
  Income,
  RateLimitBucket,
  Receipt,
  RefreshSession,
  User,
  SpendingNotification,
];
