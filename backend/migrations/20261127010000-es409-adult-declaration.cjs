// ES-409 · Users.adultDeclarationVersion y Users.adultDeclaredAt: la declaración de tener 18 años o más (versión y fecha puestas por el servidor).
// ADITIVA e idempotente (ADD COLUMN IF NOT EXISTS; nada se borra ni se reescribe; las cuentas existentes quedan en NULL = sin declaración registrada). No se guarda fecha de nacimiento.
// Contrato doble: la prueba la llama con up(sequelize); sequelize-cli (ES-59) con up(queryInterface).
async function up(arg) {
  const sequelize = arg.sequelize || arg;
  await sequelize.transaction(async (transaction) => {
    await sequelize.query('ALTER TABLE "Users" ADD COLUMN IF NOT EXISTS "adultDeclarationVersion" VARCHAR(32)', { transaction });
    await sequelize.query('ALTER TABLE "Users" ADD COLUMN IF NOT EXISTS "adultDeclaredAt" TIMESTAMP WITH TIME ZONE', { transaction });
  });
}

async function down(queryInterface) {
  require('../scripts/guard-down.cjs')('20261127010000-es409-adult-declaration');
  await queryInterface.removeColumn('Users', 'adultDeclaredAt');
  await queryInterface.removeColumn('Users', 'adultDeclarationVersion');
}

module.exports = { up, down };
