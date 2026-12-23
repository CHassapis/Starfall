/**
 * The path of a spell and a day's play: versions of one spell, learning, replacing, saving, removing; hit points,
 * prepared spells and a long rest on the sheet. All API traffic is synthetic; never reads a live player.
 */
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {fixture,CHARACTER_ID} from './fixtures.mjs';
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const base=process.env.FRONTEND_URL||'http://127.0.0.1:55052';const output=process.env.SCREENSHOT_DIR||'/tmp/starlights-frontend-shots';await mkdir(output,{recursive:true});
const browser=await chromium.launch();const results=[];
try {
 for(const width of [360,390]) {
  const data=fixture();const errors=[],writes=[];
  data.sources.push('Table Homebrew');
  for(const [id,source,auroraId] of [['spell-legacy',data.sources[0],'ID_PHB_SPELL_TEST_CIRCLE'],['spell-custom','Table Homebrew','ID_MY_TABLE_SPELL_CIRCLE']]) {
   data.options.push({...data.options[2],elementId:id,source});
   data.entries.push({...data.entries.find(e=>e.id==='spell-2'),id,source,auroraId,description:`<p>Distinct ${id} mechanics.</p>`});
  }
  data.choices[0].selected={elementId:'spell-reprint',name:'Circle of Shelter',source:data.sources[2]};
  data.choices.push({...data.choices[1],ruleId:'choice-cleric',registrationId:'cleric-casting',parentName:'Cleric Spellcasting'});
  const context=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce'});
  await context.addInitScript(()=>localStorage.setItem('starlights.player','Test Player'));
  await context.route(u=>u.pathname.startsWith('/api/'),async route=>{
   const req=route.request();try{
    if(req.method()!=='GET'&&!req.url().includes('/session'))writes.push(req.url());
    await route.fulfill({json:data.resolve(req.url(),req.method(),req.postDataJSON())});
   }catch(e){errors.push(e.message);await route.fulfill({status:501,json:{}})}
  });
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(15000);
  const shot=async name=>{await page.evaluate(async()=>{scrollTo(0,0);await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame)});await page.screenshot({path:`${output}/${name}-${width}.png`,fullPage:true});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+' overflow');};
  const pickers=page.locator('section.spell-browser');
  const available=i=>pickers.nth(i).locator('div.spell-browser');
  // one card for the spell, with a menu of its versions: 2014, 2024 (whose identical reprints count as one) and homebrew
  const NAME='Circle of Shelter';
  const card=i=>available(i).locator('article').filter({has:page.getByRole('heading',{name:NAME,exact:true})});
  const menu=i=>card(i).getByRole('combobox',{name:`Version of ${NAME}`,exact:true});
  const version=async(i,...ids)=>{const all=await menu(i).locator('option').evaluateAll(os=>os.map(o=>o.value));const id=ids.find(x=>all.includes(x));assert.ok(id,`version ${ids} of ${all}`);await menu(i).selectOption(id);return card(i).getByRole('button',{name:/^Learn/})};
  const search=async i=>{await available(i).getByRole('textbox',{name:'Search available spells'}).fill('Circle');await available(i).getByText('1 spell',{exact:true}).waitFor()};
  await page.goto(`${base}/characters/${CHARACTER_ID}`);await page.getByRole('tab',{name:/^Magic/}).click();
  await pickers.first().getByRole('button',{name:'Replace spell',exact:true}).click();
  await search(0);
  assert.equal(await menu(0).locator('option').count(),3,'2014, 2024 and homebrew versions');
  assert.equal(await menu(0).inputValue(),'spell-reprint','The card shows the version the character has');
  assert.ok(await card(0).getByRole('button',{name:'Learned',exact:true}).isDisabled());
  await card(0).locator('summary').click();
  await card(0).getByRole('combobox',{name:/Book printing/}).selectOption('spell-2');
  assert.equal(data.choices[0].selected.elementId,'spell-reprint','Preview preserves saved printing');assert.equal(writes.length,0,'Browsing has no writes');
  await shot('spell-identity');
  await pickers.first().getByRole('button',{name:'Close list',exact:true}).click();
  await pickers.nth(1).getByRole('button',{name:'Choose spell',exact:true}).click();
  await search(1);
  assert.ok(await (await version(1,'spell-2','spell-reprint')).isDisabled(),'Identical reprint already learned');
  assert.ok(await (await version(1,'spell-legacy')).isEnabled(),'Legacy version independent');
  assert.ok(await (await version(1,'spell-custom')).isEnabled(),'Homebrew independent');
  await pickers.nth(1).getByRole('button',{name:'Close list',exact:true}).click();
  await pickers.nth(2).getByRole('button',{name:'Choose spell',exact:true}).click();
  await search(2);
  assert.ok(await (await version(2,'spell-2','spell-reprint')).isEnabled(),'Other class retains server-approved choice');
  await pickers.nth(2).getByRole('button',{name:'Close list',exact:true}).click();
  await pickers.first().getByRole('button',{name:'Replace spell',exact:true}).click();
  await search(0);
  await (await version(0,'spell-legacy')).click();
  await pickers.first().getByRole('button',{name:'Replace spell',exact:true}).waitFor();
  assert.equal(data.choices[0].selected.elementId,'spell-legacy','Explicit replacement retains requested ID');
  await page.getByRole('button',{name:'Save',exact:true}).click();await page.getByText('No unsaved changes.',{exact:true}).waitFor();await page.reload();
  assert.equal(data.choices[0].selected.elementId,'spell-legacy','Saved ID survives reload');
  await page.getByRole('tab',{name:/^Magic/}).click();await pickers.first().getByRole('button',{name:'Remove',exact:true}).click();
  await pickers.first().getByRole('button',{name:'Choose spell',exact:true}).waitFor();assert.equal(data.choices[0].selected,null,'Explicit removal');
  await page.getByRole('button',{name:'Save',exact:true}).click();await page.getByText('No unsaved changes.',{exact:true}).waitFor();
  await page.goto(`${base}/characters/${CHARACTER_ID}/play`);await page.getByRole('heading',{name:/^Mira Vale$/i}).waitFor();
  await page.getByRole('textbox',{name:'Amount',exact:true}).fill('5');await page.getByRole('button',{name:'Temp HP',exact:true}).click();
  await page.waitForFunction(()=>!document.querySelector('fieldset')?.disabled);assert.equal(data.combat.temporaryHitPoints,5);
  await page.getByRole('textbox',{name:'Amount',exact:true}).fill('2');await page.getByRole('button',{name:'Damage',exact:true}).click();await page.waitForFunction(()=>!document.querySelector('fieldset')?.disabled);assert.equal(data.combat.temporaryHitPoints,3);assert.equal(data.combat.damage,3);
  await page.getByRole('link',{name:'Spellcasting',exact:true}).click();await page.getByRole('button',{name:'Unprepare',exact:true}).click();
  await page.locator('#spellcasting').getByRole('button',{name:'Prepare',exact:true}).first().click();
  await page.getByRole('button',{name:'Unprepare',exact:true}).waitFor();assert.equal(await page.locator('#spellcasting > details').getAttribute('open'),'');
  await page.getByRole('button',{name:'Long rest',exact:true}).click();await page.getByRole('button',{name:'Take the long rest',exact:true}).click();
  await page.waitForFunction(()=>!document.querySelector('fieldset')?.disabled);assert.equal(data.combat.damage,0);assert.equal(data.combat.temporaryHitPoints,0);assert.deepEqual(data.magic.expendedSlots,{});
  await shot('sheet-play');
  assert.deepEqual(errors,[]);results.push({width,spellIdentity:true,previewNoWrites:true,multiclass:true,replacementSaveReload:true,explicitRemoval:true,playState:true});
  await context.close();console.log('PASS focused QA',width);
 }
 await writeFile(`${output}/browser-results.json`,JSON.stringify(results,null,2));
}finally{await browser.close();}
