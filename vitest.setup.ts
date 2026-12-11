import 'dotenv/config'

// Integration tests run against a separate database (schema is pushed automatically).
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgres://immo:immo@localhost:5432/immo_test'
process.env.PAYLOAD_SECRET ||= 'test-secret'
process.env.JOBS_AUTORUN = 'false'
process.env.PORTAL_EXPORT_DIR = './var/test-portal-exports'
process.env.TRANSLATION_PROVIDER = 'test'
