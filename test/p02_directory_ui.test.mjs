import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const source=readFileSync(new URL("../src/worker.mjs",import.meta.url),"utf8");
const part=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
const helpers=source.match(/^const escapeText = .*$/m)[0]+"\n"+source.match(/^const productRef = .*$/m)[0]+"\n"+part("const productDisplayTitle = ","const parseProductTags = ");
const render=new Function("products","selected","scope","selectedStore","url","view","marks",helpers+"\nconst selectedRef=selected?productRef(selected):'';\n"+part("  const directoryQuery = ","\n  let sections = ")+"\nreturn directory;");
const products=Array.from({length:15},(_,i)=>({storeId:"7",storeName:"示例美国店-US",parentAsin:"B0PARENT01",asin:"B0CHILD"+String(i).padStart(3,"0"),sku:"SKU-"+i,fnsku:"FNSKU-"+i,title:i===0?"18头钩针粉色套装长名称":i===1?"18头钩针黄色":"钩针产品 "+i,tags:i===1?["测试款","重点广告"]:[]}));
products[0].sku="SKU-UNIQUE";
const scope={customer:{name:"示例客户"},productsIncomplete:false};
const marks=new Map([["7|B0CHILD001|SKU-1",{}]]);
function html(query=""){return render(products,products[0],scope,null,new URL("https://ai2.example/products/overview"+query),{active:["overview"]},marks)}
test("compact directory preserves product identities, current selection and filter controls",()=>{
 const h=html();
 assert.match(h,/class="product-side directory-compact"/);
 assert.equal((h.match(/class="product-item directory-row/g)||[]).length,15);
 assert.equal((h.match(/aria-current="page"/g)||[]).length,1);
 assert.match(h,/父 ASIN B0PARENT01<\/strong>/);
 assert.match(h,/class="directory-group-count">15/);
 assert.match(h,/SKU SKU-UNIQUE\nFNSKU FNSKU-0/);
 assert.match(h,/name="sku" value="SKU-UNIQUE"/);
 assert.match(h,/name="tag"/);
 assert.match(h,/class="directory-focus"/);
 assert.match(h,/\+2标签/);
 assert.match(h,/aria-controls="product-directory"/);
 assert.match(h,/父子关系以来源 Parent ASIN 为依据/);
});
test("search by SKU and FNSKU, tag filter and parent grouping keep authorized results",()=>{
 assert.equal((html("?q=SKU-UNIQUE").match(/class="directory-row-name"/g)||[]).length,1);
 assert.equal((html("?q=FNSKU-14").match(/class="directory-row-name"/g)||[]).length,1);
 assert.equal((html("?tag="+encodeURIComponent("测试款")).match(/class="directory-row-name"/g)||[]).length,1);
 assert.equal((html("?q=B0PARENT01").match(/class="directory-row-name"/g)||[]).length,15);
 assert.match(html("?q=not-found"),/未找到匹配搜索或标签筛选的产品/);
});
