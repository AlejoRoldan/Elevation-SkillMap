// backend/User.js
const { DataTypes } = require('sequelize');
const { sequelize } = require('./database');

const User = sequelize.define('User', {
  name: {
    type: DataTypes.STRING,
    allowNull: false
  },
  email: {
    type: DataTypes.STRING,
    allowNull: false,
    unique: true
  },
  password: {
    type: DataTypes.STRING,
    allowNull: false
  },
  role: {
    type: DataTypes.STRING,
    allowNull: false,
    defaultValue: 'user'
  },
  active: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: true
  },
  therapistId: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: {
      model: 'Users',
      key: 'id'
    }
  },
  loginAttempts: {
    type: DataTypes.INTEGER,
    defaultValue: 0
  },
  lockedUntil: {
    type: DataTypes.DATE,
    allowNull: true
  },
  // HU-072 — Onboarding
  onboardingCompleted: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false
  },
  motivation: {
    type: DataTypes.STRING,
    allowNull: true
  },
  // ES-301 — aceptación del aviso de privacidad y términos al registrarse (versión y fecha puestas por el servidor; NULL = sin aceptación registrada)
  termsVersion: {
    type: DataTypes.STRING(32),
    allowNull: true
  },
  acceptedAt: {
    type: DataTypes.DATE,
    allowNull: true
  },
  // ES-409 — declaración de tener 18 años o más (versión y fecha puestas por el servidor; NULL = sin declaración registrada). No se guarda fecha de nacimiento.
  adultDeclarationVersion: {
    type: DataTypes.STRING(32),
    allowNull: true
  },
  adultDeclaredAt: {
    type: DataTypes.DATE,
    allowNull: true
  },
  // HU-077 — Pricing plans
  planId: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: {
      model: 'PricingPlans',
      key: 'id'
    }
  }
});

module.exports = User;