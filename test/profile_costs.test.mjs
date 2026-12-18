import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {loadArchiveCosts,parseProfileCost,renderArchiveCostPanel,renderArchiveCostSummary,profileCostValue} from '../src/profile_costs.mjs';
import {handleP06Action} from '../src/price_actions.mjs';
const setup=()=>{
 const raw=new DatabaseSync(':memory:');
 raw.exec(readFileSync(new URL('../migrations/0001_admin.sql',import.meta.url),'utf8'));
 raw.exec('INSERT INTO admin(id) VALUES(1)');
 raw.exec(readFileSync(new URL('../migrations/0015_p06_price_profit.sql',import.meta.url),'utf8'));
 const db={prepare(sql){return{bind(...args){const s=raw.prepare(sql);return {all(){return {results:s.all(...args)}},run(){return {meta:s.run(...args)}},first(){return s.get(...args)}}}}}};
 return {raw,db};
};
const scope={connectionName:'MCP-A',customerId:'customer-1',storeId:'7',marketplaceId:'ATVPDKIKX0DER',asin:'B000CHILD1',sku:'SKU-1'};
const product={storeId:'7',asin:scope.asin,sku:scope.sku,parentAsin:'B000PARENT',title:'Child 1'};
const same={...product,sku:'SKU-2'};const sibling={...product,asin:'B000CHILD2',sku:'SKU-3'};const parent={...product,asin:product.parentAsin,sku:'PARENT'};
const today=new Date().toISOString().slice(0,10);
const fields={action:'cost_save',cost_detail_v1:'1',activate:'1',effective_date:today,cogs_unit:'4',fulfillment_fee:'3',referral_fee_pct:'15',other_unit_cost:'2.4',fixed_cost:'0',head_freight:'1.2',customs_duty:'0.3',packaging:'0.1',fulfillment_method:'FBA',cost_source:'采购单与物流账单',cost_evidence:'账单 A',reason:'初次核实'};
const form=(overrides={})=>new URLSearchParams({...fields,...overrides});
const opts={product,href:p=>`/products/overview?sku=${encodeURIComponent(p.sku)}`,action:'/products/price-profit',returnPath:'/products/overview',priceHref:'/products/price-profit'};
test('validated detailed cost preserves unknown breakdown and forbids missing activation, invalid rates and double counting',()=>{
 let x=parseProfileCost(form());assert.ok(x.ok);assert.equal(x.values.referral_fee_rate,.15);assert.equal(x.values.other_unit_cost,2.4);assert.equal(JSON.parse(x.values.components_json).detail.storage,null);
 for(const overrides of [{cogs_unit:''},{referral_fee_pct:'101'},{head_freight:'3'},{head_freight:'-1'},{cost_source:''}])assert.equal(parseProfileCost(form(overrides)).ok,false);
 const x2=parseProfileCost(form({activate:'',cogs_unit:''}));assert.ok(x2.ok);assert.ok(JSON.parse(x2.values.components_json).missing.includes('cogs_unit'));
});
test('W05 and P06 share exact SKU versions; parent only lists authorized children; source and escaped details visible',async()=>{
 const {raw,db}=setup();
 const saved=await handleP06Action({db,owner:1,scope,product,form:form()});assert.equal(saved.params.saved,'cost_activated');
 const draft=await handleP06Action({db,owner:1,scope,product,form:form({activate:'',cogs_unit:'',reason:'draft'})});assert.equal(draft.params.saved,'cost_draft_saved');
 const invalid=await handleP06Action({db,owner:1,scope,product,form:form({head_freight:'99'})});assert.match(invalid.params.error,/不能超过/);
 const other=await handleP06Action({db,owner:1,scope:{...scope,connectionName:'MCP-OTHER'},product,form:form({cogs_unit:'987'})});assert.equal(other.params.saved,'cost_activated');
 const second=await handleP06Action({db,owner:1,scope:{...scope,sku:same.sku},product:same,form:form({cogs_unit:'8',cost_source:'<unsafe>'})});assert.equal(second.params.saved,'cost_activated');
 const bundle=await loadArchiveCosts(db,1,scope,product,[product,same,sibling]);assert.equal(bundle.groups.length,2);assert.equal(bundle.groups[0].active.cogs_unit,4);assert.equal(bundle.groups[1].active.cogs_unit,8);assert.equal(bundle.groups[0].versions.length,2);assert.equal(profileCostValue(bundle.groups[0].versions.find(v=>v.status==='draft'),'cogs_unit'),null);
 let html=renderArchiveCostPanel({...opts,bundle});for(const marker of ['头程国际物流','USD 1.20','USD 0.30','15%','采购单与物流账单','账单 A','草稿','当前生效','成本版本记录','SKU-2'])assert.ok(html.includes(marker),marker);assert.ok(!html.includes('987'));assert.match(renderArchiveCostSummary({...opts,bundle}),/USD 4.00/);
 const otherBundle=await loadArchiveCosts(db,1,{...scope,sku:same.sku},same,[product,same]);html=renderArchiveCostPanel({...opts,product:same,bundle:otherBundle});assert.match(html,/&lt;unsafe&gt;/);assert.ok(!html.includes('<unsafe>'));
 const parentBundle=await loadArchiveCosts(db,1,{...scope,asin:parent.asin,sku:parent.sku},parent,[product,same,sibling,{...sibling,storeId:'other'}]);assert.equal(parentBundle.groups.length,3);html=renderArchiveCostPanel({...opts,product:parent,bundle:parentBundle});assert.match(html,/子体 SKU 成本档案/);assert.doesNotMatch(html,/name="action" value="cost_save"/);
 const empty=await loadArchiveCosts(db,1,{...scope,customerId:'other'},product,[product]);assert.match(renderArchiveCostSummary({...opts,bundle:empty}),/待录入/);assert.doesNotMatch(renderArchiveCostSummary({...opts,bundle:empty}),/USD 0.00/);
 raw.close();
});

test('every build module is included in production Worker upload',()=>{
 const list=name=>readFileSync(new URL('../scripts/'+name,import.meta.url),'utf8').match(/const modules = \[([\s\S]*?)\];/)[1].match(/"[^"\n]+\.mjs"/g).sort();
 assert.deepEqual(list('build.mjs'),list('deploy.mjs'));
});
