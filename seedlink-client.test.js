'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseSeedLinkPacket, seedLinkHandshake, isSeedLinkHelloFrame } = require('./seedlink-client');

test('SeedLink v4 packet envelope decodes station, sequence and payload', () => {
  const station = Buffer.from('KO_ABCD');
  const payload = Buffer.from([1, 2, 3, 4, 5]);
  const header = Buffer.alloc(17);
  header.write('SE', 0, 'ascii'); header.write('2', 2, 'ascii'); header.write('D', 3, 'ascii');
  header.writeUInt32LE(payload.length, 4); header.writeBigUInt64LE(123456789n, 8); header.writeUInt8(station.length, 16);
  const packet = parseSeedLinkPacket(Buffer.concat([header, station, payload]));
  assert.equal(packet.stationId, 'KO_ABCD');
  assert.equal(packet.sequence, '123456789');
  assert.equal(packet.format, '2');
  assert.deepEqual([...packet.payload], [1, 2, 3, 4, 5]);
});

test('invalid and truncated SeedLink envelopes are rejected', () => {
  assert.equal(parseSeedLinkPacket(Buffer.from('not a packet')), null);
  const bad = Buffer.alloc(18); bad.write('SE'); bad.writeUInt32LE(100, 4); bad.writeUInt8(4, 16);
  assert.equal(parseSeedLinkPacket(bad), null);
});

test('handshake requests vertical channels on one upstream session', () => {
  const commands = seedLinkHandshake(['KO', 'IJ', 'TL', 'TU', '6G_2013']);
  assert.equal(commands[0], 'HELLO');
  assert.ok(commands.includes('STATION KO_*'));
  assert.ok(commands.includes('STATION 6G_2013_*'));
  assert.ok(commands.includes('SELECT *_*_*_*_*_Z:native'));
  assert.equal(commands.at(-1), 'END');
  assert.equal(commands.filter(command => command === 'DATA').length, 5);
  assert.equal(commands.filter(command => command === 'END').length, 1);
  assert.ok(commands.indexOf('DATA') > commands.indexOf('SELECT *_*_*_Z:native'));
  assert.ok(commands.indexOf('END') > commands.lastIndexOf('DATA'));
});

test('binary WebSocket frame containing SeedLink HELLO banner is recognized as protocol text', () => {
  const banner = Buffer.from('SeedLink v4.0 (RingServer) :: SeedLink 4.5.6 :: SLPROTO:4.0');
  assert.equal(isSeedLinkHelloFrame(banner), true);
  assert.equal(isSeedLinkHelloFrame(Buffer.from('SE2D')), false);
});
