const path = require("path");
const { Sequelize, DataTypes, Op } = require("sequelize");

// PostgreSQL on Render (DATABASE_URL), SQLite file locally
const sequelize = process.env.DATABASE_URL
  ? new Sequelize(process.env.DATABASE_URL, {
      dialect: "postgres",
      logging: false,
      dialectOptions: process.env.DB_SSL === "false" ? {} : { ssl: { require: true, rejectUnauthorized: false } },
    })
  : new Sequelize({
      dialect: "sqlite",
      storage: path.join(__dirname, "..", "data.sqlite"),
      logging: false,
    });

if (sequelize.getDialect() === "sqlite") {
  // Wait up to 5s instead of failing with "database is locked"
  sequelize.addHook("afterConnect", (conn) => { conn.run("PRAGMA busy_timeout = 5000"); conn.run("PRAGMA journal_mode = WAL"); });
}

const Customer = sequelize.define("Customer", {
  name: { type: DataTypes.STRING, allowNull: false },
  phone: { type: DataTypes.STRING, allowNull: false, unique: true },
  email: { type: DataTypes.STRING },
});

const Inquiry = sequelize.define("Inquiry", {
  visaType: { type: DataTypes.STRING, allowNull: false },
  message: { type: DataTypes.TEXT, allowNull: false },
  source: { type: DataTypes.STRING, defaultValue: "form" }, // form
  status: { type: DataTypes.STRING, defaultValue: "new" }, // new | contacted
});

const Appointment = sequelize.define(
  "Appointment",
  {
    visaType: { type: DataTypes.STRING, allowNull: false },
    date: { type: DataTypes.STRING, allowNull: false }, // YYYY-MM-DD
    time: { type: DataTypes.STRING, allowNull: false }, // HH:MM
    notes: { type: DataTypes.TEXT },
    source: { type: DataTypes.STRING, defaultValue: "form" },
    status: { type: DataTypes.STRING, defaultValue: "pending" }, // pending | confirmed | cancelled | completed
  },
  {
    // A slot can only be held by one non-cancelled appointment (stops double booking even under races)
    indexes: [{ unique: true, fields: ["date", "time"], where: { status: { [Op.ne]: "cancelled" } } }],
  }
);

const Event = sequelize.define("Event", {
  type: { type: DataTypes.STRING, allowNull: false },
  summary: { type: DataTypes.STRING },
  data: { type: DataTypes.TEXT }, // JSON string
});

Customer.hasMany(Inquiry);
Inquiry.belongsTo(Customer);
Customer.hasMany(Appointment);
Appointment.belongsTo(Customer);

module.exports = { sequelize, Customer, Inquiry, Appointment, Event };
