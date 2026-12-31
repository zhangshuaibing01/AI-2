export const annualStyle=`
.ap{overflow-wrap:anywhere;--border:#dce6eb}
.ap h1,.ap h2{margin:0}
.ap header{padding-bottom:15px;border-bottom:1px solid var(--border)}
.ap form,.ap-actions,.ap-switch{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.ap form:not(.ap-picker){display:block}
.ap input,.ap select{font-size:16px;min-width:0;min-height:44px}
.ap button,.ap a,.ap-switch span{display:inline-flex;align-items:center;justify-content:center;min-height:44px;font-weight:550}
.ap a:not(.btn):hover{text-decoration:underline}
.ap-picker{max-width:100%;min-width:0}
.ap-picker input{width:98px}
.ap-picker select{width:clamp(140px,22vw,340px);flex:1}
.ap-picker button{background:#e2edee;color:#14555a}
.ap-title,.ap-cards,.ap-note{margin-bottom:16px}
.ap-actions{gap:18px}
.ap-cards{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
.ap-cards>div{background:white;border:1px solid var(--border);border-radius:12px;padding:16px}
.ap-cards>div:first-child{background:#11344b;border-color:#11344b;color:white}
.ap-cards>div:first-child b{color:white}
.ap-cards>div:first-child small{color:#c1d6e0}
.ap-cards>div:first-child strong{color:#8ce6d3}
.ap-cards strong{font-size:16px;color:var(--accent)}
.ap-cards b{font-size:clamp(20px,1.65vw,27px);margin:8px 0}
.ap small{display:block}
.ap span small,.ap thead small{display:inline}
.ap-track{height:6px;border-radius:5px;background:#e7eef1;margin:10px 0 13px;overflow:hidden}
.ap-track i{height:100%;display:block;background:#12847b}
.ap-cards>div:first-child .ap-track{background:#34566b}
.ap-cards>div:first-child i{background:#70dcc6}
.ap-note{background:#e0f2ee;color:#145354;border-radius:8px;padding:6px 16px;line-height:32px}
.ap p{color:var(--muted);margin:10px 0 16px}
.ap-switch{background:#eef3f6;border-radius:9px;padding:3px;gap:2px}
.ap-switch a,.ap-switch span{color:#425d70;padding:0 18px}
.ap-switch .chosen,.ap-switch span{background:white;color:#076860;border-radius:7px;box-shadow:0 1px 4px #132f421a}
.ap-table{overflow:auto}
.ap table{border-collapse:collapse;width:100%;text-align:right}
.ap th,.ap td{padding:12px;border-bottom:1px solid #e3eaed}
.ap thead th{background:#f2f6f9;font-weight:600}
.ap tbody th,.ap thead th:first-child{text-align:left}
.ap tbody small{font-weight:400}
.ap td>span:first-child{font-weight:650;font-size:16px}
.ap-rate{display:inline-block;color:#395870;font-size:13px}
.ap .good{color:#076960;font-weight:600}
.ap .loss{color:var(--danger)}
.ap-now{background:#effaf7}
.ap em{display:inline-block;color:#086a60;font:500 13px var(--font)}
.ap tbody tr:hover{background:#f2f8fa}
.ap-inputs,.ap-entry{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin:14px 0 20px}
.ap-entry{align-items:center;border-top:1px solid var(--border);padding-top:12px}
.ap-hint{grid-column:1/-1}
.ap label input[type=number]{display:block;width:100%;margin-top:5px}
.ap-reset{display:flex;align-items:center;gap:8px;margin-bottom:10px}
.ap-foot{background:transparent;padding:12px 0;border:none}
.ap-foot p{margin:6px 0;font-size:14px}
@media(max-width:1150px){.ap-cards,.ap-inputs{grid-template-columns:repeat(2,minmax(0,1fr))}.ap th,.ap td{padding:10px 6px}}
@media(max-width:700px){
 .ap-picker{width:100%;gap:6px}.ap-picker input{width:88px}.ap-picker button{padding:8px 10px}
 .ap-entry{grid-template-columns:1fr 1fr}
 .ap-table table,.ap-table tbody{display:block}
 .ap-table thead{position:absolute;clip-path:inset(100%);width:1px;height:1px;overflow:hidden}
 .ap-table tr{display:grid;grid-template-columns:1fr 1fr;padding:10px 0;border-top:1px solid var(--border)}
 .ap-table td,.ap-table th{border:none;min-width:0;text-align:left;padding:6px}
 .ap-table tbody th,.ap-detail{display:flex;gap:8px;align-items:center;flex-wrap:wrap;grid-column:1/-1}
 .ap-detail{justify-content:space-between}
 .ap-table td[data-name]::before{content:attr(data-name);display:block;font-size:13px;color:var(--muted)}
 .ap-cards{gap:8px}.ap-cards>div{padding:11px}.ap-cards .row{gap:4px}
 .ap-switch a,.ap-switch span{padding:0 10px}
}
@media(max-width:380px){.ap-inputs,.ap-entry,.ap-cards{grid-template-columns:1fr}.ap-list{padding:12px}}
.ap-product{display:flex;align-items:center;gap:6px 20px;flex-wrap:wrap;margin:12px 0 0;padding:10px 14px;background:#e3f3f6;color:#114c5d;border-radius:8px}
.ap-product strong{min-width:0;max-width:100%;flex:1 1 260px;white-space:nowrap;text-overflow:ellipsis;overflow:hidden;font-size:16px}
.ap-product span{font-size:14px}
.ap-scroll{position:relative;contain:inline-size;max-width:100%;width:100%;overflow:auto;overscroll-behavior-inline:contain;scroll-padding-inline-start:154px;margin-top:14px;border:1px solid #d2dfe7;border-radius:9px}
.ap .ap-sheet{border-collapse:separate;border-spacing:0;white-space:nowrap;line-height:1.45;text-align:center}
.ap .ap-sheet :is(td,th){background:var(--paper,white);padding:10px 6px;min-width:59px;border:0;border-right:1px solid #d9e4eb;border-bottom:1px solid #d9e4eb}
.ap .ap-sheet th:first-child{position:sticky;left:0;z-index:1;padding-left:12px;box-shadow:2px 0 3px #14415b0c;text-align:left}
.ap .ap-sheet th:last-child,.ap .ap-sheet td:last-child{border-right:0}
.ap .ap-sheet tbody tr:last-child>*{border-bottom:0}
.ap .ap-sheet thead th{background:#183b50;color:white;padding-block:0;height:46px}
.ap .ap-sheet thead a{color:white;min-width:44px}
.ap .ap-sheet thead .ap-this{background:#08766e}
.ap .ap-sheet tbody .ap-this{box-shadow:inset 2px 0 #8ac7bc,inset -2px 0 #8ac7bc}
.ap-baseline{--paper:#fcedf0;color:#75414f}
.ap-goal{--paper:#e9effb;color:#243f6b}
.ap-real{--paper:#dcf4f1;color:#134f52}
.ap-margin{--paper:#f3f7fd}
.ap-ratio{--paper:#f5f8fb}
.ap .ap-sheet tbody .ap-sum{font-weight:700;border-left:1px solid #b6ccd7;padding-inline:12px}
.ap .ap-sheet tbody .ap-ref{background:#f5f6f8;color:#526778}
.ap .ap-sheet tbody tr:hover>*{background:#fff7df}
.ap .ap-sheet td.ap-partial::after,.ap .ap-sheet td.ap-manual::after{display:inline-block;content:"";vertical-align:top;margin:2px 0 0 2px;width:5px;height:5px;border-radius:50%;background:#b66505}
.ap .ap-sheet td.ap-manual::after{background:#3263ba}
.ap .ap-sheet td:has(input){padding:4px}
.ap .ap-sheet input{width:110px;max-width:none;text-align:right;padding:5px}
.ap .ap-sheet input::placeholder{color:#617580}
.ap-legend{padding:12px 0}
.ap-list details{padding-bottom:0}
.ap-list summary{min-height:44px;line-height:44px}
.ap .ap-sheet label{display:block;position:relative}
.ap-sr{position:absolute;top:0;left:0;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
@media(max-width:700px){
 .ap .ap-sheet th:first-child{min-width:105px;max-width:117px;white-space:normal;padding-left:8px}
 .ap-scroll{scroll-padding-inline-start:118px}
 .ap-product strong{flex-basis:100%}
}

.ap-filters{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(210px,100%),1fr));gap:12px;padding:14px}
.ap-filters details{position:relative;padding:0;min-width:0;border:0}
.ap-filters summary{border:1px solid #cfdee5;border-radius:8px;padding:8px 30px 8px 12px;list-style:none;position:relative}
.ap-filters summary:after{content:'⌄';position:absolute;right:12px;top:14px}
.ap-filters summary span{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ap-filters details[open] summary{border-color:var(--accent)}
.ap-filters details div{position:absolute;top:100%;left:0;right:0;max-height:40vh;overflow:auto;z-index:5;background:white;border:1px solid #cedbe3;border-radius:8px;box-shadow:0 8px 24px #163e5426}
.ap-filters details a{display:flex;justify-content:flex-start;padding:6px 12px}
.ap-filters a:hover,.ap-filters .chosen{background:#e4f6f3}
.ap-entrypoint{border-left:4px solid var(--accent)}
.ap-factgrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(190px,100%),1fr));gap:10px;margin:14px 0}
.ap-factgrid>div{background:#f1f6f9;padding:14px;border-radius:10px}
.ap-factgrid>div:first-child{background:#e3f6f1}
.ap-season{display:grid;grid-template-columns:repeat(12,minmax(54px,1fr));overflow:auto;gap:4px;padding:10px 0;text-align:center}
.ap-season>div>div{height:94px;display:flex;align-items:end;justify-content:center;margin:6px 0;background:linear-gradient(transparent 49%,#edf2f6 50%,transparent 51%)}
.ap-season i{background:#13847a;width:54%;max-width:44px;border-radius:4px 4px 0 0}
.ap-facts summary{font-weight:600;line-height:2;min-height:44px}
`
