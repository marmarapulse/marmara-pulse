'use strict';

// SeisplotJS 3.2.7 StationXML helpers expect browser Element properties.
// @xmldom/xmldom 0.8.x supplies childNodes but not children/firstElementChild/
// childElementCount. Add standards-shaped read-only views to its real Element
// prototype, and expose that constructor for SeisplotJS instanceof checks.
function installStationXmlDomCompatibility(doc) {
  const root = doc && doc.documentElement;
  if (!root || !root.constructor || !root.constructor.prototype) {
    throw new Error('StationXML XML document has no usable documentElement.');
  }
  // SeisplotJS 3.2.7 treats an empty Station endDate attribute as a date
  // value, although FDSN StationXML uses it to represent an open-ended epoch.
  // Remove only empty Station endDate attributes so its model keeps endDate=null.
  const stationNodes = doc.getElementsByTagNameNS('http://www.fdsn.org/xml/station/1', 'Station');
  for (let i = 0; i < stationNodes.length; i++) {
    const station = stationNodes.item(i);
    const endDate = station && station.getAttribute('endDate');
    if (endDate != null && !String(endDate).trim()) station.removeAttribute('endDate');
  }
  const ElementCtor = root.constructor;
  globalThis.Element = ElementCtor;
  const proto = ElementCtor.prototype;
  // xmldom returns an empty string for a missing attribute. SeisplotJS treats
  // empty Station@endDate as a real date, so make the absent/open-ended value
  // distinguishable for this one optional StationXML attribute.
  if (!proto.__marmaraStationEndDateCompat) {
    const originalGetAttribute = proto.getAttribute;
    Object.defineProperty(proto, 'getAttribute', {
      configurable: true,
      writable: true,
      value: function(name) {
        const value = originalGetAttribute.call(this, name);
        const nodeName = String(this.localName || this.nodeName || '').split(':').pop();
        if (name === 'endDate' && nodeName === 'Station' && (value == null || !String(value).trim())) return null;
        return value;
      }
    });
    Object.defineProperty(proto, '__marmaraStationEndDateCompat', { value: true });
  }
  if (!('children' in proto)) {
    Object.defineProperty(proto, 'children', {
      configurable: true,
      get() {
        return Array.from(this.childNodes || []).filter(node => node && node.nodeType === 1);
      }
    });
  }
  if (!('firstElementChild' in proto)) {
    Object.defineProperty(proto, 'firstElementChild', {
      configurable: true,
      get() { return this.children[0] || null; }
    });
  }
  if (!('childElementCount' in proto)) {
    Object.defineProperty(proto, 'childElementCount', {
      configurable: true,
      get() { return this.children.length; }
    });
  }
  return doc;
}

module.exports = { installStationXmlDomCompatibility };
