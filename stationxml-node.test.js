'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { DOMParser } = require('@xmldom/xmldom');
const { installStationXmlDomCompatibility } = require('./stationxml-node');

const XML = `<?xml version="1.0"?>
<FDSNStationXML xmlns="http://www.fdsn.org/xml/station/1" schemaVersion="1.1">
  <Source>Marmara Pulse test</Source><Created>2026-01-01T00:00:00Z</Created>
  <Network code="KO" startDate="2000-01-01T00:00:00Z">
    <Station code="TEST" startDate="2000-01-01T00:00:00Z" endDate="">
      <Latitude>40.7</Latitude><Longitude>29.0</Longitude><Elevation>10</Elevation>
      <Site><Name>Test station</Name></Site>
      <Channel code="HHZ" locationCode="" startDate="2000-01-01T00:00:00Z">
        <Latitude>40.7</Latitude><Longitude>29.0</Longitude><Elevation>10</Elevation><Depth>0</Depth>
        <SampleRate>100</SampleRate>
        <Response>
          <InstrumentSensitivity><Value>1200</Value><Frequency>1</Frequency><InputUnits><Name>M/S</Name></InputUnits><OutputUnits><Name>COUNTS</Name></OutputUnits></InstrumentSensitivity>
          <Stage number="1">
            <PolesZeros><InputUnits><Name>M/S</Name></InputUnits><OutputUnits><Name>COUNTS</Name></OutputUnits>
              <PzTransferFunctionType>LAPLACE (RADIANS/SECOND)</PzTransferFunctionType>
              <NormalizationFactor>1</NormalizationFactor><NormalizationFrequency>1</NormalizationFrequency>
              <Zero number="0"><Real>0</Real><Imaginary>0</Imaginary></Zero>
              <Pole number="0"><Real>-1</Real><Imaginary>0</Imaginary></Pole>
            </PolesZeros>
            <StageGain><Value>1</Value><Frequency>1</Frequency></StageGain>
          </Stage>
        </Response>
      </Channel>
    </Station>
  </Network>
</FDSNStationXML>`;

test('xmldom document gains browser Element child properties and SeisplotJS parses channel response', async () => {
  if (typeof globalThis.Element === 'undefined') globalThis.Element = class Element {};
  if (typeof globalThis.HTMLElement === 'undefined') globalThis.HTMLElement = class HTMLElement extends globalThis.Element {};
  if (typeof globalThis.customElements === 'undefined') globalThis.customElements = { define() {}, get() { return undefined; } };
  const sp = await import('seisplotjs/nodeonly');
  const doc = new DOMParser({ errorHandler: { warning() {}, error(m) { throw new Error(m); }, fatalError(m) { throw new Error(m); } } }).parseFromString(XML, 'application/xml');
  installStationXmlDomCompatibility(doc);
  assert.equal(typeof sp.mseed3.parseMSeed3Records, 'function');
  assert.equal(typeof sp.fft.calcDFT, 'function');
  assert.equal(typeof sp.fft.inverseDFT, 'function');
  const inventory = sp.stationxml.parseStationXml(doc);
  assert.equal(inventory.length, 1);
  assert.equal(inventory[0].stations[0].endDate, null);
  const channels = [...sp.stationxml.findChannels(inventory, 'KO', 'TEST', '', 'HHZ')];
  assert.equal(channels.length, 1);
  assert.ok(channels[0].response);
  assert.equal(channels[0].response.instrumentSensitivity.inputUnits, 'M/S');
});
