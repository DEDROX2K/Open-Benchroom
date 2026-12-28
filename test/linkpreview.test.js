import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHtml, iconLinks, isPrivateIp, linkPreview } from '../server/core/linkPreview.js';

test('reads the title, description, picture and icon of a page', () => {
  const p = parseHtml(`<html><head><title>Fallback</title><meta property="og:title" content="Fish &amp; chips"><meta content="A recipe" property="og:description"><meta property="og:image" content="/pic.jpg"><meta property="og:site_name" content="Kitchen"><link rel="shortcut icon" href="/i.png"></head></html>`, 'https://kitchen.example/recipes/1');
  assert.deepEqual(p, { title: 'Fish & chips', description: 'A recipe', site: 'Kitchen', image: 'https://kitchen.example/pic.jpg', icon: 'https://kitchen.example/i.png' });
});
test('falls back to the <title> and the default favicon', () => {
  const p = parseHtml('<title> Plain  page </title>', 'https://a.example/x');
  assert.equal(p.title, 'Plain page'); assert.equal(p.icon, 'https://a.example/favicon.ico'); assert.equal(p.image, null);
});
test('private and local addresses are refused', async () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.0.9', '172.20.0.1', '169.254.169.254', '::1', 'fd00::1', '::ffff:10.0.0.1']) assert.ok(isPrivateIp(ip), ip);
  assert.ok(!isPrivateIp('93.184.216.34'));
  for (const u of ['http://127.0.0.1:1234/v1/models', 'http://localhost/', 'http://192.168.1.1/', 'file:///etc/passwd', 'http://[::1]/'])
    await assert.rejects(linkPreview(u), u);
});

test('every place an icon might be is tried, the named ones first', () => {
  const links = iconLinks(`<link rel="apple-touch-icon" href="/touch.png"><link href='/a.svg' rel='icon' type="image/svg+xml">`, 'https://a.example/x/y');
  assert.deepEqual(links, ['https://a.example/a.svg', 'https://a.example/touch.png', 'https://a.example/favicon.ico']);
});
