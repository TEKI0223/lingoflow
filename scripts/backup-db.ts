/** Back up the database now: `npm run db:backup`. */
import { backupDatabase, backupDir } from '../lib/db/backup';

process.loadEnvFile?.('.env.local');

backupDatabase({ force: true })
  .then((result) => {
    if (result.status === 'created') {
      console.log(
        `Backed up to ${result.file} (${(result.bytes / 1e6).toFixed(1)} MB, ${result.ms} ms)`,
      );
    } else {
      console.log(`Not backed up: ${result.reason}`);
    }
    console.log(`Backup folder: ${backupDir() ?? '(none)'}`);
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
