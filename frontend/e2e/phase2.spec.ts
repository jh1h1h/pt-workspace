import {test,expect,type Page} from '@playwright/test';
let eid='',asset='',surface='',backlog='',testcase='',finding='',second='';
const sidebar=(page:Page)=>page.getByRole('complementary',{name:'Workspace navigation'});
const linked=(page:Page)=>page.getByRole('region',{name:'Linked records'});
async function saved(page:Page){await expect(page.getByRole('status').filter({hasText:/^Saved$/})).toBeVisible();}
async function createRecord(page:Page,button:string,title:string){await page.getByRole('button',{name:button,exact:true}).click();const dialog=page.getByRole('dialog',{name:'Create record'});await dialog.getByLabel('Record title').fill(title);await dialog.getByRole('button',{name:'Create record',exact:true}).click();await expect(page.getByLabel('Page title',{exact:true})).toHaveValue(title);return page.url().split('/').at(-1)!;}
async function createLinked(page:Page,title:string){await linked(page).getByRole('button',{name:'+ Add',exact:true}).click();await linked(page).getByRole('menuitem',{name:'Create linked record'}).click();const dialog=page.getByRole('dialog',{name:'Create record'});await dialog.getByLabel('Record title').fill(title);await dialog.getByRole('button',{name:'Create record',exact:true}).click();await expect(page.getByLabel('Page title',{exact:true})).toHaveValue(title);return page.url().split('/').at(-1)!;}
const route=(id:string)=>`/e/${eid}/pages/${id}`;
test.describe.serial('Phase 2 real-backend assessment workflow',()=>{
 test('P2-E01 create asset and attack surface then link',async({page})=>{
  await page.goto('/');await page.getByLabel('New engagement name').fill('Phase 2 acceptance');await page.getByRole('button',{name:'Create engagement',exact:true}).click();await expect(page.getByRole('banner').getByText('Home',{exact:true})).toBeVisible();eid=await page.getByLabel('Engagement switcher').inputValue();
  await sidebar(page).getByRole('link',{name:'Scope & Assets',exact:true}).click();await page.getByRole('button',{name:'Create standard scope pages'}).click();await expect(page.getByRole('link',{name:/Rules of engagement/}).first()).toBeVisible();asset=await createRecord(page,'Create asset','Acceptance application');await page.getByText('Asset properties',{exact:true}).click();await page.getByLabel('Hostname or URL',{exact:true}).fill('app.example.test');await page.getByRole('checkbox',{name:'In scope?',exact:true}).check();await saved(page);
  await sidebar(page).getByRole('link',{name:'Attack Surfaces',exact:true}).click();surface=await createRecord(page,'Create attack surface','Account boundary');await page.getByLabel('URL or route',{exact:true}).fill('/account');await page.getByLabel('HTTP method',{exact:true}).selectOption('GET');await saved(page);
  await linked(page).getByRole('button',{name:'+ Add',exact:true}).click();await linked(page).getByRole('menuitem',{name:'Link existing'}).click();const picker=page.getByRole('dialog',{name:'Link records'});await picker.getByLabel('Search related records').fill('Acceptance application');await picker.getByRole('checkbox',{name:'Select Acceptance application'}).check();await picker.getByRole('button',{name:'Add selected links'}).click();await expect(linked(page).getByRole('link',{name:'Acceptance application',exact:true})).toBeVisible();
 });
 test('asset properties collapse and scope edits persist without clearing hidden metadata',async({page,request})=>{
  const engagementResponse=await request.post('/api/v1/engagements',{data:{name:'Asset properties acceptance'}});
  expect(engagementResponse.ok()).toBeTruthy();
  const engagement=await engagementResponse.json();
  const assetResponse=await request.post(`/api/v1/engagements/${engagement.id}/assets`,{data:{
   title:'Scope checkbox application',application_owner:'Existing owner',approval_reference:'Approval-123'
  }});
  expect(assetResponse.ok()).toBeTruthy();
  const created=await assetResponse.json();
  const assetUrl=`/api/v1/engagements/${engagement.id}/assets/${created.id}`;
  const detailUrl=`/e/${engagement.id}/pages/${created.id}`;
  await page.goto(detailUrl);
  const summary=page.getByText('Asset properties',{exact:true});
  const scope=page.getByRole('checkbox',{name:'In scope?',exact:true});
  await expect(summary).toBeVisible();
  await expect(scope).toBeHidden();
  await expect(page.getByRole('heading',{name:'Custom properties',exact:true})).toBeHidden();
  await summary.click();
  await expect(scope).not.toBeChecked();
  for(const label of ['Application owner','Approval reference','Explicit testing authorization confirmed','Scope state'])await expect(page.getByLabel(label,{exact:true})).toHaveCount(0);
  await expect(page.getByText('Discovery is not authorization. Confirm approval and scope before testing.',{exact:true})).toHaveCount(0);
  const hostnameSaved=page.waitForResponse(response=>response.url().endsWith(assetUrl)&&response.request().method()==='PATCH');
  await page.getByLabel('Hostname or URL',{exact:true}).fill('app.example.test');
  expect((await hostnameSaved).ok()).toBeTruthy();
  const pending=await request.get(assetUrl);
  expect((await pending.json()).record).toMatchObject({scope_state:'Pending Confirmation',authorization_confirmed:false,application_owner:'Existing owner',approval_reference:'Approval-123'});
  const scopeSaved=page.waitForResponse(response=>response.url().endsWith(assetUrl)&&response.request().method()==='PATCH');
  await scope.check();
  await summary.click();
  expect((await scopeSaved).ok()).toBeTruthy();
  await saved(page);
  await page.reload();
  await expect(scope).toBeHidden();
  await summary.click();
  await expect(scope).toBeChecked();
  const scopeCleared=page.waitForResponse(response=>response.url().endsWith(assetUrl)&&response.request().method()==='PATCH');
  await scope.uncheck();
  expect((await scopeCleared).ok()).toBeTruthy();
  await saved(page);
  const excluded=await request.get(assetUrl);
  expect((await excluded.json()).record).toMatchObject({scope_state:'Out of Scope',authorization_confirmed:false,application_owner:'Existing owner',approval_reference:'Approval-123'});
  await page.goto(`/e/${engagement.id}/assets`);
  const tableSaved=page.waitForResponse(response=>response.url().endsWith(assetUrl)&&response.request().method()==='PATCH');
  await page.getByRole('checkbox',{name:`In scope? for ${created.display_id}`,exact:true}).check();
  expect((await tableSaved).ok()).toBeTruthy();
  await page.goto(detailUrl);
  await summary.click();
  await expect(scope).toBeChecked();
  const approved=await request.get(assetUrl);
  expect((await approved.json()).record).toMatchObject({scope_state:'In Scope',authorization_confirmed:true,application_owner:'Existing owner',approval_reference:'Approval-123'});
 });
 test('P2-E02 create backlog from attack surface',async({page})=>{await page.goto(route(surface));backlog=await createLinked(page,'Assess account boundary');await expect(linked(page).getByRole('link',{name:'Account boundary',exact:true})).toBeVisible();await expect(page.getByLabel('Backlog status',{exact:true})).toHaveValue('Queued');});
 test('P2-E03 create test linked to backlog',async({page})=>{await page.goto(route(backlog));testcase=await createLinked(page,'Account authorization test');await expect(linked(page).getByRole('link',{name:'Assess account boundary',exact:true})).toBeVisible();await expect(page.getByRole('textbox',{name:'Document',exact:true})).toContainText('Prerequisites');await page.getByText('Progress and assessment',{exact:true}).click();await page.getByLabel('Execution status',{exact:true}).selectOption('Completed');await page.getByLabel('Assessment outcome',{exact:true}).selectOption('Inconclusive');await saved(page);});
 test('P2-E04 create candidate finding from test',async({page})=>{await page.goto(route(testcase));finding=await createLinked(page,'Candidate authorization observation');await expect(page.getByLabel('Validation status',{exact:true})).toHaveValue('Candidate');await expect(page.getByLabel('Severity',{exact:true})).toHaveValue('Unassigned');await expect(page.getByRole('textbox',{name:'Document',exact:true})).toContainText('Validation notes');await expect(linked(page).getByRole('link',{name:'Account authorization test',exact:true})).toBeVisible();});
 test('P2-E05 both sides expose functional backlinks',async({page})=>{for(const [id,title] of [[asset,'Account boundary'],[surface,'Assess account boundary'],[backlog,'Account authorization test'],[testcase,'Candidate authorization observation']] as const){await page.goto(route(id));await expect(linked(page).getByRole('link',{name:title,exact:true})).toBeVisible();}await linked(page).getByRole('link',{name:'Candidate authorization observation',exact:true}).click();await expect(page.getByLabel('Page title',{exact:true})).toHaveValue('Candidate authorization observation');});
 test('P2-E06 rename surface without breaking links',async({page})=>{await page.goto(route(surface));await page.getByLabel('Page title',{exact:true}).fill('Renamed account boundary');await saved(page);await page.goto(route(backlog));const link=linked(page).getByRole('link',{name:'Renamed account boundary',exact:true});await expect(link).toHaveAttribute('href',route(surface));await link.click();await expect(page.getByLabel('Page title',{exact:true})).toHaveValue('Renamed account boundary');});
 test('P2-E07 drag Kanban status persists after reload',async({page})=>{await page.goto(`/e/${eid}/backlog`);await page.getByRole('tab',{name:'Kanban'}).click();const card=page.getByRole('group',{name:'Backlog card Assess account boundary',exact:true});const completed=page.getByRole('group',{name:'Completed column',exact:true});await card.dragTo(completed);await expect(completed.getByRole('link',{name:'Assess account boundary',exact:true})).toBeVisible();await page.reload();await page.getByRole('tab',{name:'Kanban'}).click();await expect(page.getByRole('group',{name:'Completed column',exact:true}).getByRole('link',{name:'Assess account boundary',exact:true})).toBeVisible();});
 test('P2-E08 backlog never automatically enters Home Priority Queue',async({page})=>{await page.goto(`/e/${eid}/home`);const queue=page.getByRole('region',{name:'Priority Queue'});await expect(queue.getByText('Nothing waiting. Add your next small step.')).toBeVisible();await expect(queue.getByText('Assess account boundary')).toHaveCount(0);});
 test('P2-E09 switching engagements isolates all specialized data',async({page,request})=>{await page.goto('/');await page.getByLabel('New engagement name').fill('Isolated Phase 2 engagement');await page.getByRole('button',{name:'Create engagement',exact:true}).click();await expect(page.getByRole('banner').getByText('Home',{exact:true})).toBeVisible();second=await page.getByLabel('Engagement switcher').inputValue();for(const [label,path] of [['Scope & Assets','assets'],['Attack Surfaces','attack-surfaces'],['Testing Backlog','backlog'],['Test Cases','test-cases'],['Findings','findings'],['Evidence','evidence']] as const){await sidebar(page).getByRole('link',{name:label,exact:true}).click();await expect(page.getByRole('table',{name:label,exact:true})).toBeVisible();await expect(page.getByText('No records match. Create a record or adjust your filters.')).toBeVisible();const response=await request.get(`/api/v1/engagements/${second}/${path}`);expect((await response.json()).items).toEqual([]);}const inaccessible=await request.get(`/api/v1/engagements/${second}/records/${surface}/relationships`);expect(inaccessible.status()).toBe(404);});
 test('P2-E10 reload preserves records documents and relationships',async({page})=>{await page.goto(`/e/${second}/home`);await page.getByLabel('Engagement switcher').selectOption(eid);await expect(page.getByRole('banner').getByText('Home',{exact:true})).toBeVisible();await page.goto(route(surface));const editor=page.getByRole('textbox',{name:'Document',exact:true});await editor.fill('Passive working notes preserved in SQLite.');await saved(page);await page.reload();await expect(page.getByRole('textbox',{name:'Document',exact:true})).toContainText('Passive working notes preserved in SQLite.');await expect(linked(page).getByRole('link',{name:'Acceptance application',exact:true})).toBeVisible();await expect(linked(page).getByRole('link',{name:'Assess account boundary',exact:true})).toBeVisible();await page.goto(route(finding));await page.reload();await expect(page.getByLabel('Validation status',{exact:true})).toHaveValue('Candidate');await page.goto(route(testcase));await page.reload();await page.getByText('Progress and assessment',{exact:true}).click();await expect(page.getByLabel('Execution status',{exact:true})).toHaveValue('Completed');await expect(page.getByLabel('Assessment outcome',{exact:true})).toHaveValue('Inconclusive');await expect(linked(page).getByRole('link',{name:'Candidate authorization observation',exact:true})).toBeVisible();await page.screenshot({path:'../docs/phase2-test-case-preview.png',fullPage:true});await page.goto(`/e/${eid}/backlog`);await page.getByRole('tab',{name:'Kanban'}).click();await page.screenshot({path:'../docs/phase2-kanban-preview.png',fullPage:true});});
});
