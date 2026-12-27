'use strict';
const path = require('node:path');
const {readFileSync} = require('node:fs');

// Keep empty slots for missing media so later numbers still match the host's printout.
module.exports = function fixedOrder(folder, available) {
  let order;
  try {
    order = JSON.parse(readFileSync(path.join(folder, 'order.json'), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  if (!Array.isArray(order) || !order.every(name => typeof name === 'string') ||
      new Set(order).size !== order.length) throw new Error('Invalid order.json');
  const listed = new Set(order);
  return order.concat([...available].filter(name => !listed.has(name)).sort());
};
