const test = require('node:test');
const assert = require('node:assert/strict');
const { validateWaveform, StationEngine, locatePPhase, haversineKm } = require('./station-core');
function frame(overrides={}) { return { type:'waveform', station:{network:'KO',code:'TEST',lat:40.2,lon:29.1}, samples:Array(100).fill(0.001), sampleRate:100, unit:'m/s2', calibrated:true, responseCorrected:true, timestamp:Date.now(), ...overrides }; }
test('Marmara poligonu içindeki istasyonları kabul eder',()=>{ assert.notEqual(typeof validateWaveform(frame()),'string'); });
test('ham MiniSEED counts erken uyarı motoruna kabul edilmez',()=>{ assert.match(validateWaveform(frame({unit:'counts',calibrated:false,responseCorrected:false})),/Fiziksel ivme birimi/); });
test('StationXML yanıtı düzeltilmemiş veri kabul edilmez',()=>{ assert.match(validateWaveform(frame({responseCorrected:false})),/alet yanıtı düzeltmesi/); });
test('üç farklı istasyon belleğe ayrı ayrı alınır',()=>{ const e=new StationEngine(); const now=Date.now(); for(let n=0;n<3;n++) e.ingest(frame({station:{network:'KO',code:`S${n}`,lat:40.1+n*.01,lon:27.1+n*.01},timestamp:now-1000+n*10}),now); assert.equal(e.states.size,3); });

test('Kandilli TL ve 6G_2013 ağ adları motor tarafından kabul edilir',()=>{
  for (const network of ['TL','6G_2013']) {
    const result=validateWaveform(frame({station:{network,code:'TEST',lat:40.2,lon:29.1}}));
    assert.notEqual(typeof result,'string',`${network}: ${result}`);
  }
});
test('uzun arşiv boşluğundan sonra istasyon belleği sıfırlanarak yeniden başlar',()=>{
  const e=new StationEngine(); const now=Date.now();
  const first=frame({station:{network:'KO',code:'GAP',lat:40.2,lon:29.1},timestamp:now-8000});
  assert.equal(e.ingest(first,now).error,undefined);
  const next=frame({station:{network:'KO',code:'GAP',lat:40.2,lon:29.1},timestamp:now-500});
  const result=e.ingest(next,now);
  assert.equal(result.error,undefined);
  assert.equal(result.continuityReset,true);
  assert.equal(e.states.get('KO.GAP').buffer.length,100);
});

const { validateSupportedResponse, responseToAcceleration } = require('./station-calibration');
test('kalibrasyon motoru PZ ve toplam hassasiyet içeren destekli yanıtı kabul eder',()=>{
  const response={instrumentSensitivity:{sensitivity:1200,inputUnits:'M/S'},stages:[{filter:{poles:[1],zeros:[1],normalizationFactor:1,normalizationFrequency:1},gain:{value:1}}]};
  assert.equal(validateSupportedResponse(response),null);
});
test('kalibrasyon motoru desteklenmeyen sonraki FIR/dijital yanıt aşamasını reddeder',()=>{
  const response={instrumentSensitivity:{sensitivity:1200,inputUnits:'M/S'},stages:[{filter:{poles:[1],zeros:[1],normalizationFactor:1,normalizationFrequency:1}},{filter:{numerator:[1,2,1]}}]};
  assert.match(validateSupportedResponse(response),/sonraki aşamalarda/);
});

test('kalibrasyon motoru belirsiz/bilinmeyen fiziksel birimleri reddeder',()=>{
  const response={instrumentSensitivity:{sensitivity:1200,inputUnits:'COUNTS'},stages:[{filter:{poles:[1],zeros:[1],normalizationFactor:1,normalizationFrequency:1}}]};
  assert.match(validateSupportedResponse(response),/desteklenmeyen fiziksel giriş birimi/);
});

test('gecikmeli SeedLink paketi kabul edilir fakat canlı STA/LTA tetiklerine katılmaz',()=>{
  const e=new StationEngine(), now=Date.now();
  const stale=frame({station:{network:'KO',code:'ARCH',lat:40.2,lon:29.1},timestamp:now-60000});
  const delayed=e.ingest(stale,now,{source:'seedlink'});
  assert.equal(delayed.error,undefined);
  assert.equal(delayed.delayed,true);
  assert.equal(delayed.trigger,null);
  assert.equal(delayed.candidate,null);
  assert.equal(e.states.size,0);
  const accepted=e.ingest(stale,now,{maxAgeMs:5*60*1000,source:'fdsn-archive'});
  assert.equal(accepted.error,undefined);
});
test('StationXML velocity response uses first derivative, not second derivative',()=>{
  const rate=100, values=Array.from({length:100},(_,i)=>((i/rate)**2));
  const out=responseToAcceleration(values,rate,'M/S','m/s');
  assert.equal(out.samples.length,98);
  assert.ok(Math.abs(out.samples[40]-0.82)<1e-9);
  assert.equal(out.sampleOffsetSamples,1);
});
test('StationXML displacement response uses second derivative',()=>{
  const rate=100, values=Array.from({length:100},(_,i)=>((i/rate)**2));
  const out=responseToAcceleration(values,rate,'M','m');
  assert.ok(Math.abs(out.samples[40]-2)<1e-9);
});
test('StationXML acceleration response is not differentiated again',()=>{
  const values=Array.from({length:100},(_,i)=>i/10);
  const out=responseToAcceleration(values,100,'M/S2','m/s^2');
  assert.deepEqual(out.samples,values);
  assert.equal(out.sampleOffsetSamples,0);
});

test('STA/LTA uses a preceding LTA window that excludes the current STA window',()=>{
  const e=new StationEngine({staSeconds:0.5,ltaSeconds:5,ratioThreshold:3,pgaThresholdG:0.008});
  const now=Date.now(), station={network:'KO',code:'STA_LTA',lat:40.2,lon:29.1};
  let result;
  for(let i=0;i<5;i++){
    result=e.ingest(frame({station,timestamp:now-5500+i*1000,sampleRate:100,unit:'g',samples:Array(100).fill(0.001)}),now);
    assert.equal(result.error,undefined);
  }
  result=e.ingest(frame({station,timestamp:now-500,sampleRate:100,unit:'g',samples:Array(50).fill(0.02)}),now);
  assert.equal(result.error,undefined);
  assert.ok(result.metrics.staLta>3,'expected STA/LTA above threshold, got '+result.metrics.staLta);
  assert.ok(result.metrics.pgaG>=0.008);
  assert.ok(result.trigger,'expected a trigger after baseline window is filled');
});

test('STA/LTA does not evaluate until a complete preceding LTA baseline exists',()=>{
  const e=new StationEngine({staSeconds:0.5,ltaSeconds:5});
  const now=Date.now(), station={network:'KO',code:'WARMUP',lat:40.2,lon:29.1};
  const result=e.ingest(frame({station,timestamp:now-1000,sampleRate:100,unit:'g',samples:Array(100).fill(0.02)}),now);
  assert.equal(result.error,undefined);
  assert.equal(result.metrics.staLta,0);
  assert.equal(result.trigger,null);
});

test('station state stores the actual timestamp of the last waveform sample', () => {
  const engine = new StationEngine();
  const now = Date.now();
  const frame = { type: 'waveform', station: { network: 'KO', code: 'TIME', lat: 40.7, lon: 29 }, samples: Array(20).fill(0.001), sampleRate: 20, timestamp: now - 1000, unit: 'g', calibrated: true, responseCorrected: true };
  const result = engine.ingest(frame, now);
  assert.equal(result.error, undefined);
  assert.equal(engine.states.get('KO.TIME').lastSampleAt, frame.timestamp + 950);
});


test('dört canlı istasyonda dikey bileşen P-varış adayları üretilir',()=>{
  const e=new StationEngine({quorum:3}), now=Date.now();
  for(let n=0;n<3;n++){
    const station={network:'KO',code:`P${n}`,lat:40.6+n*.08,lon:28.7+n*.09};
    for(let i=0;i<5;i++){
      const baseline=frame({station,timestamp:now-6000+i*1000,sampleRate:100,unit:'g',samples:Array(100).fill(.001)});
      assert.equal(e.ingest(baseline,now,{source:'seedlink'}).error,undefined);
    }
    const onset=frame({station,timestamp:now-500,sampleRate:100,unit:'g',samples:Array(50).fill(.02)});
    const result=e.ingest(onset,now,{source:'seedlink'});
    assert.equal(result.error,undefined);
    assert.ok(result.trigger && result.trigger.pPick,'expected a vertical-component onset pick');
  }
  assert.equal(e.latestCandidate.pPhaseDetected,true);
  assert.equal(e.latestCandidate.pPhaseValidated,false);
  assert.equal(e.latestCandidate.pPhaseStationCount,3);
});

test('P-varış seyahat zamanı uyumu Marmara için yaklaşık kaynak konumu bulur',()=>{
  const origin=Date.now()-10000, epicenter={lat:40.72,lon:29.05};
  const stations=[
    {lat:40.55,lon:28.2},{lat:40.95,lon:28.4},
    {lat:40.45,lon:29.6},{lat:41.1,lon:29.5}
  ];
  const picks=stations.map((s,i)=>({stationId:`KO.LOC${i}`,...s,time:origin+haversineKm(epicenter.lat,epicenter.lon,s.lat,s.lon)/6*1000}));
  const result=locatePPhase(picks);
  assert.ok(result,'expected a travel-time-consistent location');
  assert.ok(Math.abs(result.lat-epicenter.lat)<.15);
  assert.ok(Math.abs(result.lon-epicenter.lon)<.15);
  assert.ok(result.rmsResidualSec<=1.5);
});


test('Marmara dışındaki istasyon dalga paketleri reddedilir',()=>{
  const outside=frame({station:{network:'KO',code:'OUT',lat:39.9,lon:32.5}});
  assert.match(validateWaveform(outside),/Marmara çalışma poligonu dışındaki/);
});

test('İznik odağındaki istasyonlar özel öncelik etiketi alır',()=>{
  const result=validateWaveform(frame({station:{network:'KO',code:'IZN_TEST',lat:40.43,lon:29.72}}));
  assert.notEqual(typeof result,'string');
  assert.equal(result.station.iznikPriority,true);
  const outsideFocus=validateWaveform(frame({station:{network:'KO',code:'MARMARA',lat:40.8,lon:28.5}}));
  assert.equal(outsideFocus.station.iznikPriority,false);
});

test('Marmara dışındaki istasyon verisi motor durumuna eklenmez',()=>{
  const engine=new StationEngine();
  const result=engine.ingest(frame({station:{network:'KO',code:'OUT',lat:40.0,lon:32.0}}));
  assert.match(result.error,/Marmara çalışma poligonu dışındaki/);
  assert.equal(engine.states.size,0);
});
