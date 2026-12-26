const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = name => fs.readFileSync(require.resolve('../' + name), 'utf8');
const script = name => source(name).match(/<script>([\s\S]*?)<\/script>/)[1];

test('Only known Telegram launches open the contact card or veterinary directory', () => {
  function destination(search, hash) {
    let result;
    const location = {search, hash, replace(url) { result = url; }};
    vm.runInNewContext(script('index.html'), {window:{location}, URLSearchParams});
    return result;
  }
  assert.equal(destination('?tgWebAppStartParam=administration', '#tgWebAppData=test'), './administration/');
  assert.equal(destination('?tgWebAppStartParam=vets', '#tgWebAppData=test'), './health-care/#category/20125');
  for (const search of ['', '?other=administration', '?tgWebAppStartParam=other']) {
    assert.equal(destination(search, '#data'), './main-v2/' + search + '#data');
  }
});

test('The two public handles open the expected Telegram conversations without sending a message', () => {
  const name = 'administration/index.html';
  const links = [...source(name).matchAll(/<a href="https:\/\/t.me(\/\w+)"/g)].map(m => m[1]);
  assert.deepEqual(links, ['/Izmail_Reklama', '/vanku13']);
  const events = [], clicks = [];
  const window = {TelegramWebviewProxy:{postEvent(type, data){events.push([type, JSON.parse(data)]);}}};
  window.parent = window;
  const document = {querySelectorAll(){return links.map(pathname => ({
    pathname, addEventListener(type, fn){assert.equal(type, 'click'); clicks.push(fn);}
  }));}};
  vm.runInNewContext(script(name), {window, document, URL});
  let intercepted = 0;
  const click = {button:0, preventDefault(){intercepted++;}};
  clicks.forEach(fn => fn(click));
  assert.deepEqual(events, [['web_app_ready',''], ...links.map(path_full => ['web_app_open_tg_link',{path_full}])]);
  delete window.TelegramWebviewProxy;
  clicks.forEach(fn => fn(click));
  assert.equal(intercepted, 2);
});

test('Online direct launches bypass the old home redirect in the service worker', async () => {
  const scope = 'https://example.test/app/';
  const handlers = {};
  const ctx = {
    URL, Request, Response, AbortController, setTimeout, clearTimeout,
    self:{location:new URL(scope), registration:{scope}, addEventListener(key, fn){handlers[key]=fn;}},
    caches:{open:async () => ({match:async ()=>new Response('stale'), put:async ()=>{}})},
    fetch:async ()=>new Response('new'),
  };
  vm.runInNewContext(source('sw.js'),ctx);
  for (const start of ['administration','vets']) {
    let result;
    handlers.fetch({request:{mode:'navigate', method:'GET', url:scope+'?tgWebAppStartParam='+start},
      respondWith(p){result=p;}, waitUntil(){}});
    assert.equal(await (await result).text(),'new');
  }
});

test('The veterinary launch signals Telegram without going through the home page', () => {
  const events = [];
  const classes = new Set();
  const document = {body:{classList:{add:c=>classes.add(c),remove:c=>classes.delete(c)}}};
  const handlers = {};
  const window = {
    addEventListener:(name,callback)=>handlers[name]=callback,
    TelegramWebviewProxy:{postEvent:(name,data)=>events.push([name,JSON.parse(data)])}
  };
  for (const hash of ['', '#city/Измаил/category/20125', '#category/20125']) {
    vm.runInNewContext(script('health-care/index.html'), {location:{hash}, window, document});
    assert.equal(classes.has('vet-launch'), hash === '#category/20125');
  }
  handlers.hashchange();
  assert.equal(classes.has('vet-launch'), false);
  assert.deepEqual(events, [['web_app_ready','']]);
});
