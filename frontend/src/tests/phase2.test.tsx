import {beforeEach,afterEach,it,expect,vi} from 'vitest';
import {render,screen,within,waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {createMemoryRouter,RouterProvider} from 'react-router-dom';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import type {Page} from '../api/types';
import type {RecordProperties as Properties,Relationship} from '../api/recordTypes';
import {api} from '../api/client';
import {recordApi} from '../api/records';
import {RecordModule} from '../features/records/RecordModule';
import {RecordProperties} from '../features/records/RecordProperties';
import {RelatedRecordPicker,RelatedRecordsPanel} from '../features/records/RelatedRecordsPanel';
import {DiscoveryPanel} from '../features/records/DiscoveryPanel';
import {Home} from '../features/Home';
import {PageDetail} from '../features/PageDetail';
import {page,task} from './fixtures';
import type {useAutosave} from '../hooks/useAutosave';
import {saves} from '../hooks/saveCoordinator';
import type {ReactNode} from 'react';
function record(id:string,properties:Properties):Page{return page({id,title:id,display_id:`${properties.kind.toUpperCase()}-0001`,page_type:properties.kind,record:properties});}
const asset=()=>record('Application',{kind:'asset',asset_type:'Application',hostname_url:'app.example.test',environment:'Staging',scope_state:'Pending Confirmation',authentication_requirements:'',application_owner:null,authorization_confirmed:false,approval_reference:null,tags:[]});
const surface=(id='Surface',status:'To Review'|'Reviewed'='To Review')=>record(id,{kind:'surface',surface_type:'HTTP endpoint',url_route:'/account',http_method:'GET',parameter_name:null,parameter_location:null,authentication_state:'anonymous',roles:[],status,tags:[],duplicate_ids:[]});
const backlog=()=>record('Assess authorization',{kind:'backlog',objective:'Review boundary',category:'Authorization',priority:'P1',status:'Queued',blocker_reason:null,due_date:null});
const testCase=(priority:`P${number}`='P2')=>record('Boundary test',{kind:'test_case',category:'Authorization',priority,execution_status:'Not Started',assessment_outcome:'Not Assessed',testing_notes:''});
const finding=()=>record('Finding candidate',{kind:'finding',vulnerability_category:'Authorization',cwe:null,owasp:null,validation_status:'Candidate',severity:'Unassigned',cvss_score:null,cvss_vector:null,severity_rationale:null,verified_at:null,verification_note:''});
let rows:Page[];let links:Relationship[];
function mount(element:ReactNode,detail=false){const client=new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}});const router=createMemoryRouter([{path:detail?'/e/:eid/pages/:pid':'/e/:eid/*',element}],{initialEntries:[detail?'/e/e1/pages/Boundary%20test':'/e/e1/home']});return render(<QueryClientProvider client={client}><RouterProvider router={router}/></QueryClientProvider>);}
function saveMock():ReturnType<typeof useAutosave>{return {change:vi.fn(),status:'Saved',error:'',flush:vi.fn().mockResolvedValue(undefined),download:vi.fn(),review:vi.fn().mockResolvedValue(undefined),latest:null,overwrite:vi.fn().mockResolvedValue(undefined)};}
function filtered(kind:string,params:Record<string,string>={}){const filters=JSON.parse(params.filters||'{}') as Record<string,string>;return rows.filter(p=>p.record?.kind===kind&&p.title.toLowerCase().includes((params.q||'').toLowerCase())&&Object.entries(filters).every(([key,value])=>String(Reflect.get(p.record!,key))===value)&&(kind!=='observation'||!params.surface_id||p.record?.kind==='observation'&&p.record.surface_id===params.surface_id));}
beforeEach(()=>{rows=[asset(),surface(),backlog(),testCase(),finding()];links=[];
 vi.spyOn(api,'pages').mockImplementation(async(_eid,q='')=>rows.filter(p=>p.title.toLowerCase().includes(q.toLowerCase())));
 vi.spyOn(api,'page').mockImplementation(async(_eid,id)=>rows.find(p=>p.id===id)!);
 vi.spyOn(api,'tasks').mockResolvedValue([task('Personal only','P2')]);
 vi.spyOn(api,'scratchpad').mockResolvedValue(page({id:'scratch',page_type:'scratchpad'}));vi.spyOn(api,'recent').mockResolvedValue([]);
 vi.spyOn(recordApi,'list').mockImplementation(async(_eid,kind,params={})=>{const items=filtered(kind,params);return {items,total:items.length,offset:0,limit:20};});
 vi.spyOn(recordApi,'all').mockImplementation(async(_eid,kind,params={})=>filtered(kind,params));
 vi.spyOn(api,'patch').mockImplementation(async(p,changes)=>{const updated={...p,...changes,record:p.record?{...p.record,...changes} as Properties:p.record,revision:p.revision+1};rows=rows.map(row=>row.id===p.id?updated:row);return updated;});
 vi.spyOn(recordApi,'relationships').mockImplementation(async(_eid,id)=>links.filter(r=>r.source.id===id||r.target.id===id).map(r=>({...r,direction:r.source.id===id?'outgoing':'incoming'})));
 vi.spyOn(recordApi,'linkMany').mockImplementation(async(_eid,id,inputs)=>{const source=rows.find(p=>p.id===id)!;const refs=(p:Page)=>({id:p.id,title:p.title,display_id:p.display_id,kind:p.page_type,deleted:false});const added=inputs.map((input,i)=>({id:`link-${links.length+i}`,source:refs(source),target:refs(rows.find(p=>p.id===input.target_id)!),relationship_type:input.relationship_type??'related_to',direction:'outgoing' as const,created_at:'2026-01-01'}));links.push(...added);return added;});
});
afterEach(()=>{vi.restoreAllMocks();saves.entries.clear();saves.notify();});
it('P2-F01 Scope & Assets provides editable asset inventory',async()=>{mount(<RecordModule kind="asset"/>);await screen.findByRole('table',{name:'Scope & Assets'});expect(screen.getByRole('heading',{name:'Engagement documentation'})).toBeInTheDocument();const title=screen.getByLabelText('Title for ASSET-0001');await userEvent.clear(title);await userEvent.type(title,'Edited application');await waitFor(()=>expect(api.patch).toHaveBeenCalledWith(expect.objectContaining({id:'Application'}),expect.objectContaining({title:'Edited application'})),{timeout:3000});});
it('asset properties start collapsed and use a single scope checkbox',async()=>{
 const p=asset(),save=saveMock();
 mount(<RecordProperties page={p} save={save}/>);
 const summary=screen.getByText('Asset properties',{exact:true});
 const disclosure=summary.closest('details');
 expect(disclosure).not.toHaveAttribute('open');
 expect(screen.getByRole('heading',{name:'Custom properties',hidden:true}).closest('details')).toBe(disclosure);
 expect(save.change).not.toHaveBeenCalled();
 await userEvent.click(summary);
 expect(disclosure).toHaveAttribute('open');
 for(const label of ['Application owner','Approval reference','Explicit testing authorization confirmed','Scope state'])expect(screen.queryByLabelText(label)).not.toBeInTheDocument();
 expect(screen.queryByText(/Discovery is not authorization|Explicitly approved for the documented scope/)).not.toBeInTheDocument();
 const scope=screen.getByRole('checkbox',{name:'In scope?'});
 expect(scope).not.toBeChecked();
 await userEvent.type(screen.getByLabelText('Environment'),' QA');
 expect(save.change).toHaveBeenLastCalledWith({environment:'Staging QA'});
 await userEvent.click(scope);
 expect(scope).toBeChecked();
 expect(save.change).toHaveBeenLastCalledWith({scope_state:'In Scope',authorization_confirmed:true});
 await userEvent.click(summary);
 expect(disclosure).not.toHaveAttribute('open');
 await userEvent.click(summary);
 expect(scope).toBeChecked();
 await userEvent.click(scope);
 expect(scope).not.toBeChecked();
 expect(save.change).toHaveBeenLastCalledWith({scope_state:'Out of Scope',authorization_confirmed:false});
});
it('asset scope checkbox reflects an existing approved scope',async()=>{
 const p=asset(),save=saveMock();
 if(p.record?.kind!=='asset')throw new Error('Expected asset fixture');
 p.record={...p.record,scope_state:'In Scope',authorization_confirmed:true,application_owner:'Existing owner',approval_reference:'Approval-123'};
 mount(<RecordProperties page={p} save={save}/>);
 await userEvent.click(screen.getByText('Asset properties',{exact:true}));
 expect(screen.getByRole('checkbox',{name:'In scope?'})).toBeChecked();
 expect(save.change).not.toHaveBeenCalled();
});
it('asset table uses the scope checkbox and retains pending-scope filtering',async()=>{
 mount(<RecordModule kind="asset"/>);
 const scope=await screen.findByRole('checkbox',{name:'In scope? for ASSET-0001'});
 expect(scope).not.toBeChecked();
 await userEvent.click(scope);
 await waitFor(()=>expect(api.patch).toHaveBeenCalledWith(expect.objectContaining({id:'Application'}),expect.objectContaining({scope_state:'In Scope',authorization_confirmed:true})),{timeout:3000});
 await userEvent.click(scope);
 await waitFor(()=>expect(api.patch).toHaveBeenCalledWith(expect.objectContaining({id:'Application'}),expect.objectContaining({scope_state:'Out of Scope',authorization_confirmed:false})),{timeout:3000});
 await userEvent.click(screen.getByRole('button',{name:'Filter'}));
 await userEvent.selectOptions(screen.getByLabelText('Filter In scope?'),'Pending Confirmation');
 await waitFor(()=>expect(recordApi.list).toHaveBeenCalledWith('e1','asset',expect.objectContaining({filters:JSON.stringify({scope_state:'Pending Confirmation'})})));
});
it('P2-F02 surface table filters and inline status edits',async()=>{rows.push({...surface('Reviewed surface','Reviewed'),display_id:'SURF-0002'});mount(<RecordModule kind="surface"/>);await screen.findByRole('table',{name:'Attack Surfaces'});await userEvent.click(screen.getByRole('button',{name:'Filter'}));await userEvent.selectOptions(screen.getByLabelText('Filter Testing status'),'Reviewed');await userEvent.click(screen.getByRole('button',{name:'Done'}));await waitFor(()=>expect(screen.queryByLabelText('Title for SURFACE-0001')).not.toBeInTheDocument());await userEvent.selectOptions(await screen.findByLabelText('Testing status for SURF-0002'),'Blocked');await waitFor(()=>expect(api.patch).toHaveBeenCalledWith(expect.objectContaining({id:'Reviewed surface'}),expect.objectContaining({status:'Blocked'})),{timeout:3000});});
it('P2-F03 multiple observations retain historical classifications',async()=>{const p=surface();for(const [i,classification] of (['Inferred','Advertised','Observed'] as const).entries())rows.push(record(`Observation ${i}`,{kind:'observation',surface_id:p.id,classification,discovery_source:'manual',source_reference:'notes',observed_method:null,observed_at:'2026-01-01',relevant_role:null,authentication_context:null,confidence_note:'Retained',evidence_id:null}));mount(<DiscoveryPanel page={p}/>);const panel=await screen.findByRole('region',{name:'Discovery observations'});for(const c of ['Inferred','Advertised','Observed'])await within(panel).findByText(c);expect(within(panel).getAllByRole('link')).toHaveLength(3);});
it('P2-F04 backlog has working table and Kanban status controls',async()=>{mount(<RecordModule kind="backlog"/>);await screen.findByRole('table',{name:'Testing Backlog'});await userEvent.click(screen.getByRole('tab',{name:'Kanban'}));const queued=await screen.findByRole('group',{name:'Queued column'});await within(queued).findByRole('link',{name:'Assess authorization'});expect(screen.getAllByRole('group').filter(e=>e.getAttribute('aria-label')?.endsWith('column'))).toHaveLength(5);});
it('P2-F05 Personal Tasks and Backlog stay separate in Home',async()=>{vi.mocked(api.tasks).mockResolvedValue([task('Personal only','P2'),backlog()]);mount(<Home/>);const queue=screen.getByRole('region',{name:'Priority Queue'});await within(queue).findByRole('checkbox',{name:'Complete Personal only'});expect(within(queue).queryByText('Assess authorization')).not.toBeInTheDocument();});
it('P2-F06 execution and outcome edit independently',async()=>{const p=testCase(),save=saveMock();mount(<RecordProperties page={p} save={save}/>);await userEvent.selectOptions(screen.getByLabelText('Execution status'),'Completed');expect(screen.getByLabelText('Assessment outcome')).toHaveValue('Not Assessed');await userEvent.selectOptions(screen.getByLabelText('Assessment outcome'),'Inconclusive');expect(screen.getByLabelText('Execution status')).toHaveValue('Completed');expect(save.change).toHaveBeenCalledWith({execution_status:'Completed'});expect(save.change).toHaveBeenCalledWith({assessment_outcome:'Inconclusive'});});
it('Test Cases show priority and expose sorting and filtering',async()=>{
 rows[3]=testCase('P12');
 mount(<RecordModule kind="test_case"/>);
 const table=await screen.findByRole('table',{name:'Test Cases'});
 expect(within(table).getByRole('button',{name:'Sort Priority'})).toBeInTheDocument();
 expect(within(table).getByLabelText('Priority for TEST_CASE-0001')).toHaveValue('P12');
 await waitFor(()=>expect(recordApi.list).toHaveBeenCalledWith('e1','test_case',expect.objectContaining({sort:'priority',direction:'asc',secondary_sort:'title',secondary_direction:'asc'})));
 await userEvent.click(within(table).getByRole('button',{name:'Sort Priority'}));
 await waitFor(()=>expect(recordApi.list).toHaveBeenCalledWith('e1','test_case',expect.objectContaining({sort:'priority',direction:'desc'})));
 await userEvent.click(screen.getByRole('button',{name:'Filter'}));
 await userEvent.type(screen.getByLabelText('Filter Priority'),'P12');
 await waitFor(()=>expect(recordApi.list).toHaveBeenCalledWith('e1','test_case',expect.objectContaining({filters:JSON.stringify({priority:'P12'})})));
 await userEvent.selectOptions(screen.getByLabelText('Then sort records by'),'title');
 await waitFor(()=>expect(recordApi.list).toHaveBeenCalledWith('e1','test_case',expect.objectContaining({secondary_sort:'title',secondary_direction:'asc'})));
 await userEvent.selectOptions(screen.getByLabelText('Then sort direction'),'desc');
 await waitFor(()=>expect(recordApi.list).toHaveBeenCalledWith('e1','test_case',expect.objectContaining({sort:'priority',direction:'desc',secondary_sort:'title',secondary_direction:'desc'})));
});
it('imported Test Case leads with actions and finding criteria',async()=>{
 const p=testCase();p.content={type:'doc',content:[
  {type:'heading',attrs:{level:2},content:[{type:'text',text:'Prerequisites'}]},
  {type:'paragraph',content:[{type:'text',text:'Use an approved fixture.'}]},
  {type:'heading',attrs:{level:2},content:[{type:'text',text:'Testing procedure'}]},
  {type:'paragraph',content:[{type:'text',text:'1. Open the application login.'}]},
  {type:'heading',attrs:{level:2},content:[{type:'text',text:'Finding threshold'}]},
  {type:'paragraph',content:[{type:'text',text:'A different account gains access.'}]}
 ]};rows=[p];vi.spyOn(api,'open').mockResolvedValue(undefined);
 mount(<PageDetail/>,true);
 const instructions=await screen.findByRole('region',{name:'Test instructions'});
 expect(within(instructions).getByText('Open the application login.')).toBeInTheDocument();
 expect(within(instructions).getByText('A different account gains access.')).toBeInTheDocument();
 expect(screen.getByText('Progress and assessment',{exact:false}).closest('details')).not.toHaveAttribute('open');
 expect(screen.getByText('Edit full test case').closest('details')).not.toHaveAttribute('open');
 await userEvent.click(screen.getByText('Progress and assessment',{exact:false}));
 expect(screen.getByLabelText('Execution status')).toHaveValue('Not Started');
});
it('P2-F07 lifecycle controls require explicit finding verification',async()=>{const p=finding(),save=saveMock();const confirmed={...p,revision:3,record:{...p.record!,kind:'finding' as const,validation_status:'Confirmed' as const,verified_at:'2026-01-01',verification_note:'Reviewed evidence'} as Properties};vi.spyOn(recordApi,'verify').mockResolvedValue(confirmed);mount(<RecordProperties page={p} save={save}/>);const status=screen.getByLabelText('Validation status');expect(within(status).queryByRole('option',{name:'Confirmed'})).not.toBeInTheDocument();await userEvent.selectOptions(screen.getByLabelText('Severity'),'High');expect(status).toHaveValue('Candidate');await userEvent.selectOptions(status,'Validating');await userEvent.type(screen.getByLabelText('Verification note'),'Reviewed evidence');await userEvent.click(screen.getByRole('button',{name:'Verify finding'}));await waitFor(()=>expect(screen.getByLabelText('Validation status')).toHaveValue('Confirmed'));expect(recordApi.verify).toHaveBeenCalledWith(expect.objectContaining({id:p.id}),'Reviewed evidence');expect(within(screen.getByLabelText('Validation status')).getByRole('option',{name:'Report Ready'})).toBeInTheDocument();});
it('P2-F08 searchable relationship picker allows multiple selections',async()=>{const p=asset(),close=vi.fn();mount(<RelatedRecordPicker page={p} onClose={close}/>);await userEvent.click(await screen.findByRole('checkbox',{name:'Select Surface'}));await userEvent.click(screen.getByRole('checkbox',{name:'Select Boundary test'}));await userEvent.type(screen.getByLabelText('Search related records'),'Finding');await userEvent.click(await screen.findByRole('checkbox',{name:'Select Finding candidate'}));await userEvent.click(screen.getByRole('button',{name:'Add selected links'}));await waitFor(()=>expect(close).toHaveBeenCalled());expect(recordApi.linkMany).toHaveBeenCalledWith('e1',p.id,expect.arrayContaining([{target_id:'Surface',relationship_type:'related_to'},{target_id:'Boundary test',relationship_type:'related_to'},{target_id:'Finding candidate',relationship_type:'related_to'}]));});
it('P2-F09 both ends show newly added relationships',async()=>{const a=asset(),b=surface();mount(<><RelatedRecordsPanel page={a}/><RelatedRecordsPanel page={b}/></>);const panels=screen.getAllByRole('region',{name:'Linked records'});await within(panels[0]).findByText(/No linked records/);await userEvent.click(within(panels[0]).getByRole('button',{name:'+ Add'}));await userEvent.click(within(panels[0]).getByRole('menuitem',{name:'Link existing'}));await userEvent.click(await screen.findByRole('checkbox',{name:'Select Surface'}));await userEvent.click(screen.getByRole('button',{name:'Add selected links'}));await within(panels[0]).findByRole('link',{name:'Surface'});await within(panels[1]).findByRole('link',{name:'Application'});});
it('P2-F10 Phase 1 Home still has exactly its original three sections',async()=>{mount(<Home/>);await screen.findByRole('textbox',{name:'Scratchpad content'});expect(screen.getAllByRole('region').map(e=>e.getAttribute('aria-labelledby'))).toEqual(['priority-heading','scratch-heading','recent-heading']);expect(screen.queryByText(/coverage|KPI|severity chart/i)).not.toBeInTheDocument();});
