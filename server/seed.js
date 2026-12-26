import { seedFirestoreIfNeeded } from './catalog.js';

try {
  const res = await seedFirestoreIfNeeded({ force: process.argv.includes('--force') });
  console.log('Seed result:', JSON.stringify(res, null, 2));
  process.exit(0);
} catch (err) {
  console.error('Seed failed:', err.message);
  process.exit(1);
}
