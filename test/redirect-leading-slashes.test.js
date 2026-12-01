'use strict';

const test = require('tap').test;
const ecstatic = require('../lib/core');
const http = require('http');
const request = require('request');

// Send the request-target unchanged. The `request` client and WHATWG URL
// parser both rewrite "//" and "\" before the server sees them.
function rawGet(port, requestPath, callback) {
  const req = http.request({
    host: '127.0.0.1',
    port,
    method: 'GET',
    path: requestPath
  }, (res) => {
    res.resume();
    callback(null, res);
  });
  req.on('error', callback);
  req.end();
}

function assertOriginRelative(t, location, port, label) {
  const origin = `http://127.0.0.1:${port}/`;
  t.equal(typeof location, 'string', `location present for ${label}`);
  t.equal(
    location.charAt(0) === '/' && location.charAt(1) !== '/' && location.charAt(1) !== '\\',
    true,
    `location starts with exactly one slash for ${label}: ${location}`
  );
  const resolved = new URL(location, origin);
  t.equal(
    resolved.host,
    `127.0.0.1:${port}`,
    `resolved host stays on the server for ${label}: ${location} -> ${resolved.href}`
  );
}

test('directory trailing-slash redirect is origin-relative', (t) => {
  const server = http.createServer(ecstatic(`${__dirname}/public`));

  server.listen(0, '127.0.0.1', () => {
    const { port } = server.address();
    // Request-target is slash, backslash, backslash, then the host-looking
    // segment. url.parse maps "\" to "/", so this is still a scheme-relative
    // Location unless leading slashes are collapsed.
    const attacks = [
      '//evil.example/..%2fsubdir',
      '//evil.example/../subdir',
      '/\\\\evil.example/..%2fsubdir'
    ];
    let pending = attacks.length + 2;

    function finish() {
      pending -= 1;
      if (pending === 0) {
        server.close(() => { t.end(); });
      }
    }

    attacks.forEach((requestPath) => {
      rawGet(port, requestPath, (err, res) => {
        t.error(err, `request error for ${JSON.stringify(requestPath)}`);
        if (err || !res) {
          finish();
          return;
        }
        t.equal(res.statusCode, 302, `status for ${JSON.stringify(requestPath)}`);
        assertOriginRelative(t, res.headers.location, port, JSON.stringify(requestPath));
        finish();
      });
    });

    request.get({
      uri: `http://127.0.0.1:${port}/subdir`,
      followRedirect: false
    }, (err, res) => {
      t.error(err);
      t.equal(res && res.statusCode, 302);
      t.equal(res && res.headers.location, '/subdir/');
      finish();
    });

    request.get({
      uri: `http://127.0.0.1:${port}/subdir?a=b`,
      followRedirect: false
    }, (err, res) => {
      t.error(err);
      t.equal(res && res.statusCode, 302);
      t.equal(res && res.headers.location, '/subdir/?a=b');
      finish();
    });
  });
});
