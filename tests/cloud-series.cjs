// Synthetic records only. No exported planner or account data in the test suite.
module.exports = function recurringWorkspace(date = '2027-01-04') {
  return {
    version: 1, tasks: [], goals: [], projects: [], checkins: {},
    settings: {available: 360, recovery: 30, daysOff: [0, 6], offDates: [], areaDaysOff: {Personal: []}},
    series: [{
      id: 'garden', title: 'Water the garden', area: 'Personal', date, done: false,
      duration: 15, mental: 1, creative: 1, priority: 'low',
      repeat: {frequency: 'weekly'}, sourceIds: {[date]: 'original-watering-task'}
    }]
  };
};
