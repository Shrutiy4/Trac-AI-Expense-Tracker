const databaseName = 'trac';
const appUsername = process.env.MONGO_APP_USERNAME;
const appPassword = process.env.MONGO_APP_PASSWORD;

if (!appUsername || !appPassword) {
  throw new Error('MONGO_APP_USERNAME and MONGO_APP_PASSWORD are required to create the Trac application user.');
}

db.getSiblingDB(databaseName).createUser({
  user: appUsername,
  pwd: appPassword,
  roles: [{ role: 'readWrite', db: databaseName }],
});
