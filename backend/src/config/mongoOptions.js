export function mongoConnectionOptions(nodeEnv = process.env.NODE_ENV) {
  return {
    serverSelectionTimeoutMS: 10_000,
    monitorCommands: true,
    autoIndex: nodeEnv !== 'production',
  };
}
