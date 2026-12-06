// Business settings. Change these to match the office.
module.exports = {
  businessName: "Safar Visa Consultancy",
  visaTypes: ["Tourist Visa", "Student Visa", "Business Visa", "Family Visa"],
  // Office hours: Mon-Sat. Slots are hourly; last slot starts at lastSlotHour.
  openDays: [1, 2, 3, 4, 5, 6], // 0 = Sunday
  firstSlotHour: 10,
  lastSlotHour: 17, // 17:00 slot ends at 18:00
  maxDaysAhead: 30,
  whatsappNumber: process.env.WHATSAPP_NUMBER || "923001234567",
  officeInfo: {
    address: "Office #, Gulberg III, Lahore, Pakistan",
    phone: "+92 300 1234567",
    email: "info@safarvisa.example",
    hours: "Monday - Saturday, 10:00 AM - 6:00 PM (Sunday closed)",
  },
};
