'use strict';

const guardDown = require('../scripts/guard-down.cjs');

module.exports = {
  async up(queryInterface, Sequelize) {
    const { sequelize } = queryInterface;
    await sequelize.transaction(async transaction => {
      await queryInterface.createTable('ProfessionalProfiles', {
        id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true, allowNull: false },
        UserId: {
          type: Sequelize.INTEGER, allowNull: false, unique: true,
          references: { model: 'Users', key: 'id' }, onDelete: 'CASCADE',
        },
        version: { type: Sequelize.INTEGER, allowNull: false },
        content: { type: Sequelize.TEXT, allowNull: false },
        createdAt: { type: Sequelize.DATE, allowNull: false },
        updatedAt: { type: Sequelize.DATE, allowNull: false },
      }, { transaction });
      await sequelize.query('ALTER TABLE "ProfessionalProfiles" ENABLE ROW LEVEL SECURITY', { transaction });
      const revoke = async role => {
        await sequelize.query(`REVOKE ALL ON TABLE "ProfessionalProfiles" FROM ${role}`, { transaction });
        await sequelize.query(`REVOKE ALL ON SEQUENCE "ProfessionalProfiles_id_seq" FROM ${role}`, { transaction });
      };
      await revoke('PUBLIC');
      const [roles] = await sequelize.query("SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated')", { transaction });
      for (const role of ['anon', 'authenticated']) {
        if (roles.some(row => row.rolname === role)) {
          await revoke(`"${role}"`);
        }
      }
    });
  },
  async down(queryInterface) {
    guardDown('20261203020000-pil04-professional-profile');
    await queryInterface.dropTable('ProfessionalProfiles');
  },
};
