// Shared visual foundations. Keep product data independent of the login artwork.
export const theme=`
:root{--ink:#142f3f;--muted:#546977;--accent:#08766e;--hover:#065d58;--line:#bacad0;--danger:#b23131;--radius:10px;--font:system-ui,-apple-system,"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif}
*{box-sizing:border-box}
body{margin:0;color:var(--ink);font:16px/1.65 var(--font);font-variant-numeric:tabular-nums}
button,input,select,textarea{font:inherit}
button{cursor:pointer}
:focus-visible{outline:3px solid #087776;outline-offset:4px}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
`
export const symbol=`<svg width="38" height="38" viewBox="0 0 40 40" fill="currentColor" aria-hidden="true"><path d="M1 34 17 5h8L9 34zM15 34l7-13 4 7-3 6z"/><path d="m28 10 12 24h-9l-8-15z" fill="#66dfca"/></svg>`
