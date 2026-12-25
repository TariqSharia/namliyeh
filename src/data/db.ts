import { PowerSyncDatabase, WASQLiteVFS } from '@powersync/web';
import { DEMO } from '../demoMode';
import { AppSchema } from './schema';

// OPFS keeps the database in the browser's private file storage, which survives
// restarts on both Chrome (Android) and Safari (iPhone).
export const db = new PowerSyncDatabase({
  schema: AppSchema,
  database: {
    dbFilename: DEMO ? 'namliyeh-demo.db' : 'namliyeh.db',
    vfs: WASQLiteVFS.OPFSCoopSyncVFS,
    enableMultiTabs: typeof SharedWorker !== 'undefined'
  }
});
