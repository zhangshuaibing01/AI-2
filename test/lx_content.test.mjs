import test from 'node:test'
import assert from 'node:assert/strict'
import {inspectContent,readContent} from '../src/lx_content.mjs'
const a={asin:'B123456789',sid:'3',msku:'foo'}
test('store scoped listing and reviewer-free sample',()=>{
 const x={asin:a.asin,sid:'3',author:'author-name',buyer_email:'foo@bar.net',last_content:'hello foo@bar.net',star:4}
 const r=inspectContent('customer_review_detail_list',{list:[x,{...x,sid:'4'},{...x,asin:'B000000000'}]},a)
 assert.equal(r.items.length,1)
 assert.equal(r.items[0].body,'hello [隐去邮箱]')
 assert.ok(!JSON.stringify(r).includes('author-name'))
 const c=inspectContent('erp_listing',[{...x,msku:'bar',item_name:'wrong'}],a)
 assert.equal(c.items.length,0)
})
test('empty list, failed lookup and A+ status are separate',async()=>{
 const rows=await readContent(async t=>{if(t==='erp_listing')throw Error('error');return t==='sales_aplus_content_list'?{list:[{storeId:3,status:'Published'}]}:{list:[]}},async()=>{},a,'lx_content')
 assert.equal(rows.length,4)
 assert.ok(rows[0].failed)
 assert.equal(rows[1].items[0].content,undefined)
 assert.equal(rows[2].returned,0)
})
