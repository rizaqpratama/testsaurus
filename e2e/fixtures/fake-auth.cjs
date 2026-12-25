// Isolated E2E issuer. Never deployed by the application compose files.
const https = require('node:https');
const fs = require('node:fs');
const { createPrivateKey, createPublicKey, sign } = require('node:crypto');
const key = createPrivateKey(fs.readFileSync('/fixtures/tls/key.pem'));
const jwk = { ...createPublicKey(key).export({ format: 'jwk' }), kid: 'testsaurus-e2e', alg: 'RS256', use: 'sig' };
const issuer = 'https://fake-auth/';
const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
https.createServer({ key: fs.readFileSync('/fixtures/tls/key.pem'), cert: fs.readFileSync('/fixtures/tls/cert.pem') }, (req, res) => {
  const url = new URL(req.url, issuer);
  res.setHeader('content-type', 'application/json');
  if (url.pathname === '/health') return res.end(JSON.stringify({ status: 'ok' }));
  if (url.pathname === '/.well-known/jwks.json') return res.end(JSON.stringify({ keys: [jwk] }));
  if (url.pathname === '/.well-known/openid-configuration') return res.end(JSON.stringify({ issuer, jwks_uri: issuer + '.well-known/jwks.json', authorization_endpoint: issuer + 'authorize', token_endpoint: issuer + 'oauth/token', response_types_supported: ['code'], subject_types_supported: ['public'], id_token_signing_alg_values_supported: ['RS256'] }));
  if (url.pathname === '/test/token') {
    const sub = url.searchParams.get('sub') || 'auth0|e2e-smoke';
    const now = Math.floor(Date.now() / 1000);
    const user = { sub, email: `${sub.replace(/[^a-z0-9]/gi, '-')}@example.test`, name: 'E2E smoke user' };
    const data = encode({ alg: 'RS256', kid: jwk.kid, typ: 'JWT' }) + '.' + encode({ ...user, 'https://testsaurus/email': user.email, 'https://testsaurus/email_verified': true, iss: issuer, aud: 'https://testsaurus-e2e-api', iat: now, exp: now + 3600, scope: 'openid profile email' });
    const token = data + '.' + sign('RSA-SHA256', Buffer.from(data), key).toString('base64url');
    return res.end(JSON.stringify({ token, user, expiresAt: now + 3600 }));
  }
  res.statusCode = 404; res.end(JSON.stringify({ error: 'not_found' }));
}).listen(443, '0.0.0.0');
