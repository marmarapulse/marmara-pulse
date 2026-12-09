'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { SeedLinkChannelSelector } = require('./seedlink-channel');

test('one station selects the best available vertical channel before locking', () => {
  const selector = new SeedLinkChannelSelector();
  assert.equal(selector.choose('KO.BALB', {channel:'EHZ',location:'--',format:'2'}, 1000).accepted, true);
  const better = selector.choose('KO.BALB', {channel:'HHZ',location:'--',format:'2'}, 1100);
  assert.equal(better.accepted, true);
  assert.equal(better.switched, true);
  assert.equal(better.previous.channel, 'EHZ');
  assert.equal(selector.get('KO.BALB').channel, 'HHZ');
});

test('locked station channel rejects simultaneous alternate bands', () => {
  const selector = new SeedLinkChannelSelector();
  selector.choose('KO.BALB', {channel:'HHZ',location:'--',format:'2'}, 1000);
  selector.markSuccess('KO.BALB', 'HHZ', '--', '2');
  assert.equal(selector.choose('KO.BALB', {channel:'EHZ',location:'--',format:'2'}, 2000).accepted, false);
});

test('failed or stale channel can be replaced by an alternate vertical channel', () => {
  const selector = new SeedLinkChannelSelector({maxFailures:2,staleMs:30000});
  selector.choose('KO.BALB', {channel:'HHZ',location:'--',format:'2'}, 1000);
  selector.markFailure('KO.BALB', 'HHZ', '--', '2');
  selector.markFailure('KO.BALB', 'HHZ', '--', '2');
  assert.equal(selector.choose('KO.BALB', {channel:'EHZ',location:'--',format:'2'}, 2000).accepted, true);
  selector.markSuccess('KO.BALB', 'EHZ', '--', '2');
  const switched = selector.choose('KO.BALB', {channel:'BHZ',location:'--',format:'2'}, 40000);
  assert.equal(switched.accepted, true);
  assert.equal(switched.switched, true);
});
