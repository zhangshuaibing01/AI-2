export const paceStyle=`<style>
.oc .pace{container-type:inline-size}
.oc .pace small,.oc .pace-line{display:block}
.oc .pace a,.oc .pace summary{display:inline-flex;min-height:44px;align-items:center}
.oc .pace .pace-line{display:block;padding:10px 0}
.oc .pace-form{display:grid;grid-template-columns:minmax(180px,2fr) 185px 110px 125px auto;gap:12px;align-items:end;margin:16px 0}
.oc .pace label,.oc .pace-facts div{min-width:0}
.oc .pace-form input,.oc .pace-form select{display:block;width:100%;max-width:100%;min-width:0}
.oc .pace-months{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:4px;margin:12px 0 18px}
.oc a.pace-month{display:flex;flex-direction:column;align-items:center;background:#f4f7fa;color:var(--ink);border-radius:8px;padding:8px 0;font-size:14px}
.oc .pace-month.peak{background:#e4f6ef;color:#08574e}
.oc .pace-month.low{background:#f4effb;color:#62438e}
.oc .pace-month:hover,.oc .pace-month[aria-current]{box-shadow:inset 0 0 0 2px var(--accent)}
.oc .pace-bar{height:60px;width:45%;display:flex;align-items:flex-end;margin-top:6px}
.oc .pace-bar i{width:100%;background:#7794ad;border-radius:4px 4px 1px 1px}
.oc .peak i{background:#138379}.oc .low i{background:#9783b6}
.oc .pace-facts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:12px 0}
.oc .pace-facts>div{background:#f6f8fa;border-radius:10px;padding:14px}
.oc .pace-head{padding:18px;background:#12374b;color:white;border-radius:10px;margin:4px 0 12px}
.oc .pace-head small{color:#b9e5df}.oc .pace-head p{margin:5px 0}
.oc .pace-step{display:grid;grid-template-columns:190px 1fr minmax(76px,140px);gap:14px;align-items:center;border-bottom:1px solid var(--border);padding:13px 0}
.oc .pace-step h3{margin:0 0 5px}.oc .pace-step label{display:flex;align-items:center;gap:8px;justify-self:end;cursor:pointer;min-height:44px}
.oc .pace-step input{width:20px;height:20px;min-height:20px;accent-color:var(--accent)}
.oc .pace form>.row{margin-top:15px}
@container(max-width:930px){
 .oc .pace-form{grid-template-columns:1fr 1fr}.oc .pace-form label:first-child{grid-column:1/-1}
 .oc .pace-months{grid-template-columns:repeat(6,minmax(0,1fr))}
 .oc .pace-step{grid-template-columns:1fr auto}.oc .pace-step>div:nth-child(2){grid-row:2;grid-column:1/-1}
 .oc .pace-step>div:first-child{grid-column:1/-1}
}
@container(max-width:610px){
 .oc .pace-facts,.oc .pace-form{grid-template-columns:minmax(0,1fr)}
 .oc .pace-months{grid-template-columns:repeat(3,minmax(0,1fr))}
 .oc .pace-bar{height:30px}.oc .pace-step{display:block}
}
</style>`
