// Display order is independent of the archived V1.0 chapter numbers.
export const questions=[
 ['父子体结构','各子体之间是什么关系，分别承担什么运营角色？',1,27],
 ['市场趋势','市场处于增长、稳定还是萎缩状态？是否存在季节性？',4,12],
 ['市场容量','产品所在市场有多大？各月份的市场需求是多少？',4,12],
 ['市场竞争','竞争是否激烈？竞争格局如何？',5,12],
 ['市场份额','自身在目标市场中占据什么位置？',5,12],
 ['产品差异化','自身相比竞品有哪些优势和劣势？',6,13],
 ['销量表现','销量处于什么水平？增长或下降的原因是什么？',8,11],
 ['流量结构','流量来自哪里？是否过度依赖广告？',9,22],
 ['转化能力','产品能否有效承接流量？与市场相比如何？',11,11],
 ['关键词表现','核心关键词的覆盖率、自然排名及广告排名如何？',10,14],
 ['广告表现','哪些广告活动有效，哪些存在浪费？',12,21],
 ['价格竞争力','当前售价处于市场什么位置？是否具有竞争力？',6,13],
 ['盈利能力','实际利润、利润率及盈亏平衡点如何？',13,15],
 ['评论与口碑','消费者认可什么、不满意什么？',7,13],
 ['Listing质量','图片、标题、卖点、A+等内容是否存在问题？',null,16],
 ['库存健康','是否存在断货、库存积压或库存结构不合理？',14,15],
 ['历史运营表现','过去采取过哪些运营措施，产生了什么效果？',null,10]
]
const num=i=>String(i+1).padStart(2,'0')
export const answerTitle='附表·经营分析17问'
export const questionInstructions=`保留原十五章。另追加「${answerTitle}」，每行三列，格式为两位序号｜维度｜直接回答（关键数据、判断和证据编号或缺口），无表头，全表不超过3900字。按以下顺序逐项回答，合并章节也要分别回答。Listing只评有证据的素材，历史运营只认真实执行记录及其可核实效果，禁止把建议当成已执行。\n${questions.map(([name,q],i)=>num(i)+' '+name+' '+q).join('\n')}`
const styles=`<style>
.ba .qa{padding:0;overflow:hidden;background:white;font-variant-numeric:tabular-nums}
.ba .qa > table{width:100%;table-layout:fixed;border-collapse:collapse;text-align:left;font-size:15px;line-height:1.6}
.ba .qa .index{width:70px}.ba .qa .dimension{width:clamp(130px,16%,210px)}
.ba .qa > table > * > tr > :is(th,td){padding:0 14px;border-bottom:1px solid #e4ebee;vertical-align:top;overflow-wrap:anywhere}
.ba .qa > table > thead th{background:#e9f2f4;color:#254659;padding-block:12px}
.ba .qa > table > tbody > tr > :is(th,td:first-child){padding-block:13px;color:#153952}
.ba .qa tr>:first-child{text-align:center}.ba .qa > table > tbody > tr > td:first-child{color:#47717b;font-weight:600}
.ba .qa tbody tr:hover,.ba .qa tr:has(details[open]){background:#f4faf9}
.ba .qa details{margin:0;border:0;padding:0}.ba .qa summary{display:flex;gap:10px;align-items:center;justify-content:space-between;min-height:50px;padding:12px 0;list-style:none;color:#253f50}
.ba .qa summary::-webkit-details-marker{display:none}.ba .qa summary:after{content:'';width:7px;height:7px;flex:none;border:solid #16796f;border-width:0 2px 2px 0;transform:rotate(45deg);margin:0 6px}
.ba .qa details[open]>summary{color:#07675e;font-weight:600}.ba .qa details[open]>summary:after{transform:rotate(225deg)}
.ba .qa .answer{padding:0 8px 14px 0}.ba .qa .answer small{display:block;margin-bottom:6px}.ba .qa .answer a{display:inline-flex;align-items:center;min-height:44px;font-weight:600}
.ba .qa summary:focus-visible{outline:2px solid #078178;outline-offset:-2px}
@media(max-width:640px){.ba .qa .index{width:42px}.ba .qa .dimension{width:79px}.ba .qa > table > * > tr > :is(th,td){padding-inline:5px}.ba .qa summary{gap:4px}.ba .qa summary:after{margin-right:3px}.ba .qa .answer{padding-right:2px}}
.ba .qa .family-link{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:4px 16px;min-height:44px;color:#086960;font-weight:600}
.ba .qa .family-link span{font-size:14px}
</style>`
export function questionTable({sections=[],map=new Map(),e,prose,urlFor,pages}){
 const valid=Array.isArray(sections)?sections.filter(x=>typeof x?.title==='string'&&typeof x.body==='string'):[]
 const answers=new Map()
 for(const row of (valid.find(s=>s.title===answerTitle)?.body||'').split('\n')){
  const [n,label,...rest]=row.split('｜').map(x=>x.trim())
  if(questions[Number(n)-1]?.[0]===label&&rest.length)answers.set(n,rest.join('｜'))
 }
 const rows=questions.map(([name,question,chapter,tab],i)=>{
  const n=num(i),answer=answers.get(n)
  const own=valid.find(s=>s.title.replace(/^(?:附表[·、： ]*|\d+\s*)/,'').replace(/\s/g,'').toLowerCase()===name.toLowerCase())
  const review=i===16?valid.find(s=>s.title==='附表·执行复盘'):null
  const parts=own?[own]:map.get(String(chapter))||[]
  const content=answer?prose(answer):review?review.body.split('\n').map(line=>prose(line.split('｜').slice(2).join(' · '))).join(''):parts.map(s=>'<small>报告原文 · '+e(s.title)+'</small>'+prose(s.body)).join('')
  const empty=i===14?'暂无 Listing 素材分析，无法判断图片、标题、卖点和 A+ 的质量。':i===16?'本版报告没有执行复盘，尚不能判断措施效果。':'本版报告暂无该项分析。'
  if(i===0)return '<tr><td>01</td><th scope="row">'+name+'</th><td><a class="family-link" href="'+urlFor(tab)+'">'+question+'<span>父子体运营规则 →</span></a></td></tr>'
  const href=urlFor(tab)+(tab===9?'&amp;view=full':'')
  return '<tr><td>'+n+'</td><th scope="row">'+name+'</th><td><details><summary>'+question+'</summary><div class="answer">'+(content||'<p>'+empty+'</p>')+'<a href="'+href+'">'+(tab===9?'完整报告':pages[tab].title)+' →</a></div></details></td></tr>'
 }).join('')
 return styles+'<section class="qa" data-block="W04"><table aria-label="产品经营分析 17 个维度"><colgroup><col class="index"><col class="dimension"><col></colgroup><thead><tr><th scope="col">序号</th><th scope="col">分析维度</th><th scope="col">需要回答的问题</th></tr></thead><tbody>'+rows+'</tbody></table></section>'
}
