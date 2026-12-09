'use strict';

// SeedLink v4 WebSocket packet envelope decoder (FDSN specification).
// A packet is: SE + format + subformat + uint32le payload length +
// uint64le sequence + uint8 station-id length + station-id + payload.
function isSeedLinkHelloFrame(input) {
  const b = Buffer.isBuffer(input) ? input : Buffer.from(input);
  return /^SeedLink\s+v/i.test(b.subarray(0, 80).toString('utf8'));
}

function parseSeedLinkPacket(input) {
  const b = Buffer.isBuffer(input) ? input : Buffer.from(input);
  if (b.length < 18 || b.toString('ascii', 0, 2) !== 'SE') return null;
  const payloadLength = b.readUInt32LE(4);
  const sequence = b.readBigUInt64LE(8).toString();
  const stationLength = b.readUInt8(16);
  const payloadOffset = 17 + stationLength;
  if (!stationLength || payloadOffset + payloadLength !== b.length) return null;
  const stationId = b.toString('ascii', 17, payloadOffset);
  if (!/^[A-Z0-9_]+_[A-Z0-9]+$/.test(stationId)) return null;
  return {
    format: b.toString('ascii', 2, 3),
    subformat: b.toString('ascii', 3, 4),
    sequence,
    stationId,
    payload: b.subarray(payloadOffset),
  };
}

const SEEDLINK_USER_AGENT = 'marmara-pulse/2.3.0';

// Ağ başına komut grupları: bir ağ sunucu tarafından reddedilirse yalnızca o grup atlanır,
// bağlantının geri kalanı (diğer ağlar) kullanılabilir kalır.
function seedLinkHandshakePlan(networks = ['KO', 'IJ', 'TL']) {
  const header = ['SLPROTO 4.0', `USERAGENT ${SEEDLINK_USER_AGENT}`];
  const groups = [];
  for (const network of networks) {
    if (!/^[A-Z0-9_]{1,12}$/.test(network)) continue;
    // DATA, en son seçilen istasyon için başlangıç sırasını belirler; END aktarımı başlatır.
    groups.push({ network, commands: [`STATION ${network}_*`, 'SELECT *_*_*_*_*_Z:native', 'DATA'] });
  }
  return { header, groups };
}

function seedLinkHandshake(networks = ['KO', 'IJ', 'TL']) {
  const plan = seedLinkHandshakePlan(networks);
  return ['HELLO', ...plan.header, ...plan.groups.flatMap(group => group.commands), 'END'];
}

module.exports = { parseSeedLinkPacket, seedLinkHandshake, seedLinkHandshakePlan, isSeedLinkHelloFrame, SEEDLINK_USER_AGENT };
