import { detectDevice, deviceName } from '../../../../../src/client/src/app/core/platform/device';
import { smsHref, smsSupport } from '../../../../../src/client/src/app/core/platform/sms';

const WEBKIT = 'AppleWebKit/605.1.15 (KHTML, like Gecko)';
const CHROMIUM = 'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';

const UA = {
  iphone: `Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) ${WEBKIT} Version/18.0 Mobile/15E148 Safari/604.1`,
  iphoneApp: `Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) ${WEBKIT} Mobile/15E148`,
  iosChrome: `Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) ${WEBKIT} CriOS/130.0 Mobile/15E148 Safari/604.1`,
  iosFirefox: `Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) ${WEBKIT} FxiOS/131.0 Mobile/15E148 Safari/605.1.15`,
  ipad: `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${WEBKIT} Version/18.0 Safari/605.1.15`,
  android: `Mozilla/5.0 (Linux; Android 15; K) ${CHROMIUM}`,
  androidFirefox: 'Mozilla/5.0 (Android 15; Mobile; rv:132.0) Gecko/132.0 Firefox/132.0',
  mac: `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${WEBKIT} Version/18.0 Safari/605.1.15`,
  edge: `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${CHROMIUM} Edg/130.0`,
  linux: 'Mozilla/5.0 (X11; Linux x86_64; rv:132.0) Gecko/20100101 Firefox/132.0',
};

describe('detectDevice', () => {
  it.each([
    ['iphone', 0, 'ios', 'safari'],
    ['iphoneApp', 5, 'ios', 'safari'],
    ['iosChrome', 5, 'ios', 'chrome'],
    ['iosFirefox', 5, 'ios', 'firefox'],
    ['ipad', 5, 'ios', 'safari'],
    ['android', 5, 'android', 'chrome'],
    ['androidFirefox', 5, 'android', 'firefox'],
    ['mac', 0, 'macos', 'safari'],
    ['edge', 0, 'windows', 'edge'],
    ['linux', 0, 'linux', 'firefox'],
  ] as const)('%s', (name, touch, os, browsers) => {
    expect(detectDevice(UA[name], touch)).toEqual({ os, browsers });
  });

  it('names the device and browser', () => {
    expect(deviceName(UA.iphone, 5)).toBe('iPhone, Safari');
    expect(deviceName(UA.ipad, 5)).toBe('iPad, Safari');
    expect(deviceName(UA.linux, 0)).toBe('Linux, Firefox');
  });
});

describe('sms links', () => {
  it('says what each system can do', () => {
    expect(
      (['ios', 'android', 'macos', 'windows', 'linux', 'other'] as const).map(smsSupport),
    ).toEqual(['yes', 'yes', 'maybe', 'unlikely', 'unlikely', 'unlikely']);
  });

  it('uses & on iOS and ? elsewhere, with the text encoded', () => {
    expect(smsHref('ios', '+1 (555) 010-0199', 'a & b?')).toBe(
      'sms:+15550100199&body=a%20%26%20b%3F',
    );
    expect(smsHref('android', '555.010.0199', 'hi')).toBe('sms:5550100199?body=hi');
    expect(smsHref('linux', '5550100199', null)).toBe('sms:5550100199');
  });
});
