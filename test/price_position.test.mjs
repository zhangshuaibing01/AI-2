import test from 'node:test'
import assert from 'node:assert/strict'
import {pricePosition,listingPrice} from '../src/price_position.mjs'
const a={asin:'A000000001',sku:'sample',marketplace_id:'ATVPDKIKX0DER'}
const offer=(price,type='B2C',currency='USD')=>({price,type,currency})
const listing=offers=>({dataset:'amazon_listing',acquired_at:1700000000,payload_json:{ok:true,asin:a.asin,sku:a.sku,marketplaceId:a.marketplace_id,offers}})
test('price comparison uses only an unambiguous consumer offer on selected SKU',()=>{
 const data=listing([offer(15,'B2B'),offer(20)])
 assert.equal(listingPrice(data,a).price,2000)
 assert.equal(listingPrice(data,{...a,sku:'wrong'}),null)
 for(const offers of [[offer(15,'B2B')],[offer(20),offer(21)],[offer(15,'B2C','EUR')],[offer(0)],[]])assert.equal(listingPrice(listing(offers),a),null)
 assert.equal(listingPrice({dataset:'listing',acquired_at:1,payload_json:offer(18.95)},a).price,1895)
})
test('price chart groups ties, ignores missing prices and exposes every ASIN',async()=>{
 const rows=[5,10,15,20,20,25,35,null,45].map((price,i)=>({asin:'Test'+i,current:{price}}))
 const draw=data=>pricePosition({prepare:()=>({bind:()=>({first:()=>data})})},1,a,rows,20,String)
 const html=await draw(listing([offer(20)]))
 assert.match(html,/并列第 4 \/ 9 位/)
 assert.match(html,/低于本品 3 · 同价 2 · 高于本品 3/)
 assert.match(html,/本品 A000000001、Test3、Test4/)
 assert.doesNotMatch(html,/band-detail|点击柱子|按美元标价|type="radio"/)
 assert.match(html,/Test8/)
 assert.doesNotMatch(html,/Test7|NaN|Infinity/)
 assert.doesNotMatch(await draw(null),/bin home|并列第/)
})

import {priceBands} from '../src/price_position.mjs'
test('price bins use a half-open interval, count ties and preserve unknown ratings',()=>{
 const groups=new Map([[3500,['low']],[4999,['a','b']],[5000,['c']],[6500,['d']]])
 const bars=priceBands([...groups.keys()],groups,new Map([['a',4.5],['b',4.4],['c',4.9]]),{price:4999})
 const mine=bars.find(b=>b.mine)
 assert.deepEqual([mine.low,mine.high,mine.n,mine.rated],[4500,5000,3,1])
 assert.equal(bars.find(b=>b.low===5000).rated,1)
 assert.equal(bars.at(-1).rated,null)
 assert.equal(bars.reduce((sum,b)=>sum+b.n,0),6)
})
