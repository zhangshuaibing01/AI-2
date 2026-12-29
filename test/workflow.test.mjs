import {pageHelp} from '../src/help.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {desk} from '../src/workbench.mjs'
import {workflowSteps} from '../src/workflow.mjs'

test('P19 is first-level, chronological, and read-only without business DB access',async()=>{
 const url=new URL('https://example.org/workspace?tab=24')
 const db={prepare(){throw Error('workflow must not query business DB')}}
 const run=request=>desk({request,url,db,owner:1,reply:(body,status=200)=>({body,status}),redirect:()=>{throw Error('unexpected redirect')}})
 const out=await run(new Request(url))
 assert.equal(out.status,200)
 assert.match(out.body,/<aside>.*?<a class="active" aria-current="page" href="\/workspace\?tab=24">AI-2流程<\/a>.*?插件对接/)
 assert.match(out.body,/data-page="P19"/)
 assert.deepEqual([...out.body.matchAll(/<li id="step-(\d\d)"/g)].map(x=>Number(x[1])),Array.from({length:24},(_,i)=>i+1))
 assert.match(out.body,/href="#step-07">返回第 07 步/)
 assert.match(out.body,/独立知识库入口待建设/)
 const nonce=out.body.match(/<script nonce="([^"]+)">/)[1]
 const help=pageHelp(24,'AI-2流程',nonce)
 assert.ok(out.body.includes(help))
 assert.doesNotMatch(out.body.replace(help,''),/<form|<script/)
 const knownTabs=new Set([6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,25])
 for(const [, , , links] of workflowSteps)for(const [tab] of links)assert.ok(knownTabs.has(tab))
 const post=await run(new Request(url,{method:'POST',headers:{origin:url.origin},body:new URLSearchParams({op:'execute'})}))
 assert.equal(post.status,405)
})
