export const monitorStyle=`<style>
.mw{container-type:inline-size;font-variant-numeric:tabular-nums}
.mw .mw-note{font-size:13px;margin:8px 0 0}
.mw form,.mw-filters,.mw-intro{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:0}
.mw input[type=search]{width:220px;min-width:0;flex:1 1 150px}
.mw form{max-width:100%}
.mw-stats,.mw-values{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:18px 0}
.mw-stats a{padding:12px 15px;border-radius:10px;color:#405967;border:1px solid #dee8ec;background:#f7fafc}
.mw-stats span{display:block;font-size:26px;font-weight:650;color:#143d52;line-height:1.4}
.mw-stats a:nth-child(2) span,.mw-stats a:nth-child(3) span{color:var(--accent)}
.mw-stats a:last-child span{color:#915016}
.mw-filters a,.mw-actions a,.mw-actions button{display:inline-flex;align-items:center;gap:6px;min-height:44px;padding:8px;border-radius:7px;border:1px solid transparent}
.mw .mw-actions button{font-size:15px;background:white;color:#305463}
.mw-filters a,.mw-actions button:hover,.mw-actions a:hover{color:#254e5c;background:#f2f6f8}
.mw [aria-current=true],.mw-stats a:hover,.mw-filters a:hover{background:#eaf8f5;border-color:#399589;color:#095e56}
.mw-card{border-top:1px solid #dce6eb;padding:20px 0 10px;margin-top:10px}
.mw-intro{flex-wrap:nowrap;gap:14px}.mw-intro img{object-fit:contain}
.mw-intro h3{margin:0;font-size:17px}.mw-intro p{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.mw-values{grid-template-columns:repeat(5,minmax(0,1fr));margin:14px 0 8px}
.mw-values dd{font-weight:650;font-size:18px;line-height:1.4}.mw-values small{display:block;font-weight:500;color:var(--accent)}
.mw-actions{gap:4px;margin-top:5px}.mw-actions form{margin-left:auto;gap:2px}
.mw-scroll{overflow:auto;max-width:100%}.mw table{border-collapse:collapse;width:100%;text-align:left;font-size:15px}
.mw caption{text-align:left;font-size:13px;color:var(--muted);padding:10px 0}
.mw th,.mw td{white-space:nowrap;padding:9px;border-bottom:1px solid #e4eaef}.mw th{background:#f0f5f8}
.mw-empty{text-align:center;padding:40px 0}.mw-empty p{margin:10px 0 18px}
@container(max-width:560px){
 .mw-stats{grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}
 .mw-stats a{padding:8px 10px}.mw-stats span{font-size:22px}
 .mw-values{grid-template-columns:repeat(3,minmax(0,1fr))}
 .mw-actions form{margin-left:0}.mw-filters{gap:4px}
}
@container(max-width:335px){.mw-values{grid-template-columns:repeat(2,minmax(0,1fr))}}
</style>`
