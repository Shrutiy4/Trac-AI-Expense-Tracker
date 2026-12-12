export async function createSchemaIndexes(models) {
  const created = [];
  for (const model of models) {
    if (!model || typeof model.createIndexes !== 'function') {
      throw new TypeError('Every schema index migration entry must be a Mongoose model.');
    }
    await model.createIndexes();
    created.push(model.modelName || 'unnamed model');
  }
  return created;
}
