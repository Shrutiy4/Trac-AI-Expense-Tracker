# Backup and restoration verification

The test used the isolated Compose MongoDB container only. A synthetic account, expense, income, goal and custom category were created in the browser. No existing database was restored or modified.

The lab ran `mongodump --db trac --archive=/tmp/trac-m4-lab-categories.archive` with the container's generated authentication settings. It ran `mongorestore --archive=/tmp/trac-m4-lab-categories.archive --nsFrom 'trac.*' --nsTo 'trac_restore_categories.*'` into a separate empty lab database.

All collection counts matched. Users 1/1, expenses 1/1, income 1/1, goals 1/1, categories 1/1 and refresh sessions 2/2. Selected IDs, ownership references, amounts, dates, currency, goal fields and category names were compared in MongoDB and matched. Empty collections and rate-limit bucket counts also matched.

The temporary archive and databases were removed with the uniquely named lab container and volumes. Production backups require encrypted off-host storage, retention, scheduled verification and an operator-approved recovery plan. See DEPLOYMENT.md.
