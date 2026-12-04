const { DataTypes } = require('sequelize');
const { sequelize } = require('./database');

module.exports = sequelize.define('ProfessionalProfile', {
  UserId: {
    type: DataTypes.INTEGER, allowNull: false, unique: true,
    references: { model: 'Users', key: 'id' }, onDelete: 'CASCADE',
  },
  version: { type: DataTypes.INTEGER, allowNull: false },
  content: { type: DataTypes.TEXT, allowNull: false },
});
