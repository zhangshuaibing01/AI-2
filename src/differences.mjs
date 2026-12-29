import {comparisonRows} from './market_competition.mjs'
import {answerTitle} from './operating_questions.mjs'

export function differenceAnswer(sections){
 const valid=Array.isArray(sections)?sections.filter(s=>typeof s?.body==='string'):[]
 const row=valid.find(s=>s.title===answerTitle)?.body.split('\n').find(line=>/^\s*06\s*｜\s*产品差异化\s*｜/.test(line))
 return row?.split('｜').slice(2).join('｜').trim()||valid.find(s=>/差异化|产品差异/.test(s.title))?.body.trim()
}

export async function differences({db,owner,a,e,products,report,urlFor,prose}){
 const {available}=await comparisonRows({db,owner,a,products})
 const own=new Set(products.map(p=>p.asin))
 const rows=available.filter(r=>!own.has(r.asin)&&typeof r.current.title==='string'&&r.current.title.trim())
 const answer=differenceAnswer(report.sections)
 const title=a.product_name||''
 const normalize=t=>t.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}.]+/gu,' ').trim()
 const tokens=t=>new Set(normalize(t).split(' ').filter(w=>w.length>1&&!['for','to','of','in','and','with','the','by','on','or','from','an','as','at'].includes(w)))
 const mine=tokens(title),sets=rows.map(r=>tokens(r.current.title))
 const counts=[...mine].map(word=>[word,sets.filter(set=>set.has(word)).length]).sort((a,b)=>a[1]-b[1])
 const chips=list=>list.map(([word,n])=>'<span>'+e(word)+' <b>'+n+'/'+rows.length+'</b></span>').join('')||'暂无'
 const links='<a class="ba-link" href="/workspace?tab=18&amp;item='+encodeURIComponent(a.id)+'">管理竞品</a>'
 return `<style>
 .ba .diff{overflow-wrap:anywhere}.ba .diff .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(260px,100%),1fr));gap:12px}
 .ba .diff .grid>div{padding:16px;background:#f4f8fa;border-radius:12px}
 .ba .diff .grid span{display:inline-block;padding:4px 9px;background:white;border:1px solid #dae6e9;border-radius:8px;margin:4px 5px 0 0}
 .ba .diff b{color:#08766c}.ba .diff details{border-top:1px solid #dde7ec;padding:12px 0}.ba .diff summary{cursor:pointer}
 </style><div class="diff"><section><div class="ba-head"><h2>产品优势与短板</h2><a class="ba-link" href="${urlFor(9)}">分析总览 →</a></div>
 ${answer?prose(answer):'<p class="ba-quiet">暂无差异化结论。可从分析总览发起诊断，核对材质、规格、套装内容和使用场景。</p>'}</section>
 <section><div class="ba-head"><h2>标题差异 · ${rows.length} 个可比竞品</h2>${links}</div>
 <p class="ba-quiet">当前商品与最近采集的竞品标题，独立于历史报告。数字表示含该词的标题数 / 有效竞品标题数。标题未提及的功能仍需核对详情页。</p>
 ${rows.length&&mine.size?`<div class="grid"><div><h3>仅本品标题提及</h3>${chips(counts.filter(x=>!x[1]))}</div><div><h3>双方均提及</h3>${chips(counts.filter(x=>x[1]))}</div></div>`:rows.length?'<p>请先补齐本品标题。</p>':'<p>暂无有效竞品标题。请在竞品库添加同用途商品，并在竞品监控更新资料。</p>'}
 </section><section><div class="ba-head"><h2>逐款核对</h2><a class="ba-link" href="/workspace?tab=23&amp;item=${encodeURIComponent(a.id)}">竞品监控 →</a></div>
 <p><b>本品 · ${e(a.asin)}</b>　${e(title||'标题待补充')}</p>
 ${rows.map((r,i)=>`<details><summary>${e(r.current.brand||'品牌待补充')} · ${e(r.asin)}　<small>${new Date(r.fetched_at*1000+28800000).toISOString().slice(0,10)}</small></summary><p>${e(r.current.title)}</p>${mine.size?'<p>仅对方标题提及　'+e([...sets[i]].filter(w=>!mine.has(w)).join(' · ')||'无')+'</p>':''}</details>`).join('')}</section></div>`
}
