import * as migration_20261211_204556_initial from './20261211_204556_initial';
import * as migration_20261211_205524_translation_status from './20261211_205524_translation_status';
import * as migration_20261211_205919_owner_reports from './20261211_205919_owner_reports';
import * as migration_20261211_210216_calendar_sync from './20261211_210216_calendar_sync';
import * as migration_20261211_210722_online_booking from './20261211_210722_online_booking';
import * as migration_20261211_211233_crm_email from './20261211_211233_crm_email';
import * as migration_20261211_212022_valuations from './20261211_212022_valuations';
import * as migration_20261211_212656_applications from './20261211_212656_applications';
import * as migration_20261211_213620_deals_invoices from './20261211_213620_deals_invoices';
import * as migration_20261211_214239_social_posts from './20261211_214239_social_posts';
import * as migration_20261211_215109_newsletter from './20261211_215109_newsletter';
import * as migration_20261211_215506_signs_references from './20261211_215506_signs_references';
import * as migration_20261211_220130_e_signature from './20261211_220130_e_signature';
import * as migration_20261211_220827_aml_checklists from './20261211_220827_aml_checklists';
import * as migration_20261211_221757_analytics_portal_stats from './20261211_221757_analytics_portal_stats';
import * as migration_20261212_100316_more_portals from './20261212_100316_more_portals';
import * as migration_20261212_101447_agent_app from './20261212_101447_agent_app';
import * as migration_20261212_102231_ai_assist from './20261212_102231_ai_assist';

export const migrations = [
  {
    up: migration_20261211_204556_initial.up,
    down: migration_20261211_204556_initial.down,
    name: '20261211_204556_initial',
  },
  {
    up: migration_20261211_205524_translation_status.up,
    down: migration_20261211_205524_translation_status.down,
    name: '20261211_205524_translation_status',
  },
  {
    up: migration_20261211_205919_owner_reports.up,
    down: migration_20261211_205919_owner_reports.down,
    name: '20261211_205919_owner_reports',
  },
  {
    up: migration_20261211_210216_calendar_sync.up,
    down: migration_20261211_210216_calendar_sync.down,
    name: '20261211_210216_calendar_sync',
  },
  {
    up: migration_20261211_210722_online_booking.up,
    down: migration_20261211_210722_online_booking.down,
    name: '20261211_210722_online_booking',
  },
  {
    up: migration_20261211_211233_crm_email.up,
    down: migration_20261211_211233_crm_email.down,
    name: '20261211_211233_crm_email',
  },
  {
    up: migration_20261211_212022_valuations.up,
    down: migration_20261211_212022_valuations.down,
    name: '20261211_212022_valuations',
  },
  {
    up: migration_20261211_212656_applications.up,
    down: migration_20261211_212656_applications.down,
    name: '20261211_212656_applications',
  },
  {
    up: migration_20261211_213620_deals_invoices.up,
    down: migration_20261211_213620_deals_invoices.down,
    name: '20261211_213620_deals_invoices',
  },
  {
    up: migration_20261211_214239_social_posts.up,
    down: migration_20261211_214239_social_posts.down,
    name: '20261211_214239_social_posts',
  },
  {
    up: migration_20261211_215109_newsletter.up,
    down: migration_20261211_215109_newsletter.down,
    name: '20261211_215109_newsletter',
  },
  {
    up: migration_20261211_215506_signs_references.up,
    down: migration_20261211_215506_signs_references.down,
    name: '20261211_215506_signs_references',
  },
  {
    up: migration_20261211_220130_e_signature.up,
    down: migration_20261211_220130_e_signature.down,
    name: '20261211_220130_e_signature',
  },
  {
    up: migration_20261211_220827_aml_checklists.up,
    down: migration_20261211_220827_aml_checklists.down,
    name: '20261211_220827_aml_checklists',
  },
  {
    up: migration_20261211_221757_analytics_portal_stats.up,
    down: migration_20261211_221757_analytics_portal_stats.down,
    name: '20261211_221757_analytics_portal_stats',
  },
  {
    up: migration_20261212_100316_more_portals.up,
    down: migration_20261212_100316_more_portals.down,
    name: '20261212_100316_more_portals',
  },
  {
    up: migration_20261212_101447_agent_app.up,
    down: migration_20261212_101447_agent_app.down,
    name: '20261212_101447_agent_app',
  },
  {
    up: migration_20261212_102231_ai_assist.up,
    down: migration_20261212_102231_ai_assist.down,
    name: '20261212_102231_ai_assist'
  },
];
