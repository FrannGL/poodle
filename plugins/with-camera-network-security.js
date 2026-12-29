const fs = require('node:fs/promises');
const path = require('node:path');
const { withAndroidManifest, withDangerousMod } = require('expo/config-plugins');

const IPV4_PATTERN = /^(?:\d{1,3}\.){3}\d{1,3}$/;

function isValidIpv4(value) {
  return IPV4_PATTERN.test(value) && value.split('.').every((octet) => Number(octet) <= 255);
}

function withCameraNetworkSecurity(config, { allowedIps = [] } = {}) {
  const ips = [...new Set(allowedIps)];
  if (ips.length === 0 || ips.some((ip) => !isValidIpv4(ip))) {
    throw new Error('with-camera-network-security requires valid IPv4 camera addresses.');
  }

  config = withAndroidManifest(config, (config) => {
    const application = config.modResults.manifest.application?.[0];
    if (!application) {
      throw new Error('Android manifest is missing its application element.');
    }

    application.$ = application.$ ?? {};
    application.$['android:networkSecurityConfig'] = '@xml/network_security_config';
    return config;
  });

  return withDangerousMod(config, [
    'android',
    async (config) => {
      const resourceDirectory = path.join(
        config.modRequest.platformProjectRoot,
        'app',
        'src',
        'main',
        'res',
        'xml',
      );
      const resourcePath = path.join(resourceDirectory, 'network_security_config.xml');
      const allowedDomains = ips
        .map((ip) => `    <domain includeSubdomains="false">${ip}</domain>`)
        .join('\n');
      const xml = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="false" />
  <domain-config cleartextTrafficPermitted="true">
${allowedDomains}
  </domain-config>
</network-security-config>
`;

      await fs.mkdir(resourceDirectory, { recursive: true });
      await fs.writeFile(resourcePath, xml, 'utf8');

      const debugManifestPath = path.join(
        config.modRequest.platformProjectRoot,
        'app',
        'src',
        'debug',
        'AndroidManifest.xml',
      );
      const debugManifest = await fs.readFile(debugManifestPath, 'utf8');
      const debugManifestWithCleartext = debugManifest.replace(
        /<application\b([^>]*?)(\/?>)/,
        (applicationTag, attributes, closingToken) => {
          const removeAttribute = attributes.match(/tools:remove="([^"]*)"/);
          if (removeAttribute?.[1].split(',').includes('android:networkSecurityConfig')) {
            return applicationTag;
          }

          const nextAttributes = removeAttribute
            ? attributes.replace(
                removeAttribute[0],
                `tools:remove="${removeAttribute[1]},android:networkSecurityConfig"`,
              )
            : `${attributes} tools:remove="android:networkSecurityConfig"`;
          return `<application${nextAttributes}${closingToken}`;
        },
      );
      await fs.writeFile(debugManifestPath, debugManifestWithCleartext, 'utf8');
      return config;
    },
  ]);
}

module.exports = withCameraNetworkSecurity;
