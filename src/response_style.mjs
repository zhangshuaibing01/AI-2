export const responseStyle=`
.respond{--line:#dbe5eb;--teal:#08736c;--muted:#506776;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
.respond *{min-width:0}
.respond :is(h1,h2,p,form,section,details){margin:0}
.respond :is(.rm-head,.rm-line,.rm-select,.rm-filter,.rm-links,.rm-record,.rm-foot){display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.respond :is(.rm-head,.rm-line,.rm-record){justify-content:space-between}
.respond .rm-head{align-items:flex-end;margin:0 0 12px}
.respond .rm-head h1{font-size:26px;margin:4px 0}
.respond .rm-head small,.respond h2 span{color:var(--teal);font-weight:700}
.respond p{color:#344f61;white-space:pre-wrap;margin:6px 0}
.respond small{display:block;color:var(--muted);font-size:13px;line-height:1.6}
.respond label{display:grid;gap:5px;color:var(--muted)}
.respond :is(input,textarea,select,button){font:inherit;font-size:16px;min-height:44px;padding:8px 12px;border:1px solid #c0d2d9;border-radius:8px;max-width:100%;background:white;color:#163449;width:100%}
.respond button{color:white;background:var(--teal);border:0;width:auto;padding:8px 18px;cursor:pointer}
.respond button:hover{background:#075a54}
.respond .rm-select{align-items:flex-end;flex:1 1 330px;max-width:480px}
.respond .rm-select label{flex:1}
.respond .rm-links{gap:8px;margin-bottom:16px}
.respond a,.respond summary{display:inline-flex;align-items:center;min-height:44px;font-weight:600;color:var(--teal)}
.respond .rm-links a{border:1px solid var(--line);border-radius:8px;background:white;padding:6px 14px}
.respond .rm-links a:last-child{background:#dff4f0;border-color:#c8e7e1}
.respond section{padding:clamp(14px,2vw,24px);border:1px solid var(--line);border-radius:14px;background:white;margin-bottom:14px;box-shadow:0 2px 4px #203c5010}
.respond h2{display:flex;align-items:center;gap:10px;font-size:18px}
.respond h2 span{font-size:13px;letter-spacing:1px;background:#e6f5f3;border-radius:6px;padding:3px 7px}
.respond section>.rm-line:first-child{margin-bottom:12px}
.respond .rm-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.respond .rm-tile{border-radius:10px;background:#f0f6f8;padding:16px}
.respond .rm-tile:first-child{background:#e6f6f2}
.respond .rm-tile strong{font-size:21px;line-height:1.5;margin:8px 0;flex:1}
.respond .rm-tile svg{width:34%;color:var(--teal)}
.respond .rm-foot{gap:8px 20px;margin-top:14px}
.respond .rm-filter{gap:6px;max-width:100%;flex:1 1 220px;justify-content:flex-end}
.respond .rm-filter input{flex:1;max-width:270px}
.respond .rm-filter button{color:var(--teal);background:#e8f5f2}
.respond details{border:0;padding:0;background:none}
.respond summary{cursor:pointer;width:100%;list-style:none;gap:8px;text-align:left}
.respond summary::-webkit-details-marker{display:none}
.respond summary:after{content:'⌄';margin-left:auto;font-size:18px}
.respond details[open]>summary:after{transform:rotate(180deg)}
.respond .rm-table{margin-bottom:10px}
.respond .rm-columns,.respond .rm-table summary{display:grid;grid-template-columns:1.2fr 1fr 1fr .75fr 18px;gap:14px;padding:12px;color:#1c3849;font-weight:400}
.respond .rm-columns{background:#f1f6f8;font-size:13px;color:var(--muted);border-radius:7px}
.respond .rm-table summary:hover{background:#f2fbfa}
.respond .rm-alert{color:#97520b}
.respond .rm-history{display:flex;flex-wrap:wrap;gap:12px;padding:12px;background:#f4f8fa;font-size:14px}
.respond :is(.rm-table details,.rm-record,.rm-sources div){border-bottom:1px solid #e2ebee}
.respond :is(.rm-tag,.rm-task){background:#f1f8f7;padding:14px;border-radius:10px}
.respond .rm-sub{margin:22px 0 6px}
.respond .rm-prompt{margin:0 0 12px}
.respond textarea{resize:vertical}
.respond .rm-task{display:grid;gap:12px}
.respond .rm-task button{justify-self:start}
.respond .rm-record{padding:14px 0}
.respond .rm-record>div{flex:1 1 240px}
@media(max-width:1100px){.respond .rm-tile svg{width:100%;height:34px}}
@media(max-width:740px){
 .respond .rm-grid{grid-template-columns:1fr;gap:8px}
 .respond .rm-grid section{margin-bottom:6px}
 .respond .rm-tile svg{width:36%}
 .respond .rm-columns{display:none}
 .respond .rm-table summary{grid-template-columns:1fr 1fr;gap:8px;padding:12px 0}
 .respond .rm-table summary div:first-child{grid-column:1/-1}
 .respond .rm-table summary div:nth-child(2):before{content:'最近记录';display:block;color:var(--muted);font-size:13px}
 .respond .rm-table summary div:nth-child(3):before{content:'上次可比记录';display:block;color:var(--muted);font-size:13px}
 .respond .rm-links a{padding:6px 10px}
 .respond .rm-filter input{max-width:none}
 .respond .rm-task{padding:8px}
 .respond .rm-task label{grid-template-columns:minmax(0,1fr)}
 .respond .rm-head h1{font-size:23px}
}
`
