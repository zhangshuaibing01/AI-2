export const calendarStyle=`<style>
.oc{--border:#dde6eb;--tint:#e5f5f1;--deep:#09625c;overflow-wrap:anywhere}
.oc h1,.oc h2{margin:0}
.oc header{margin-bottom:14px}
.oc .scope,.oc .switch{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.oc .scope{margin-bottom:18px}
.oc select,.oc input,.oc textarea{font-size:16px;width:100%;min-width:0;max-width:100%;min-height:44px}
.oc .scope select{width:auto;max-width:48%;text-overflow:ellipsis}
.oc .totals{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-bottom:18px}
.oc .totals a{display:flex;align-items:center;flex-wrap:wrap;justify-content:space-between;gap:4px;padding:14px 18px;background:white;border:1px solid var(--border);border-radius:12px;color:var(--muted)}
.oc .totals a:hover,.oc .totals a[aria-current]{border-color:var(--accent);background:#f3fcfa;color:var(--deep)}
.oc .totals a[aria-current] b{color:var(--deep)}
.oc .alert,.oc .late b{color:#a43831}
.oc .layout{display:grid;grid-template-columns:minmax(0,1fr) minmax(300px,29%);gap:16px;align-items:start}
.oc .board{padding:0;overflow:hidden}
.oc .tools,.oc .foot{padding:13px 16px}
.oc .switch{gap:4px}
.oc .switch h2{padding:0 6px}
.oc .switch a,.oc .add{display:inline-flex;align-items:center;justify-content:center;min-width:44px;min-height:44px;border:1px solid var(--border);color:var(--ink);border-radius:8px;padding:0 10px}
.oc .switch a[aria-label]{font-size:24px}
.oc .switch a:hover,.oc .add:hover,.oc .switch a[aria-current]{background:var(--tint);color:var(--deep)}
.oc .days{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));background:var(--border);gap:1px;border-block:1px solid var(--border)}
.oc .days small{padding:8px;background:#f6f9fb;text-align:center}
.oc .cell{position:relative;min-height:104px;background:white;color:var(--ink);padding:6px;outline-offset:-3px}
.oc .outside{background:#f7f9fb;color:var(--muted)}
.oc .cell[aria-current],.oc .cell:hover{box-shadow:inset 0 0 0 2px var(--accent);background:#f1fbf9}
.oc .num{display:inline-grid;place-items:center;min-width:28px;height:28px;font-weight:600}
.oc .today .num{border-radius:50%;background:var(--accent);color:white}
.oc .count{float:right;color:var(--deep);font-size:13px;line-height:28px}
.oc .pin,.oc .more{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:13px;margin-top:3px;border-radius:4px;padding:1px 5px;background:#eaf1fc;color:#274f8e}
.oc .review,.oc .goal{color:#694294;background:#f3edfb}
.oc .prep{color:#845008;background:#fff1d9}
.oc .calendar{color:var(--deep);background:var(--tint)}
.oc .closed,.oc .more{color:var(--muted);background:#f5f7f9}
.oc #agenda{padding:18px;max-height:83vh;overflow:auto}
.oc .entry{border-top:1px solid var(--border);margin-top:14px;padding-top:14px}
.oc .entry small{display:block}
.oc .entry .row{gap:4px;font-size:13px}
.oc .entry h3{font-size:16px;margin:6px 0}
.oc .entry p{white-space:pre-wrap;margin:6px 0}
.oc .entry details{padding:0;border:0}
.oc .entry summary,.oc .entry a{font-size:15px;line-height:44px}
.oc .underway{margin-top:12px}.oc .underway a{display:block;padding:10px 0}.oc .empty{padding:30px 0;color:var(--muted);text-align:center}
.oc .add{width:100%;color:var(--deep);margin-top:14px;background:#f5fbfa}
.oc .editor{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;max-width:740px}
.oc .wide,.oc .entry label{grid-column:1/-1}
.oc label{display:grid;gap:4px;min-width:0}
.oc button,.oc .btn{min-height:44px}
@media(max-width:1220px){
 .oc .layout{display:block}.oc #agenda{max-height:none}.oc .totals a{padding:12px}
}
@media(max-width:700px){
 .oc .scope select:first-of-type{width:100%;max-width:100%}
 .oc .totals{grid-template-columns:1fr 1fr;gap:8px}.oc .totals a{padding:8px 10px;font-size:13px}
 .oc .totals b{font-size:21px}.oc .tools{padding:10px;gap:8px}
 .oc .switch h2{font-size:16px}.oc .cell{padding:3px 0;min-height:56px;text-align:center}
 .oc .count{float:none;display:block;border-radius:6px;margin:1px auto;width:85%;line-height:18px;background:var(--tint)}
 .oc .days small{padding:6px 0}.oc .pin,.oc .more{display:none}
 .oc .editor label{grid-column:1/-1}.oc .foot{padding:10px}.oc .foot small{font-size:13px}
}
</style>`
