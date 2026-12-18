/* Static inventory plus browser tests. Set ASTRA_LIVE_AUDIO=1 to stream remote test clips. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const site = path.resolve(__dirname, '../../astraJLPT');
const keys = require('../web-src/listening-keys.json');
const read = name => fs.readFileSync(path.join(site, name), 'utf8');
const origin = 'http://reader.test/astraJLPT-Editorial/';
const live = process.env.ASTRA_LIVE_AUDIO === '1';

function inventory() {
  const units = new Set();
  const catalogs = [1,2,3].map(n => read('levels/N' + n + '.html')).join('');
  let matched = 0, cues = 0, groups = 0, answers = 0, verified = 0;
  for (const folder of ['papers','listening']) {
    for (const file of fs.readdirSync(path.join(site,folder))) {
      const page = read(folder + '/' + file);
      const unit = file.replace('.html','');
      if (!page.includes('id="listening"')) {
        assert.ok(!page.includes('listening.js') && !page.includes('href="#listening"'), unit);
        continue;
      }
      const [level,month,year] = unit.split('_');
      const name = 'JLPT-' + level + '-' + year + '-' + month;
      const link = '../' + folder + '/' + file + (folder === 'papers' ? '#listening' : '');
      assert.ok(catalogs.includes('href="' + link + '"'), unit);
      assert.equal(units.has(unit), false);
      units.add(unit);
      if (folder === 'papers') {
        assert.match(page, /<nav [^>]*class="section-nav">[^\n]*?href="#listening" lang="ja">聴解<\/a>/);
        matched++;
      }
      const source = page.match(/href="([^"]+)" id="listen-source"/)[1];
      const url = new URL(source);
      assert.equal(url.origin, 'https://media.githubusercontent.com');
      assert.ok(url.pathname.endsWith('/exams/' + level + '/' + year + '-' + month + '/' + name + '.m4b'));
      assert.equal((page.match(/<audio\b/g)||[]).length, 1);
      assert.match(page, /<audio preload="none" id="listen-audio"><\/audio>/);
      assert.equal((page.match(/<h3 lang="ja" id="listen-\d"/g)||[]).length, 5);
      const rows = page.split(/<h3 lang="ja" id="listen-\d"/).slice(1);
      for (const [i,row] of rows.entries()) {
        const fields = [...row.matchAll(/<fieldset class="listen-choices [^>]*?(?: data-answer="(\d)")?>(.*?)<\/fieldset>/gs)];
        const expected = keys[unit][i];
        assert.equal(fields.map(m => m[1] || '?').join(''), expected, unit + ' section ' + (i+1));
        for (const [,answer,field] of fields) {
          assert.ok(field.includes('name="listen-' + (i+1) + '-'));
          if (!answer) continue;
          assert.ok(field.includes('value="' + answer + '"'));
          verified++;
        }
      }
      let end = 0;
      for (const [,start,stop,body] of page.matchAll(/data-start="(\d+)" data-stop="(\d+)"(.*?)<\/article>/gs)) {
        groups++;
        const times = [...body.matchAll(/data-cue="(\d+)" data-end="(\d+)"/g)];
        assert.equal(start,times[0][1]);
        assert.equal(stop,times.at(-1)[2]);
        for (const [,a,b] of times) {
          assert.ok(end <= +a && +a < +b,unit);
          end = +b;
          cues++;
        }
        answers += (body.match(/<fieldset/g)||[]).length;
      }
    }
  }
  assert.deepEqual([units.size, matched, groups, cues, answers], [94,88,2861,40984,2924]);
  assert.equal(verified, 2923);
  assert.equal(keys.N3_07_2026[0][0], '?');
  assert.match(read('papers/N3_12_2012.html'), /id="listen-1-1".*?data-answer="4".*?<b>4<\/b>イエ/s);
  assert.match(read('papers/N3_07_2010.html'), /id="listen-1-1".*?data-answer="1"/s);
  console.log('PASS listening inventory and cue ranges,',verified,'verified answers');
}

async function check(browser, name, width) {
  const page = await browser.newPage({viewport:{width,height:800}});
  const errors = [], requests = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => {
    const url = route.request().url();
    if (url.startsWith(origin)) {
      const local = new URL(url).pathname.slice(new URL(origin).pathname.length);
      return route.fulfill({path:path.join(site,local)});
    }
    requests.push(url);
    return live && url.startsWith('https://media.githubusercontent.com/media/astraJLPT/JLPT-Choukai-audiobook/')
      ? route.continue() : route.abort();
  });
  const written = name.startsWith('papers/');
  const url = origin + name + '.html';
  await page.goto(url + (written ? '' : '#listening'));
  if (written) {
    await page.locator('.paper .answer-radio').first().evaluate(r => r.click());
    await page.locator('.section-nav a[href="#listening"]').click();
  }
  const progress = () => page.locator('#progress').textContent();
  const before = written && await progress();
  assert.equal(requests.length,0);
  assert.ok(await page.evaluate(() => {
    const bounds = document.querySelector('#listen-title').getBoundingClientRect();
    return bounds.top >= (document.querySelector('.reader-subbar')?.offsetHeight||0)-1 &&
      bounds.bottom < innerHeight && document.documentElement.scrollWidth <= innerWidth;
  }), name + ' landing');
  const first = page.locator('.listen-choices label').first();
  const result = page.locator('output.listen-result');
  const check = page.locator('.listen-check').first();
  const setMode = mode => page.locator('[name=auto-grade][value=' + mode + ']').evaluate(el => el.click());
  await first.click();
  assert.match(await page.locator('#listen-count').textContent(), /^1 \/ /);
  assert.ok(await check.isHidden());
  assert.equal(await page.locator('.listen-feedback:visible').count(),1);
  if (written) assert.equal(await progress(),before);
  await page.reload();
  assert.ok(await first.locator('input').isChecked());
  assert.equal(await page.locator('.listen-feedback:visible').count(),1);
  if (written) assert.ok(await page.locator('.paper .answer-radio').first().isChecked());
  assert.equal(requests.length,0);
  if (name === 'papers/N1_12_2025') {
    // Compare the December 2025 selections with written cells after their color transitions.
    const colors = selector => page.locator(selector).evaluateAll(async rows => {
      await Promise.all(rows.flatMap(row => row.getAnimations().map(animation => animation.finished)));
      return rows.map(row => {
        const style = getComputedStyle(row);
        return [style.borderColor, style.backgroundColor];
      });
    });
    await page.evaluate(() => {
      const questions = document.querySelectorAll('.paper .question:has(.answer-radio)');
      [true, false].forEach((correct, i) => {
        const radio = questions[i].querySelector('.answer-radio[data-correct="' + correct + '"]');
        if (!radio.checked) radio.click();
      });
    });
    const cells = await colors('.paper .answer-radio:checked + .option');
    const selections = () => colors('#listen-2-2 input:checked + span, #listen-2-3 input:checked + span');
    await page.locator('#listen-2-2 label').nth(2).click();
    await page.locator('#listen-2-3 label').first().click();
    assert.notDeepEqual(cells[0],cells[1]);
    assert.deepEqual(await selections(),cells);
    await setMode('hide');
    const neutral = await selections();
    assert.deepEqual(neutral[0],neutral[1]);
    assert.equal(await result.textContent(),'');
    await page.locator('[data-grade]').first().evaluate(el => el.click());
    await page.locator('#score-dialog [data-dialog-close]').first().click();
    assert.deepEqual(await selections(),cells);
    await page.locator('[data-grade]').first().evaluate(el => el.click());
    assert.deepEqual(await selections(),neutral);
    await setMode('show');
    assert.deepEqual(await selections(),cells);
    await page.locator('#listen-2-3 label').nth(3).click();
    assert.deepEqual(await selections(),[cells[0],cells[0]]);
  }
  if (name === 'papers/N3_07_2026') {
    const tasks = page.locator('#listen-1-1 .listen-self-check');
    assert.ok(await tasks.locator('div').isHidden());
    await tasks.locator('summary').click();
    assert.ok(await tasks.locator('div').isVisible());
    assert.match(await tasks.locator('div').textContent(), /窓を全部閉めて、黒板を消します/);
    assert.equal(await page.locator('#listen-1-1 .listen-feedback').textContent(), 'Ungraded');
    assert.equal(await page.locator('#listen-1-1 .listen-wrong').count(), 0);
    await page.locator('#listen-1-2 label').nth(1).click();
    assert.equal(await result.textContent(), '1 / 1 correct · 1 ungraded');
    assert.equal(await progress(), before);
  }
  if (name === 'papers/N1_07_2026') {
    assert.equal(await result.textContent(),'0 / 1 correct');
    assert.equal(await page.locator('.listen-wrong .listen-feedback').textContent(),'Incorrect · Try again');
    await page.locator('[name=auto-spoil][value=yes]').evaluate(el => el.click());
    assert.equal(await page.locator('.listen-wrong .listen-feedback').textContent(),'Incorrect · Answer 3');
    await page.locator('#listen-1-1 label').nth(2).click();
    assert.equal(await result.textContent(),'1 / 1 correct');
    await page.locator('#listen-5-2 fieldset').first().locator('label').first().click();
    await page.locator('#listen-5-2 fieldset').last().locator('label').nth(2).click();
    assert.equal(await result.textContent(),'3 / 3 correct');
    assert.equal(await progress(),before);
    await setMode('hide');
    await check.click();
    assert.equal(await result.textContent(),'3 / 3 correct');
    await page.locator('.listen-check').last().click();
    assert.equal(await page.locator('.listen-feedback:visible').count(),0);
    await page.locator('.listen-check').last().click();
    page.once('dialog', dialog => dialog.accept());
    await page.locator('#listen-clear').click();
    assert.equal(await result.textContent(),'');
    assert.ok(await check.isDisabled());
    await setMode('show');
    assert.equal(await progress(),before);
  }
  if (!written) {
    await setMode('hide');
    assert.equal(await result.textContent(),'');
    await check.click();
    assert.match(await result.textContent(),/\/ 1 correct/);
    await page.reload();
    assert.equal(await result.textContent(),'');
    await setMode('show');
    assert.match(await result.textContent(),/\/ 1 correct/);
  }
  const question = page.locator('#listen-2-2');
  const start = Number(await question.getAttribute('data-start'))/1000;
  await question.locator('.listen-play').click();
  if (live) {
    await page.waitForFunction(t => {
      const a = document.querySelector('audio');
      return !a.paused && a.currentTime > t && a.currentTime < t + 5;
    }, start, {timeout:15000});
    await page.locator('#listen-toggle').click();
    await question.locator('summary').click();
    const line = question.locator('[data-cue]').first();
    await line.click();
    const end = Number(await line.getAttribute('data-end'))/1000;
    await page.waitForFunction(t => {
      const a = document.querySelector('audio');
      return a.paused && Math.abs(a.currentTime - t) < .5;
    }, end, {timeout:15000});
  } else {
    await page.getByText(/Unable to play the remote recording/).waitFor();
  }
  const src = await page.locator('#listen-source').getAttribute('href');
  assert.ok(requests.length && requests.every(r => r === src), name + ' remote URL');
  assert.deepEqual(errors,[]);
  console.log('PASS',name,width,live?'remote playback and transcript seek':'network fallback');
  await page.close();
}

(async () => {
  inventory();
  if (process.argv.includes('--inventory')) return;
  const engine = require('playwright')[process.env.ASTRA_ENGINE || 'chromium'];
  const browser = await engine.launch({executablePath:process.env.ASTRA_BROWSER, args:['--disk-cache-size=1']});
  try {
    for (const [name,width] of [['papers/N1_12_2025',820],['papers/N1_07_2026',1200],['papers/N2_12_2017',320],
                               ['papers/N3_07_2026',375],['papers/N3_07_2010',375],['listening/N1_12_2016',375]]) {
      await check(browser,name,width);
    }
  } finally { await browser.close(); }
})().catch(error => {console.error(error);process.exitCode=1;});
