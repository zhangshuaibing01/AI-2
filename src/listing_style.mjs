export const listingStyles=`
.lm{overflow-wrap:anywhere}
.lm [hidden]{display:none!important}
.lm :is(strong,h3){font-size:inherit}
.lm h1,.lm h2,.lm h3{margin:0}
.lm :is(form,details){margin:0;padding:0;min-width:0;max-width:100%}
.lm :is(input,select,textarea){font-size:16px;max-width:100%;min-width:0}
.lm :is(button,summary,input,select,.lm-btn){min-height:44px}
.lm summary{padding:10px 0;font-weight:600}
.lm summary:hover,.lm a:hover{text-decoration:underline}
.lm :is(details,section,.lm-card){scroll-margin:16px}
.lm .lm-flex,.lm .lm-line,.lm .lm-filter,.lm .lm-tools,.lm .lm-context{display:flex;align-items:center;gap:10px;flex-wrap:wrap;min-width:0}
.lm .lm-line,.lm .lm-context{justify-content:space-between}
.lm :is(.lm-flex,.lm-line,.lm-context,.lm-two,.lm-tools,.lm-triple)>*{min-width:0}
.lm .lm-line{margin-bottom:12px}
.lm .lm-top{margin-bottom:18px}
.lm .lm-pick{max-width:min(100%,490px)}
.lm .lm-pick select{width:100%;text-overflow:ellipsis}
.lm .lm-context{background:#13354a;border-radius:12px;padding:14px 22px 4px;color:#fff;margin-bottom:16px}
.lm .lm-context strong{font-size:17px}
.lm .lm-context .lm-meta{margin:2px 0 0;color:#d4e7ef}
.lm .lm-context a,.lm .lm-context summary{color:#a1efe0}
.lm .lm-context a{padding:10px 5px}
.lm .lm-context details{width:100%;border-color:#385467}
.lm .lm-context .lm-dim{color:#d4e7ef;margin-top:4px}
.lm .lm-meta,.lm .lm-dim{font-size:14px;color:var(--muted)}
.lm .lm-meta{margin-bottom:8px}
.lm .lm-sub{display:inline-flex;align-items:center;justify-content:center;font-size:15px;border:1px solid #aacaCA;border-radius:7px;color:var(--hover);background:white;padding:8px 14px}
.lm .lm-sub:hover,.lm .lm-filter button:hover{background:#e5f5f2}
.lm .lm-filter{margin-top:12px;gap:6px}
.lm .lm-filter button{color:#365665;background:#f2f6f8;padding:8px 12px}
.lm .lm-filter [aria-pressed=true]{background:var(--accent);color:white}
.lm .lm-card{border:1px solid #d6e2e8;border-radius:10px;padding:16px 18px 2px;margin-top:16px}
.lm .lm-card h3,.lm .lm-blank h3{font-size:17px}
.lm .lm-status,.lm .lm-kind,.lm [data-n]{font-weight:600;font-size:13px;border-radius:5px;display:inline-block;padding:3px 8px;color:#415b6a;background:#eff4f7}
.lm .lm-P0{color:#a02724;background:#ffedeb}
.lm .lm-P1,.lm .lm-k试,.lm .lm-alert{color:#825413;background:#fff4de}
.lm .lm-P2,.lm .lm-k研{color:#244f91;background:#eaf2ff}
.lm .lm-k明,.lm .lm-saved{color:#096458;background:#e2f6f1}
.lm .lm-alert,.lm .lm-saved{border-radius:8px;padding:10px 14px;margin:10px 0}
.lm .lm-triple,.lm .lm-two,.lm .lm-groups{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.lm .lm-triple{grid-template-columns:1fr 1fr 1.2fr;margin-bottom:12px}
.lm .lm-triple>div{padding:12px 14px;border-radius:8px;background:#f5f8fb;white-space:pre-wrap}
.lm .lm-triple span{display:block;font-weight:650;margin-bottom:4px;color:#3a5669;font-size:14px}
.lm .lm-triple>div:last-child{background:#ecf8f4;color:#0d4742}
.lm .lm-triple>div:last-child span{color:#086558}
.lm .lm-evidence,.lm .lm-check{margin:6px 0;white-space:pre-wrap}
.lm .lm-evidence{color:#415965;font-size:14px}
.lm .lm-card details{margin-top:12px}
.lm .lm-card form,.lm .lm-actions form{margin:8px 0 16px}
.lm .lm-log{padding:12px 0;white-space:pre-wrap;border-top:1px solid #e4ebef}
.lm .lm-log p{margin:4px 0}
.lm .lm-legacy,.lm .lm-blank{background:#f5f9fb;border-radius:9px;padding:16px;margin-top:8px}
.lm .lm-legacy>div:last-child{white-space:pre-wrap}
.lm .lm-blank p,.lm .lm-actions p{margin:6px 0 14px}
.lm .lm-actions{padding-block:6px}
.lm .lm-actions>details:first-child{border:0}
.lm .lm-actions .lm-two{gap:22px;margin:10px 0}
.lm .lm-actions textarea{min-height:114px}
.lm .lm-sources{padding:12px 0}
.lm details.lm-sources{margin-top:14px;padding-bottom:0}
.lm .lm-sources a{display:inline-block;min-height:36px;padding:6px 0;color:#076861;text-decoration:underline;text-underline-offset:3px}
.lm .lm-tools input,.lm .lm-tools .guide-control:first-child{flex:1 1 230px}
.lm .lm-tools .guide-control{max-width:100%}
.lm .lm-tools{margin:14px 0 8px}
.lm [data-group]{border:1px solid #dde7ec;border-radius:9px;padding:2px 14px}
.lm [data-group][open]{grid-column:1/-1}
.lm [data-group] summary{display:grid;grid-template-columns:auto auto 1fr auto;align-items:center;gap:10px;list-style:none;color:#193f52}
.lm [data-group] summary::-webkit-details-marker{display:none}
.lm [data-group] summary:before{content:'+';color:var(--accent);font-size:20px}
.lm [data-group][open]>summary:before,.lm [data-rule][open]>summary:before{content:'−'}
.lm .lm-index{font-size:13px;color:#146a62;font-weight:600}
.lm .lm-rule{padding:12px 18px 4px;border-radius:9px;background:#f5f9fb;margin:0 0 12px}
.lm .lm-rule strong{color:#146a62;margin-right:16px}
.lm .lm-coverage{padding-block:6px}
.lm .lm-coverage details{border:0}
.lm .lm-vs{display:grid;grid-template-columns:1fr 1fr 1.2fr 1.2fr 1.1fr;gap:10px 16px;padding:14px 0;border-top:1px solid #d8e2e8}
.lm .lm-vs span{display:block;color:#536a7a;font-size:13px;margin-bottom:6px}
.lm .lm-vs>div{min-width:0}
.lm .lm-vs>div:nth-child(5){color:#06645b;font-weight:600}
.lm .lm-vs>div:last-child{grid-column:1/-1}
@media(max-width:1090px){
 .lm .lm-vs{grid-template-columns:repeat(2,minmax(0,1fr))}
 .lm .lm-groups{grid-template-columns:1fr}
 .lm .lm-triple{grid-template-columns:repeat(2,minmax(0,1fr))}
 .lm .lm-triple>div:last-child{grid-column:1/-1}
}
@media(max-width:720px){
 .lm .lm-context{padding:12px 14px 0;gap:4px}
 .lm .lm-two,.lm .lm-triple,.lm .lm-vs{grid-template-columns:1fr;gap:8px}
 .lm .lm-card{padding:12px 10px 2px}
 .lm .lm-pick,.lm .lm-tools select,.lm .lm-tools button,.lm .lm-tools .guide-control{width:100%;max-width:100%}
 .lm .lm-filter button{font-size:14px;padding:8px}
 .lm [data-group] summary{gap:4px 8px;grid-template-columns:auto 1fr auto}
 .lm [data-group] strong{grid-column:2/-1;grid-row:2}
 .lm [data-group]{padding:0 10px}
 .lm .lm-rule strong{display:block}
 .lm .lm-rule,.lm .lm-blank{padding:10px}
}

.lm .lm-input-card{padding:14px 16px;background:#f5f9fb;border:1px solid #e0e9ee;border-radius:10px}
.lm .lm-input-card h3,.lm .lm-part h3{font-size:17px}
.lm .lm-input-card p{margin:0}
.lm .lm-enter{display:inline-flex;align-items:center;justify-content:center;background:var(--accent);color:white;border-radius:7px;min-height:44px;padding:8px 14px}
.lm .lm-enter:hover{background:var(--hover)}
.lm .lm-peers,.lm .lm-versions{max-height:190px;overflow:auto}
.lm .lm-peers a,.lm .lm-versions a{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;min-height:44px;padding:6px 0;border-top:1px solid #dfebed}
.lm .lm-peers span{font-size:14px}
.lm .lm-tags,.lm .lm-peer-select,.lm .lm-save{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.lm .lm-tags{margin-top:8px}
.lm .lm-tags span{font-size:13px;color:#536678;background:#e7eef4;border-radius:6px;padding:3px 7px}
.lm .lm-tags .filled{color:#095e56;background:#dff4ee}
.lm p.lm-intro{margin:12px 0 0}
.lm .lm-peer-select{gap:12px;margin:14px 0 6px}
.lm .lm-peer-select select{display:block;width:100%;margin:4px 0}
.lm .lm-meta-fields{display:grid;grid-template-columns:1fr 1fr 1.6fr;gap:14px}
.lm .lm-field,.lm .lm-file{display:block;min-width:0;font-weight:600;margin:10px 0;color:#2b495b}
.lm .lm-field :is(input,select,textarea),.lm .lm-file input{display:block;width:100%;margin:5px 0 0;min-height:46px;font-weight:400;resize:vertical}
.lm .lm-field input[name=subject]{text-transform:uppercase}
.lm .lm-field input[type=date]{appearance:none}
.lm .lm-field textarea{min-height:72px}
.lm .lm-part{border-top:1px solid #dae7ec;padding:16px 0 4px;margin-top:10px}
.lm .lm-part details{border:0}
.lm .lm-read{padding:16px 0;border-top:1px solid #e3e9ef}
.lm .lm-read>div{white-space:pre-wrap;max-height:380px;overflow:auto;margin-top:8px}
.lm .lm-save{position:sticky;bottom:0;z-index:1;background:#fff;padding:10px 0;border-top:1px solid #dae7ec;gap:14px}
.lm #lm-entry input,.lm #lm-entry textarea{scroll-margin-bottom:125px}
.lm #lm-problem{color:#a62523}
.lm .lm-save>.lm-dim{margin-right:auto}
.lm .lm-versions{margin-bottom:10px}
.lm .lm-material-links{margin-bottom:12px}
@media(max-width:780px){
 .lm .lm-meta-fields{grid-template-columns:1fr;gap:0}
 .lm .lm-save{gap:8px}
 .lm .lm-save>.lm-dim{width:100%}
 .lm .lm-save button{padding:8px 10px}
 .lm .lm-input-card{padding:10px}
 .lm .lm-peer-select form{width:100%}
}
`
