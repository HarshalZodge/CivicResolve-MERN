const { Counter, getNextSequence, syncCounterMinimum } = require('./Counter');
const Department = require('./Department');
const User = require('./User');
const Complaint = require('./Complaint');
const ComplaintUpdate = require('./ComplaintUpdate');
const DuplicateLink = require('./DuplicateLink');

module.exports = {
  Counter,
  getNextSequence,
  syncCounterMinimum,
  Department,
  User,
  Complaint,
  ComplaintUpdate,
  DuplicateLink,
};
