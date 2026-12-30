// Run from the repository root with Node.js, PHP 8 CLI and PDO SQLite.
// Each call runs a fresh PHP process. No network, production files or real mail.
const {execFileSync} = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'acre-reviews-'));
const www = path.join(root, 'www');
const runner = String.raw`
if (PHP_VERSION_ID < 80000 || function_exists('mail') || !extension_loaded('pdo_sqlite')) exit(2);
if (!function_exists('mail')) {
    function mail($to, $subject, $body, $headers) {
        if ($to !== 'kontakt@acreworks.pl' || getenv('FAIL_MAIL') === '1') return false;
        file_put_contents('outbox.txt', $body);
        return true;
    }
}
[$_POST, $_GET, $_SERVER] = json_decode(stream_get_contents(STDIN), true);
require 'reviews.php';
`;
function api(post, options = {}) {
  const request = [post || {}, options.query || {}, {
    REQUEST_METHOD: post ? 'POST' : 'GET',
    REMOTE_ADDR: options.ip || '192.0.2.1',
    HTTP_ORIGIN: options.origin || 'https://acreworks.pl'
  }];
  return JSON.parse(execFileSync('php', ['-d', 'disable_functions=mail', '-r', runner], {
    cwd: www, input: JSON.stringify(request),
    env: {...process.env, FAIL_MAIL: options.failMail ? '1' : '0'}
  }));
}
function submit(rating, ip) {
  assert.equal(api({...data, rating:String(rating)}, {ip}).ok,true);
  return fs.readFileSync(path.join(www, 'outbox.txt'), 'utf8').match(/moderacja\.html#([a-f0-9]{64})/)[1];
}
const data = {author:'Test', comment:'Testowa opinia o druku.', rating:'5', consent:'yes'};
try {
  fs.mkdirSync(www);
  fs.copyFileSync('reviews.php',path.join(www,'reviews.php'));
  assert.equal(api().count,0);
  assert.equal(api(data,{origin:'https://example.org'}).ok,false);
  for (const invalid of [{consent:''},{author:[]},{comment:'abc'},{rating:'6'},{website:'spam'}]) {
    assert.equal(api({...data,...invalid}).ok,false);
  }
  assert.equal(api(data,{failMail:true,ip:'192.0.2.2'}).ok,false);
  const token = submit(5);
  assert.equal(api().count,0);
  assert.equal(api({token:'a'.repeat(64),action:'approve'}).ok,false);
  assert.equal(api({token,action:'preview'}).published,false);
  assert.equal(api().count,0);
  assert.equal(api({token,action:'approve'}).ok,true);
  assert.equal(api({token,action:'approve'}).ok,false);
  assert.equal(api({token,action:'preview'}).published,true);
  assert.deepEqual(Object.keys(api().reviews[0]).sort(),['author','comment','date','rating']);
  assert.equal(api({action:'remove',token:submit(2)}).ok,true);
  for(const rating of [4,3,2]) {
    const next = submit(rating, rating === 4 ? '192.0.2.1' : '192.0.2.3');
    assert.equal(api({action:'approve',token:next}).ok,true);
  }
  assert.equal(api(data).ok,false);
  const first = api();
  assert.equal(first.average,3.5);
  assert.deepEqual(first.reviews.map(r=>r.rating),[2,3,4]);
  assert.deepEqual(api(null,{query:{before:first.next}}).reviews.map(r=>r.rating),[5]);
  assert.equal(api({token,action:'remove'}).ok,true);
  assert.equal(api({token,action:'preview'}).ok,false);
  assert.equal(api().average,3);
  assert.equal(api().count,3);
  console.log('PASS review API with isolated SQLite and fake mail');
} finally {
  fs.rmSync(root,{recursive:true,force:true});
}
