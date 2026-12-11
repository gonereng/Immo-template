import * as migration_20261211_204556_initial from './20261211_204556_initial';
import * as migration_20261211_205524_translation_status from './20261211_205524_translation_status';

export const migrations = [
  {
    up: migration_20261211_204556_initial.up,
    down: migration_20261211_204556_initial.down,
    name: '20261211_204556_initial',
  },
  {
    up: migration_20261211_205524_translation_status.up,
    down: migration_20261211_205524_translation_status.down,
    name: '20261211_205524_translation_status'
  },
];
