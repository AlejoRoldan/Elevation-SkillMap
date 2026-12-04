'use strict';

async function up(arg) {
  const sequelize = arg.sequelize || arg;
  await sequelize.query('ALTER TABLE "EvidenceVersions" ADD COLUMN IF NOT EXISTS "capabilityDecisions" TEXT');
}

async function down(arg) {
  require('../scripts/guard-down.cjs')('20261203010000-pil03-evidence-capabilities');
  const sequelize = arg.sequelize || arg;
  await sequelize.query('ALTER TABLE "EvidenceVersions" DROP COLUMN IF EXISTS "capabilityDecisions"');
}

module.exports = { up, down };
