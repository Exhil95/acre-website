// Run from the repository root with Playwright available in NODE_PATH.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
(async () => {
  const browser = await chromium.launch({channel: process.env.BROWSER || 'chrome', headless:true, args:['--disable-gpu']});
  try {
    const page = await browser.newPage({reducedMotion:'reduce'});
    await page.addInitScript(() => {
      if (location.protocol === 'https:') localStorage.setItem('acre_cookie_notice_v1', '1');
    });
    const errors = [], actions = [];
    let list = [], fail = false, reject = false, submission;
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(4000);
    const review = {author:'Tester', rating:4, comment:'Test <img src=x onerror=alert(1)> ' + 'x'.repeat(50), date:'2026-12-30'};
    await page.route('**/*', async route => {
      const req = route.request(), url = new URL(req.url());
      if (url.origin !== 'https://acreworks.pl') return route.abort();
      if (url.pathname !== '/reviews.php') {
        const file = path.resolve('.' + (url.pathname === '/' ? '/index.html' : url.pathname));
        if (!file.startsWith(process.cwd()+path.sep) || !fs.existsSync(file)) return route.fulfill({status:404});
        return route.fulfill({path:file});
      }
      const send = (payload, status=200) => route.fulfill({status,json:{ok:status<400,...payload}});
      if (req.method() === 'GET') {
        if (fail) return send({message:'Awaria'},503);
        const more = url.searchParams.has('before');
        return send({count:list.length, average:4, reviews:more?list.slice(3):list.slice(0,3), next:!more && list.length>3 ? 2 : null});
      }
      const body = req.postData();
      if (body.startsWith('action=')) {
        const params = new URLSearchParams(body);
        actions.push(params.get('action'));
        return send({review, published:actions.includes('approve'), message:'OK'});
      }
      submission = body;
      return reject ? send({message:'Limit zgłoszeń'},429) : send({message:'W moderacji'},201);
    });
    const base = 'https://acreworks.pl';
    const get = selector => page.locator(selector);
    const click = selector => get(selector).click();
    const visible = selector => get(selector).waitFor({state:'visible'});
    const fit = async () => assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    for (const width of [1440,1181,1024,768,390,320]) {
      await page.setViewportSize({width,height:850});
      await page.goto(base+'/wycena.html');
      if(width<=1180) await click('.menu-toggle');
      await click('.navlinks a[href="/#opinie"]');
      await visible('#review-toggle');
      await visible('#reviews-info');
      await fit();
      await click('#review-toggle');
      await visible('#review-form');
      await fit();
      await click('input[value="4"]');
      assert.equal(await get('input[name=rating]:checked').inputValue(),'4');
      if (process.env.PREVIEW && [1440,390].includes(width)) {
        await get('#review-form').evaluate(node => node.scrollIntoView({block:'start'}));
        await page.screenshot({path:path.join(process.env.PREVIEW,'review'+width+'.png')});
      }
      await click('#review-form button');
      assert(!submission);
      console.log('PASS menu, responsive form, required fields',width);
    }
    await get('input[name=author]').fill(review.author);
    await get('textarea[name=comment]').fill(review.comment);
    await get('input[name=consent]').check();
    reject = true;
    await click('#review-form button');
    await visible('#review-status.error');
    assert.equal(await get('textarea[name=comment]').inputValue(),review.comment);
    reject = false;
    await click('#review-form button');
    await get('#review-form').waitFor({state:'hidden'});
    assert.match(submission,/name="rating"\s+4/);
    assert.equal(await get('.review-card').count(),0);
    assert.equal(await get('#review-status').innerText(),'W moderacji');
    console.log('PASS rejected submission, retry, pending review hidden');
    fail = true;
    await page.reload();
    await visible('#reviews-info.error');
    fail = false;
    list = Array(4).fill(review);
    await click('#reviews-more');
    await visible('#reviews-score');
    assert.equal(await get('.review-card').count(),3);
    await click('#reviews-more');
    await get('.review-card').nth(3).waitFor();
    assert.equal(await get('.review-card img').count(),0);
    assert.equal(await get('.review-card p').first().textContent(),review.comment);
    await fit();
    console.log('PASS retry, pagination, text escaping, long words');
    const link = base + '/moderacja.html#' + 'a'.repeat(64);
    await page.goto(link);
    await visible('#review-actions');
    assert.deepEqual(actions,['preview']);
    assert(!page.url().includes('#'));
    await click('[value=approve]');
    await get('#review-actions').waitFor({state:'hidden'});
    await page.goto('about:blank');
    await page.goto(link);
    await visible('#review-actions');
    assert(await get('[value=approve]').isHidden());
    page.once('dialog', d=>d.accept());
    await click('[value=remove]');
    await get('#review-actions').waitFor({state:'hidden'});
    assert.deepEqual(actions,['preview','approve','preview','remove']);
    assert.deepEqual(errors,[]);
    console.log('PASS moderation, approval, removal, no JS errors');
  } finally { await browser.close(); }
})().catch(err=>{console.error(err);process.exitCode=1;});
