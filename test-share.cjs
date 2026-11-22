const fs=require("fs"),vm=require("vm"),assert=require("assert");
const html=fs.readFileSync("index.html","utf8"), code=html.match(/<script>([\s\S]*?)<\/script>/)[1];
new vm.Script(code);
const ctx={document:{},console};vm.createContext(ctx);vm.runInContext(code.replace(/render\(\);\s*$/,""),ctx);
function el(role,text,children=[]){return {role,innerText:text,contains(x){return children.includes(x)},matches(){return role==="user"}}}
const u=el("user","Question one"),a=el("assistant","First response"),u2=el("user","Question two"),a2=el("assistant","Last response");
for(const platform of ["chatgpt","gemini"]){
 const child=el("assistant","nested"),outer=el("assistant","Last response",[child]);
 const nodes=platform==="gemini"?[a,outer,child]:[a,a2];
 const doc={querySelectorAll(s){return s==='model-response, message-content'||s.includes('MarkdownRoot-')?nodes:[u,a,u2,a2]}};
 assert.equal(vm.runInNewContext(ctx.extractScript(platform,false),{document:doc}),"Last response");
 const full=vm.runInNewContext(ctx.extractScript(platform,true),{document:doc});
 assert(full.includes("Question one")&&full.includes("Last response")&&full.includes("First response"));
 assert.equal(vm.runInNewContext(ctx.extractScript(platform,false),{document:{querySelectorAll:()=>[]}}),"");
 console.log(platform+" last/full/empty PASS");
}
for(const val of ["draft",""]){
 let inserted=0,el={innerText:val,focus(){}};
 const doc={querySelectorAll:()=>[el],execCommand(){inserted++;return true}};
 const result=vm.runInNewContext(ctx.insertScript("test answer",false),{document:doc});
 assert.equal(result,val?"DRAFT":"OK");assert.equal(inserted,val?0:1);
}
console.log("draft protection and insert PASS");
assert(!/claude|copilot|<iframe|\.click\(|fetch\(/i.test(html));
console.log("static prohibited patterns PASS");
